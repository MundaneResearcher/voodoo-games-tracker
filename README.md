# Voodoo Games Tracker

Public static site for the Gameology team’s Voodoo mobile-game prototype tracker: status pipeline, review meetings, version families, and date-based views.

**Live site:** [https://mundaneresearcher.github.io/voodoo-games-tracker/](https://mundaneresearcher.github.io/voodoo-games-tracker/)

**Source Google Sheet:** [Voodoo Games Tracker spreadsheet](https://docs.google.com/spreadsheets/d/1wAPd4Bon1aUtaM9ickGiWfUQWc80K2aiepnhr4ruVAM/edit)

## Data layout

| Path | Purpose |
|------|---------|
| `data/Voodoo_Games_Tracker_Games.csv` | One row per game (export from sheet tab) |
| `data/Voodoo_Games_Tracker_All_Links.csv` | All tracked URLs |
| `data/meetings.json` | Voodoo review meetings and decisions |
| `data/game_history.json` | Per-game status timeline |
| `data/tags.json` | Editable genre/mechanic overrides and reason-theme labels |

The build script writes **`public/data/site.json`** (privacy-scrubbed JSON consumed by the site).

### Owners & contributors

Every game shows **Owners** (people chips) and optional **Contributors** (dashed chips):

| Sheet column | Required? | Format | Behavior |
|--------------|-----------|--------|----------|
| `Made by` | Yes (existing) | One name, or several separated by `/` `,` `&` `;` or `and` | Default owners when `Owners` is empty. Special value `Both` → Zaigham + Muhammad Salman. |
| `Owners` | Optional | Same multi-name cell format | When non-empty, **overrides** `Made by` for ownership. |
| `Contributors` | Optional | Same multi-name cell format | Extra people who worked on the game (owners are removed from this list automatically). |

Recommended placement: on the **Games** tab, immediately after `Made by` (columns H–I if inserting before `Developer / itch account`). Names are normalized against aliases (e.g. Mohammad/Muhammad Salman) and the Lists → People column when the Apps Script feed is used.

## Re-export from Google Sheets and regenerate

1. Open the [source spreadsheet](https://docs.google.com/spreadsheets/d/1wAPd4Bon1aUtaM9ickGiWfUQWc80K2aiepnhr4ruVAM/edit).
2. Export or copy into CSV:
   - Games tab → `data/Voodoo_Games_Tracker_Games.csv`
   - All Links tab → `data/Voodoo_Games_Tracker_All_Links.csv`
3. Update `data/meetings.json` and `data/game_history.json` when new review notes or history are available.
4. Adjust tags in `data/tags.json` if you want to correct derived genre/mechanic labels.
5. Run:

```bash
npm install
npm run build:data   # regenerate site.json only
npm run build        # data + production bundle
```

Commit the updated files under `data/` (and `public/data/site.json` if you check it in; CI also runs `build:data` on deploy).

## Privacy

`scripts/build-data.mjs` removes emails, mailto links, Meet/Calendar invites, Scribbl URLs, and payment/contract language from published JSON. Rows/links marked “Not a game” are omitted from public link URLs.

## Live Google Sheet + admin

- Apps Script sources: [`apps-script/`](apps-script/) — see [`apps-script/DEPLOY.md`](apps-script/DEPLOY.md) for two web app deployments (public read API + owner-only admin).
- Site config: [`public/config.json`](public/config.json) — set `readApiUrl` and `adminPanelUrl` after deploy (leave empty for snapshot-only).
- Regenerate `apps-script/BuildSite.gs` after changing [`scripts/build-site-lib.mjs`](scripts/build-site-lib.mjs): `node scripts/pack-gas-build.mjs`.
- Optional CI: set repo secret `READ_API_URL` for hourly snapshot refresh (`.github/workflows/refresh-snapshot.yml`).

## Local development

```bash
npm install
npm run dev
```

Open the URL Vite prints (use `npm run preview` to test the GitHub Pages base path).

## GitHub Pages

Deployment uses `.github/workflows/deploy-pages.yml` on every push to `main`.

If the site does not appear after the first successful workflow run, in the repo go to **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.

## Keyboard shortcuts

- `/` or `Ctrl+K` — global search
- Hash URLs (`#view=…&status=…&gameId=…`) are shareable for filters and game drawer state