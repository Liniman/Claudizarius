# Wisereads to Kindle

Automatically capture weekly Wisereads newsletters and deliver them to Kindle.

## Trigger

This skill activates when an email arrives matching:
- **From**: `readwise.io` or `Readwise`
- **Subject contains**: `Wisereads`

## Workflow

When triggered by a Wisereads email:

1. **Parse the newsletter**
   - Extract all article links from the email HTML body
   - Identify article titles and sources
   - Skip promotional/non-article links (unsubscribe, social, etc.)

2. **Fetch article content**
   - For each article link, use the browser tool to fetch the full content
   - Extract the main article text (strip nav, ads, footers)
   - Preserve headings, paragraphs, and basic formatting
   - Include article title and source attribution

3. **Generate EPUB**
   - Combine all articles into a single document
   - Title format: `Wisereads - Week of [DATE]`
   - Include table of contents
   - Save to `/tmp/wisereads-[DATE].epub`

4. **Deliver to Kindle**
   - Send the EPUB to the configured Kindle email address
   - Use subject line "convert" to trigger Kindle conversion
   - Log success/failure

## Configuration

The skill reads from `~/.clawdbot/workspace/skills/wisereads-kindle/config.json`:

```json
{
  "kindleEmail": "your-name@kindle.com",
  "senderEmail": "your-gmail@gmail.com",
  "maxArticles": 10,
  "includeImages": false
}
```

## Tools Used

- `browser_navigate` - Fetch article content
- `browser_snapshot` - Capture page content
- `bash` - Run ebook-convert (Calibre)
- `gmail_send` - Deliver to Kindle

## Error Handling

- If an article fails to fetch, skip it and continue
- If fewer than 2 articles extracted, abort and notify
- If EPUB generation fails, send raw HTML as fallback
