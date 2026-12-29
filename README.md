# Vela Bookmarks

An open-source Manifest V3 Chrome extension by [499Apps](https://499apps.com/vela-bookmarks/) ([github.com/499apps/vela-bookmarks](https://github.com/499apps/vela-bookmarks)).
It applies enterprise knowledge management rules to Chrome bookmarks.
Everything runs locally in your browser with zero accounts, zero servers, and zero tracking.

## Features

- **Spaces:** Split `Work`, `Personal`, `Family`, `Projects`, and `Inbox` so searches stay focused.
- **Omnibox Go-Links:** Type `bm <alias>` in the Chrome address bar to jump straight to saved links.
- **Multi-Facet Search:** Filter by domain, topic, Space, link kind, tag, status, or dominant color.
- **Search by Image:** Drop or paste any screenshot onto the search bar, upload an image, or click **Similar** on any card.
- **Quick Capture Popup (`Alt+Shift+B`):** Save pages fast with auto-classification, duplicate warnings, a note, and an optional visual snapshot.
- **Side Panel (`Alt+Shift+K`):** Search, triage your Inbox, open Hub link packs, and review expired links beside any webpage.
- **Full Knowledge Hub (`Alt+Shift+M` or `chrome://bookmarks`):** Visual gallery, table view, bulk folder triage, duplicate merger, cryptic title fixer, and icon indexing.
- **Freshness & TTL Reminders:** Flag aging tickets and dashboards for review. Archive stale links without auto-deleting them.
- **Opt-In Dead-Link Audit:** Request website access only when you click **Start Audit**. Revoke it anytime.
- **Zero Lock-In:** Keep Chrome's native bookmark tree intact. Export backups as JSON, Netscape HTML, or Markdown.

## Load Unpacked in Chrome

1. Run `npm run build:icons` if the icon files are missing.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode**.
4. Click **Load unpacked**.
5. Select `d:\repos\better_bookmarks\extension`.

## Search Operators

Combine any operator with free text:

- `domain:datadoghq.com` or `site:aws.amazon.com`
- `topic:observability` or `topic:cloud`
- `space:work` or `s:family`
- `kind:dashboard` or `k:ticket`
- `#tag` or `tag:aws`
- `bm:p1` or `alias:p1`
- `color:blue` (`red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple`, `pink`, `dark`, `light`, `neutral`)
- `has:image`, `has:note`, `has:alias`
- `is:dup`, `is:cryptic`, `is:stale`

## Development Commands

Run these commands from `d:\repos\better_bookmarks`:

```powershell
npm run build:icons   # Generate 16, 48, and 128 PNG icons
npm run build:assets  # Capture 1280x800 screenshots and 440x280 promo tile
npm test              # Run all unit, backend, and real-browser E2E tests in parallel
npm run test:unit     # Run unit, backend storage, and manifest tests only
npm run test:e2e      # Run real headless Chrome UI/UX E2E tests only
npm run verify        # Validate manifest rules, icons, and HTML CSP safety
npm run package       # Build dist/vela-bookmarks-v0.1.0.zip for the Chrome Web Store
```

## Architecture & Privacy

- See [docs/architecture.html](docs/architecture.html) for the interactive engineering drawing sheet.
- See [docs/499apps-showcase.json](docs/499apps-showcase.json) for the `499apps.com` showcase card metadata.
- See [CHROMEWEBSTORE.md](CHROMEWEBSTORE.md) for store listing copy and permission justifications.
- See [PRIVACY.md](PRIVACY.md) for the local-first privacy policy.

## License

This project is completely open source under the **MIT License**.
It is free for both personal and commercial use. See [LICENSE](LICENSE).
