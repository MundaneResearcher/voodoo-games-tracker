# Voodoo Games Tracker

Public static site for the Gameology team’s Voodoo mobile-game prototype tracker: status pipeline, review meetings, version families, and date-based views.

**Live site:** [https://voodootracker.tecshield.io/](https://voodootracker.tecshield.io/) (GitHub Pages custom domain; `public/CNAME`)

Legacy project URL (`https://mundaneresearcher.github.io/voodoo-games-tracker/`) only works if you build with `SITE_BASE=/voodoo-games-tracker/` — production deploys use root `/` after the custom domain go-live.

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

Open the URL Vite prints. Default dev/build base is **`/`** (custom domain). To mimic the old GitHub project path locally:

```bash
SITE_BASE=/voodoo-games-tracker/ npm run build
npm run preview
```

## GitHub Pages & custom domain

Deployment uses `.github/workflows/deploy-pages.yml` on every push to `main` (`SITE_BASE=/` in CI).

**Go-live (order matters):**

1. Merge the custom-domain branch to `main` **only after** DNS and Pages are ready (see below) — merging earlier breaks the legacy `github.io/voodoo-games-tracker/` URL because assets move to `/`.
2. At InMotion Hosting: **CNAME** `voodootracker` → `mundaneresearcher.github.io` (or the Pages apex target GitHub documents for your setup).
3. In this repo: **Settings → Pages → Custom domain** → `voodootracker.tecshield.io` (Enforce HTTPS when available).
4. Wait for DNS + GitHub’s certificate check to pass, then confirm **https://voodootracker.tecshield.io/** loads.

`public/CNAME` is copied into `dist/` on build so Actions deploys document the intended hostname.

If the site does not appear after the first successful workflow run, set **Build and deployment → Source** to **GitHub Actions**.

## Keyboard shortcuts

- `/` or `Ctrl+K` — global search
- Hash URLs (`#view=…&status=…&gameId=…`) are shareable for filters and game drawer state