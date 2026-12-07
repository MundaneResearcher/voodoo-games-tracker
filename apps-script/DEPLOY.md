# Deploy Google Apps Script (Voodoo Games Tracker)

Bound spreadsheet: [Voodoo Games Tracker](https://docs.google.com/spreadsheets/d/1wAPd4Bon1aUtaM9ickGiWfUQWc80K2aiepnhr4ruVAM/edit)

Required tabs: **Games**, **All Links**, **Lists** (Status `A2:A11`, People `G2:G24`). Do not write to formula tabs (Dashboard, By Teammate, By Status, By Posted By).

## 1. Attach the script

1. Open the spreadsheet → **Extensions → Apps Script**.
2. Delete default `Code.gs` content.
3. Create one file per repo file under `apps-script/`:
   - `Code.gs`, `SheetConfig.gs`, `Privacy.gs`, `PublicApi.gs`, `BuildSite.gs`, `AdminHandlers.gs`
   - **File → New → HTML** named `Admin`, paste `Admin.html` body (without outer html if Apps Script wraps it — paste full file).
4. Replace `appsscript.json` via **Project Settings → Show manifest** (or clasp).

After editing `scripts/build-site-lib.mjs`, regenerate `BuildSite.gs`:

```bash
node scripts/pack-gas-build.mjs   # or the inline generator documented in repo README
```

## 2. Public read API (live site JSON)

1. **Deploy → New deployment → Web app**
2. **Execute as:** Me (spreadsheet owner)
3. **Who has access:** Anyone
4. Description: `Voodoo Tracker public read API`
5. Copy the **Web app URL** — this is your `readApiUrl` (append `?view=api` if you use the admin URL pattern; default `doGet` without params returns API JSON).

Properties:

- Read-only `doGet` — no write handlers exposed on this deployment.
- Responses cached **60 seconds** (`CacheService`).
- Privacy stripping matches `scripts/build-data.mjs`.
- Meetings/history/tags are loaded from GitHub `main` `data/*.json` until you add Sheet tabs.

## 3. Admin panel (owner only)

1. **Deploy → New deployment → Web app** (second deployment)
2. **Execute as:** User accessing the web app
3. **Who has access:** Only myself
4. Copy URL and open: `YOUR_DEPLOYMENT_URL?view=admin`
5. Sign in with the **owner Google account** only.

The admin UI uses `google.script.run` (not public `doPost`). Writes use `LockService`, match rows by **ID column**, `appendRow` for creates, `deleteRow` for deletes, and append **Change Log** rows.

## 4. Site config (GitHub Pages)

Edit `public/config.json` in the repo (commit to `main`):

```json
{
  "readApiUrl": "https://script.google.com/macros/s/XXXX/exec",
  "adminPanelUrl": "https://script.google.com/macros/s/YYYY/exec?view=admin"
}
```

Leave `""` for local/offline snapshot-only mode.

| Field | Purpose |
|-------|---------|
| `readApiUrl` | Public JSON API (Part 2 deployment, owner + Anyone) |
| `adminPanelUrl` | Admin HtmlService URL (Part 3 deployment, user + Only myself) |

## 5. GitHub Actions snapshot (optional)

Repository secret **`READ_API_URL`** = same as `readApiUrl`.

Hourly workflow `.github/workflows/refresh-snapshot.yml` refreshes `public/data/site.json` when the secret is set; otherwise no-op.

## 6. Verify

1. Open `readApiUrl` in a browser — JSON with `games`, `generatedAt`, `dataSource: "live"`.
2. Edit a game **Status** in the Sheet → within ~60s the API reflects it.
3. Open admin URL → edit a row → confirm **Change Log** tab and public site update.