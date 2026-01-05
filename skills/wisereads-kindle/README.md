# Wisereads to Kindle

Automatically sends your weekly Wisereads newsletter to your Kindle.

## Raspberry Pi Setup

### 1. Install Dependencies

```bash
# Pandoc (for EPUB generation)
sudo apt install pandoc

# Mail utilities (pick one)
sudo apt install msmtp msmtp-mta  # Lightweight, recommended
# OR
sudo apt install mutt             # More features
```

### 2. Configure Email Sending (msmtp)

Create `~/.msmtprc`:

```
defaults
auth           on
tls            on
tls_trust_file /etc/ssl/certs/ca-certificates.crt
logfile        ~/.msmtp.log

account        gmail
host           smtp.gmail.com
port           587
from           your-email@gmail.com
user           your-email@gmail.com
password       your-app-password

account default : gmail
```

Then secure it:
```bash
chmod 600 ~/.msmtprc
```

**Note**: Use a [Google App Password](https://myaccount.google.com/apppasswords), not your regular password.

### 3. Configure the Skill

Edit `config.json`:

```json
{
  "kindleEmail": "your-name_abc123@kindle.com",
  "senderEmail": "your-email@gmail.com",
  "maxArticles": 10,
  "includeImages": false,
  "enabled": true
}
```

Find your Kindle email at: Amazon → Manage Your Content and Devices → Preferences → Personal Document Settings

### 4. Whitelist Sender in Amazon

Go to Amazon → Manage Your Content and Devices → Preferences → Personal Document Settings → Approved Personal Document E-mail List

Add: `your-email@gmail.com`

### 5. Connect Gmail to Clawdbot

```bash
clawdbot hooks gmail setup --account your-email@gmail.com
```

### 6. Test It

Save a Wisereads email as HTML and test:

```bash
cd ~/.clawdbot/workspace/skills/wisereads-kindle
npx tsx handler.ts --email-file /path/to/wisereads-email.html
```

## How It Works

```
┌─────────────────────────────────────────────────────────┐
│                    RASPBERRY PI                         │
│                                                         │
│  Gmail Webhook ──► Clawdbot Gateway                     │
│       │                  │                              │
│       │           Detects Wisereads                     │
│       │                  │                              │
│       ▼                  ▼                              │
│  Email arrives    Triggers skill                        │
│                          │                              │
│                  ┌───────┴───────┐                      │
│                  │   handler.ts  │                      │
│                  │               │                      │
│                  │ 1. Parse email│                      │
│                  │ 2. Fetch URLs │                      │
│                  │ 3. Make EPUB  │                      │
│                  │ 4. Email it   │                      │
│                  └───────┬───────┘                      │
│                          │                              │
└──────────────────────────┼──────────────────────────────┘
                           │
                           ▼
                    ┌─────────────┐
                    │   KINDLE    │
                    │             │
                    │ Wisereads   │
                    │ Week of ... │
                    └─────────────┘
```

## Troubleshooting

**Articles not extracting well?**
- Some sites block automated fetching
- The skill uses basic extraction; complex sites may not work

**Email not sending?**
- Check `~/.msmtp.log` for errors
- Verify app password is correct
- Test with: `echo "test" | msmtp your-kindle@kindle.com`

**EPUB not generating?**
- Ensure pandoc is installed: `pandoc --version`
- Check `/tmp/wisereads/` for intermediate files

## Manual Run

If you want to run it manually instead of via webhook:

```bash
# Forward your Wisereads email to yourself, save as HTML, then:
npx tsx handler.ts --email-file ~/Downloads/wisereads.html
```

## Cron Alternative

If Gmail hooks aren't working, use cron to check periodically:

```bash
# Add to crontab -e
0 9 * * SAT cd ~/.clawdbot/workspace/skills/wisereads-kindle && npx tsx handler.ts
```

This checks every Saturday at 9 AM.
