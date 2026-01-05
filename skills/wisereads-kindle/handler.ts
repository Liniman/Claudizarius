/**
 * Wisereads to Kindle Handler
 *
 * This script processes Wisereads newsletters and sends them to Kindle.
 * Can be run manually or triggered by Gmail webhook.
 *
 * Usage:
 *   npx tsx handler.ts                          # Process most recent Wisereads
 *   npx tsx handler.ts --email-file email.html  # Process specific email file
 */

import { execSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { createTransport } from "nodemailer";

// ============================================================================
// Configuration
// ============================================================================

const CONFIG_PATH = join(import.meta.dirname, "config.json");
const OUTPUT_DIR = "/tmp/wisereads";

interface Config {
  kindleEmail: string;
  senderEmail: string;
  maxArticles: number;
  includeImages: boolean;
  enabled: boolean;
}

function loadConfig(): Config {
  const raw = readFileSync(CONFIG_PATH, "utf-8");
  return JSON.parse(raw) as Config;
}

// ============================================================================
// Article Extraction
// ============================================================================

interface Article {
  title: string;
  url: string;
  source: string;
  content?: string;
}

/**
 * Parse Wisereads email HTML to extract article links
 */
function parseWisereadsEmail(html: string): Article[] {
  const articles: Article[] = [];

  // Wisereads typically has articles in a structured format
  // Look for article links (excluding unsubscribe, social, etc.)
  const linkRegex = /<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>([^<]+)<\/a>/gi;
  const skipPatterns = [
    /unsubscribe/i,
    /manage.*preferences/i,
    /twitter\.com/i,
    /facebook\.com/i,
    /linkedin\.com/i,
    /instagram\.com/i,
    /readwise\.io\/(accounts|settings|dashboard)/i,
    /email-preferences/i,
    /mailto:/i,
  ];

  let match;
  const seen = new Set<string>();

  while ((match = linkRegex.exec(html)) !== null) {
    const [, url, text] = match;

    // Skip duplicates, short text, and excluded patterns
    if (seen.has(url)) continue;
    if (text.trim().length < 5) continue;
    if (skipPatterns.some(p => p.test(url))) continue;

    // Likely an article if it has a decent title
    const title = text.trim().replace(/\s+/g, " ");
    if (title.length > 10 && title.length < 200) {
      seen.add(url);
      articles.push({
        title,
        url,
        source: new URL(url).hostname.replace("www.", ""),
      });
    }
  }

  return articles;
}

// ============================================================================
// Content Fetching
// ============================================================================

/**
 * Fetch article content using readable extraction
 * Falls back to basic fetch if readability fails
 */
async function fetchArticleContent(article: Article): Promise<string | null> {
  try {
    console.log(`  Fetching: ${article.title.substring(0, 50)}...`);

    // Use Mozilla's Readability via a simple fetch + DOM parsing approach
    // For Pi, we'll use a lightweight approach with curl + pandoc
    const result = execSync(
      `curl -sL --max-time 30 "${article.url}" | pandoc -f html -t plain --wrap=none 2>/dev/null | head -c 50000`,
      { encoding: "utf-8", timeout: 60000 }
    );

    if (result.trim().length < 100) {
      console.log(`    Skipped (too short)`);
      return null;
    }

    return result.trim();
  } catch (err) {
    console.log(`    Failed: ${(err as Error).message}`);
    return null;
  }
}

// ============================================================================
// EPUB Generation
// ============================================================================

/**
 * Generate EPUB from articles using Pandoc
 */
function generateEpub(articles: Article[], date: string): string {
  if (!existsSync(OUTPUT_DIR)) {
    mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const markdownPath = join(OUTPUT_DIR, `wisereads-${date}.md`);
  const epubPath = join(OUTPUT_DIR, `wisereads-${date}.epub`);

  // Build markdown content
  let markdown = `---
title: "Wisereads - Week of ${date}"
author: "Readwise"
---

# Wisereads - Week of ${date}

`;

  for (const article of articles) {
    if (!article.content) continue;

    markdown += `## ${article.title}\n\n`;
    markdown += `*Source: ${article.source}*\n\n`;
    markdown += `${article.content}\n\n`;
    markdown += `---\n\n`;
  }

  writeFileSync(markdownPath, markdown);

  // Convert to EPUB using Pandoc
  try {
    execSync(
      `pandoc "${markdownPath}" -o "${epubPath}" --toc --toc-depth=2 --epub-title-page=false`,
      { encoding: "utf-8" }
    );
    console.log(`Generated: ${epubPath}`);

    // Cleanup markdown
    unlinkSync(markdownPath);

    return epubPath;
  } catch (err) {
    console.error(`EPUB generation failed: ${(err as Error).message}`);

    // Fallback: try with Calibre's ebook-convert
    try {
      execSync(
        `ebook-convert "${markdownPath}" "${epubPath}" --title "Wisereads - ${date}"`,
        { encoding: "utf-8" }
      );
      unlinkSync(markdownPath);
      return epubPath;
    } catch {
      throw new Error("Neither Pandoc nor Calibre available for EPUB generation");
    }
  }
}

// ============================================================================
// Kindle Delivery
// ============================================================================

/**
 * Send EPUB to Kindle via email
 */
async function sendToKindle(epubPath: string, config: Config): Promise<void> {
  console.log(`Sending to Kindle: ${config.kindleEmail}`);

  // Use system mail or nodemailer
  // For Gmail, you'll need an app password

  // Method 1: Using msmtp/sendmail (if configured on Pi)
  try {
    const filename = epubPath.split("/").pop();
    execSync(
      `echo "Your weekly Wisereads digest" | mail -s "convert" -A "${epubPath}" "${config.kindleEmail}"`,
      { encoding: "utf-8" }
    );
    console.log("Sent via system mail");
    return;
  } catch {
    // Fall through to alternative methods
  }

  // Method 2: Using mutt (common on Pi)
  try {
    execSync(
      `echo "Your weekly Wisereads digest" | mutt -s "convert" -a "${epubPath}" -- "${config.kindleEmail}"`,
      { encoding: "utf-8" }
    );
    console.log("Sent via mutt");
    return;
  } catch {
    // Fall through
  }

  // Method 3: Print instructions for manual setup
  console.log(`
=======================================================
MANUAL STEP REQUIRED: Email not configured on this system

Please send the file manually:
  File: ${epubPath}
  To: ${config.kindleEmail}
  Subject: convert

Or configure msmtp/mutt for automated sending.
See: https://wiki.archlinux.org/title/Msmtp
=======================================================
  `);
}

// ============================================================================
// Main Process
// ============================================================================

async function processWisereads(emailHtml?: string): Promise<void> {
  const config = loadConfig();

  if (!config.enabled) {
    console.log("Skill disabled in config");
    return;
  }

  if (config.kindleEmail === "CHANGE_ME@kindle.com") {
    console.error("Please configure your Kindle email in config.json");
    return;
  }

  // Get email content (from argument or placeholder for webhook integration)
  const html = emailHtml ?? readFileSync("/tmp/wisereads-latest.html", "utf-8");

  console.log("Parsing Wisereads newsletter...");
  const articles = parseWisereadsEmail(html);
  console.log(`Found ${articles.length} potential articles`);

  if (articles.length === 0) {
    console.log("No articles found in email");
    return;
  }

  // Limit articles
  const toProcess = articles.slice(0, config.maxArticles);

  // Fetch content for each article
  console.log("\nFetching article content...");
  for (const article of toProcess) {
    article.content = await fetchArticleContent(article);
  }

  const withContent = toProcess.filter(a => a.content);
  console.log(`\nSuccessfully fetched ${withContent.length}/${toProcess.length} articles`);

  if (withContent.length < 1) {
    console.log("Not enough articles with content, aborting");
    return;
  }

  // Generate EPUB
  const date = new Date().toISOString().split("T")[0];
  console.log("\nGenerating EPUB...");
  const epubPath = generateEpub(withContent, date);

  // Send to Kindle
  await sendToKindle(epubPath, config);

  console.log("\nDone!");
}

// ============================================================================
// CLI Entry Point
// ============================================================================

const args = process.argv.slice(2);
const emailFileIdx = args.indexOf("--email-file");

if (emailFileIdx !== -1 && args[emailFileIdx + 1]) {
  const emailFile = args[emailFileIdx + 1];
  const html = readFileSync(emailFile, "utf-8");
  processWisereads(html).catch(console.error);
} else {
  processWisereads().catch(console.error);
}
