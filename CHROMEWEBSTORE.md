# Chrome Web Store Listing — Vela Bookmarks

> Last Updated: 2026-12-29

## Store Listing

**Extension Name** [REQUIRED]
Vela Bookmarks

**Short Description** [REQUIRED]
Organize bookmarks with Spaces, short aliases, topics, domain filters, visual image search, and review reminders. 100% local.

**Detailed Description** [REQUIRED]
Vela Bookmarks turns cluttered browser bookmarks into a fast, organized knowledge library right inside Chrome.

Organize every link without losing your normal Chrome folders or Chrome Sync. Split work, personal, family, and project links into separate Spaces so searches stay focused. Give frequent pages short aliases and jump straight to them from the address bar by typing bm followed by your shortcut.

Search the way your brain remembers. Filter by topic, website domain, link type, tag, status, or dominant color. Drop or paste any screenshot into the search bar to find visually similar saved pages, or click Similar on any card.

Stop link graveyards automatically. New saves show duplicate warnings and optional context notes. Review reminders flag aging tickets and dashboards so you can verify or archive them in one click. Curate related bookmarks into reusable link packs called Hubs, and export clean backups in JSON, HTML, or Markdown at any time.

How to use it:
1. Click the toolbar icon (or press Alt+Shift+B) to save the current page with a short alias, Space, topic, note, and optional page snapshot.
2. Type bm followed by Space in the Chrome address bar to jump to any alias or search by keyword.
3. Open the Side Panel (Alt+Shift+K) to triage your Inbox, browse Hubs, or verify due reviews alongside any webpage.
4. Open the Full Knowledge Hub (Alt+Shift+M or chrome://bookmarks) for visual gallery search, image drop search, duplicate merging, and backups.

Privacy first:
Everything runs on your device. There are no accounts, no external servers, no ads, and no tracking. An optional dead-link check requests website access only if you click Start Audit, and you can revoke that permission at any time. Vela Bookmarks is open source by 499Apps (499apps.com) and free for personal and commercial use.

**Category** [REQUIRED]
Productivity

**Single Purpose** [REQUIRED]
Organizes Chrome bookmarks locally with Spaces, short address-bar aliases, topic and domain filters, visual image search, and review schedules.

**Primary Language** [REQUIRED]
English

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon [REQUIRED] | 128×128 PNG | ✅ Ready | `extension/icons/icon-128.png` |
| Screenshot 1 [REQUIRED] | 1280×800 PNG | ✅ Ready | `store-assets/01-knowledge-hub-gallery.png` |
| Screenshot 2 [RECOMMENDED] | 1280×800 PNG | ✅ Ready | `store-assets/02-visual-image-search.png` |
| Screenshot 3 [RECOMMENDED] | 1280×800 PNG | ✅ Ready | `store-assets/03-health-and-cleanup.png` |
| Screenshot 4 | 1280×800 PNG | ✅ Ready | `store-assets/04-dark-mode-hub.png` |
| Small Promo Tile [RECOMMENDED] | 440×280 PNG | ✅ Ready | `store-assets/promo-small-440x280.png` |
| Marquee Promo Tile | 1400×560 | ⬜ Optional | |

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `bookmarks` | permissions | Reads, creates, updates, moves, and removes bookmarks so the user can organize their existing Chrome bookmarks into Spaces, merge duplicates, and sync changes both ways. |
| `storage` | permissions | Stores user-created bookmark metadata (aliases, Spaces, topics, notes, review dates, custom rules, and visual fingerprints) locally on the user's device. |
| `alarms` | permissions | Runs a periodic local check to flag bookmarks whose user-configured review schedule has expired. |
| `favicon` | permissions | Displays cached website icons next to saved bookmarks and builds an optional local color index when the user clicks Index Icons. |
| `sidePanel` | permissions | Lets the user open the persistent Triage Inbox, search bar, Hubs, and Review queue beside the current webpage. |
| `contextMenus` | permissions | Adds right-click options to save the current page or link directly to the Inbox, or to open the Side Panel. |
| `activeTab` | permissions | Reads the active tab's URL, title, and optional visual snapshot when the user clicks the extension icon or presses the save shortcut. |
| `tabs` | permissions | Lets the "+ Save Tab" button inside the Side Panel save the active tab and lets the user open curated Hub link packs in new tabs. |
| `https://*/*`, `http://*/*` | optional_host_permissions | Requested only at runtime when the user explicitly clicks "Start Audit" to check saved links for broken HTTP status codes from their own browser. Never requested on install. |

## Privacy & Data Use

### Data Collection

**Does the extension collect user data?** No

| Data Type | Collected? | Transmitted Off-Device? | Purpose | Shared with Third Parties? |
|-----------|-----------|------------------------|---------|---------------------------|
| Personally identifiable info | No | No | N/A | No |
| Health info | No | No | N/A | No |
| Financial info | No | No | N/A | No |
| Authentication info | No | No | N/A | No |
| Personal communications | No | No | N/A | No |
| Location | No | No | N/A | No |
| Web history | No | No | N/A | No |
| User activity | No | No | N/A | No |
| Website content | No | No | N/A | No |

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Privacy Policy

**Privacy Policy URL** [REQUIRED]
https://499apps.com/vela-bookmarks/privacy/

## Distribution

**Extension ID**: `ecaebomhofncpcnajddnmknlocmibfdg`
**Visibility**: Public
**Regions**: All regions

## Developer Info

**Publisher Name** [REQUIRED]
499Apps (Developer Console account: `fivestersmba@gmail.com`)

**Contact Email** [REQUIRED]
support@499apps.com

**Support URL / Email** [RECOMMENDED]
https://github.com/499apps/vela-bookmarks/issues

**Homepage URL** [RECOMMENDED]
https://499apps.com/vela-bookmarks/

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 0.1.0 | 2026-12-29 | Initial open-source MV3 release: Spaces, Omnibox aliases, topic/domain/color search, visual image search, Side Panel triage, Hubs, TTL reminders, duplicate merger, optional dead-link audit, JSON/HTML/Markdown export. | In Review |

## Review Notes

### Known Issues / Limitations
- Overrides `chrome://bookmarks` while the extension is enabled (standard Chrome behavior; users can disable the extension to restore the default page).
- Dead-link audit requests optional host permissions only when clicked and can be revoked inside Health & Cleanup.
