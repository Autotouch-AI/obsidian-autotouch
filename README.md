# Autotouch AI for Obsidian

Connect your Obsidian notes to [Autotouch AI](https://www.autotouch.ai) to verify your Developer API Key and look up leads or companies directly from selected text.

## Features

- **Verify API connection** — checks your configured Autotouch Developer API Key against `GET /auth/check` and reports your authenticated user, key name, and granted scopes.
- **Search lead / company from selection** — queries `POST /leads/query` and `POST /companies/query` using the currently selected text (or current line if nothing is selected), displays matching leads and companies in a modal, and optionally inserts a Markdown summary into your note.
- **Cross-platform** — built exclusively with Obsidian's `requestUrl` API (`isDesktopOnly: false`), with zero Node.js or Electron dependencies.

## Configuration

1. Generate a scoped Developer API Key in Autotouch (**Settings -> Developer API Keys**). See the [Autotouch REST API Quickstart](https://www.autotouch.ai/docs/api/quickstart) for details.
   - Recommended read scopes: `leads:read` and `companies:read`.
2. Open **Settings -> Community plugins -> Autotouch AI**.
3. Enter your **API key** and (optionally) customize the **Base URL** (defaults to `https://app.autotouch.ai/api`).
4. Click **Test connection** or run **Autotouch AI: Verify API connection** from the Command Palette.

## Commands

Open the Command Palette (`Cmd/Ctrl + P`) and run:

- **Autotouch AI: Verify API connection** — verifies your API key and displays granted scopes.
- **Autotouch AI: Search lead / company from selection** — looks up the selected email, domain, contact name, or company name in Autotouch and lets you insert the summary into your active note.

## Installation

### From GitHub Releases (manual or BRAT)

1. Download `main.js`, `manifest.json`, and `styles.css` from the latest [GitHub Release](https://github.com/Autotouch-AI/obsidian-autotouch/releases).
2. Place them in `<vault>/.obsidian/plugins/autotouch-ai/`.
3. Reload Obsidian and enable **Autotouch AI** in **Settings -> Community plugins**.

## Network & Privacy Disclosure

This plugin only sends HTTPS requests to the configured Autotouch API base URL (default: `https://app.autotouch.ai/api`) when you explicitly run a command or click **Test connection** in settings. No background telemetry, tracking, or automatic vault syncing is performed. Your API key is stored locally inside your vault's plugin configuration (`data.json`).

## Development

```bash
npm install
npm run build
```

## License

MIT — see [LICENSE](LICENSE).
