# Deploy Google Apps Script (Voodoo Games Tracker)

Bound spreadsheet: [Voodoo Games Tracker](https://docs.google.com/spreadsheets/d/1wAPd4Bon1aUtaM9ickGiWfUQWc80K2aiepnhr4ruVAM/edit)

Required tabs: **Games**, **All Links**, **Lists** (Status column A from row 2, People column G from row 2 — through last non-empty cell). Do not write to formula tabs (Dashboard, By Teammate, By Status, By Posted By).

## 1. Attach the script (copy order)

Open the spreadsheet → **Extensions → Apps Script**. Replace the default project with these files **in this order** (create **.gs** script files unless noted):

| # | Editor file name | Repo path | Type |
|---|------------------|-----------|------|
| 1 | `Auth` | `apps-script/Auth.gs` | Script (.gs) |
| 2 | `Code` | `apps-script/Code.gs` | Script (.gs) |
| 3 | `SheetConfig` | `apps-script/SheetConfig.gs` | Script (.gs) |
| 4 | `Privacy` | `apps-script/Privacy.gs` | Script (.gs) |
| 5 | `PublicApi` | `apps-script/PublicApi.gs` | Script (.gs) |
| 6 | `BuildSite` | `apps-script/BuildSite.gs` | Script (.gs) |
| 7 | `AdminHandlers` | `apps-script/AdminHandlers.gs` | Script (.gs) |
| 8 | `Admin` | `apps-script/Admin.html` | **HTML** (File → New → HTML file, paste full file) |
| 9 | Manifest | `apps-script/appsscript.json` | Project Settings → **Show appsscript.json** in editor |

After editing `scripts/build-site-lib.mjs` locally, regenerate `BuildSite.gs`:

```bash
node scripts/pack-gas-build.mjs
```

Then recopy `BuildSite.gs` into the Apps Script project.

## 2. Owner email (required for admin security)

**Do not put your email in the Git repo.**

1. Apps Script → **Project settings** (gear) → **Script properties**.
2. Add property **`OWNER_EMAIL`** = the Google account that owns the spreadsheet (same account used for “Execute as: Me” on the public deployment).
3. Save.

Admin access checks `Session.getActiveUser().getEmail()` against `OWNER_EMAIL` (case-insensitive). If the property is missing, the script falls back to `Session.getEffectiveUser().getEmail()` when that value is available — setting `OWNER_EMAIL` is strongly recommended so checks are explicit on every deployment.

## 3. Public read API (live site JSON)

1. **Deploy → New deployment → Web app**
2. **Execute as:** Me (spreadsheet owner)
3. **Who has access:** Anyone
4. Description: `Voodoo Tracker public read API`
5. Copy the **Web app URL** → `readApiUrl` in site config (default `doGet` returns JSON; `?view=api` is the same).

This deployment:

- Serves **read-only** JSON via `publicApiResponse_()` only (no `doPost`, no writes from HTTP).
- Returns **“Not authorized”** for `?view=admin` unless a signed-in user’s email matches `OWNER_EMAIL` (anonymous and other Google accounts cannot open the admin UI).
- Blocks writes via `google.script.run`: every admin RPC starts with `assertAdmin_()` so only the owner’s signed-in session can mutate the Sheet (anonymous visitors have an empty active user; other Google users do not match `OWNER_EMAIL`).

Responses are cached **60 seconds** (`CacheService`; large JSON is split into ~90KB chunks because each key is limited to 100KB). Privacy stripping matches `scripts/build-data.mjs`. Meetings/history/tags load from GitHub `main` `data/*.json` until you add Sheet tabs.

## 4. Admin panel (owner only)

1. **Deploy → New deployment → Web app** (second deployment, same project)
2. **Execute as:** User accessing the web app
3. **Who has access:** Only myself
4. Open: `YOUR_DEPLOYMENT_URL?view=admin` while signed in as the owner.

The admin UI uses `google.script.run` (not public `doPost`). Writes use `LockService`, match rows by **ID column**, `appendRow` / `setValues` / `deleteRow`, and append **Change Log** rows.

Prefer this deployment URL for `adminPanelUrl` in site config so the panel is not served from the public “Anyone” deployment.

## 5. Site config (GitHub Pages)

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
| `readApiUrl` | Public JSON web app (deployment #3 — owner + Anyone) |
| `adminPanelUrl` | Admin web app (deployment #4 — user + Only myself) |

## 6. GitHub Actions snapshot (optional)

Repository secret **`READ_API_URL`** = same as `readApiUrl`.

Hourly workflow `.github/workflows/refresh-snapshot.yml` refreshes `public/data/site.json` when the secret is set; otherwise no-op.

## 7. Verify (including security)

1. Open `readApiUrl` in a browser — JSON with `games`, `generatedAt`, `dataSource: "live"`.
2. **Incognito / signed out:** open `PUBLIC_READ_URL?view=admin` — plain page body must say **Not authorized** (not the admin UI).
3. **Incognito:** attempting admin writes must fail (no admin HTML to drive `google.script.run`; RPCs throw `Not authorized` if invoked).
4. Signed in as owner on the **admin** deployment URL → admin UI loads; edit a row → **Change Log** tab updates; public API reflects changes within ~60s.
5. Edit a game **Status** directly in the Sheet → within ~60s the read API reflects it.