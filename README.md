# Folio — the office workspace

A self-hosted, Notion-style workspace for the office network: pages, wikis and databases, plus a built-in **client work log** (Clients → Tasks → timestamped Entries) with **day history** and **task access rules**.

Everything runs on one PC. All data lives in `data/` (one SQLite file plus uploads), so backing up is just copying a folder.

## Daily use

1. **Clients** → pick a client (or create one).
2. **New task** → title, assignees, due date, priority.
3. Inside the task, use **Add entry** to log what you did. Each entry is stamped with the date, time and your name; time spent is optional (`45m`, `1h 30m`, `1.5h`, `1:30`).
4. **My day** shows everything you did on any date. **Team day** shows everyone's, grouped by person, client or time. Both export to CSV/PDF.

**Who can edit a task:** whoever created it, plus its assignees. Everyone else can open it read-only and comment. Only the creator (or an admin) can reassign, move or delete a task. Each entry can be edited only by its author, and the old text is kept as a revision.

## Run it (development)

```powershell
npm install
npm run dev
```

Open http://localhost:3300. The first time, Folio shows **Set up sign-in**: type the code from `data/setup-code.txt` and choose the admin's ID and password.

## Accounts

- **Ask for an account**: anyone can fill it in on the sign-in screen. It does nothing until an admin accepts it in **Admin → People**.
- **Add person** (Admin → People): the admin picks the ID and Folio makes a temporary password. The person chooses their own on first sign-in.
- **Forgot a password:** Admin → People → **Reset login**. If the admin forgets theirs, run `npm run reset-admin` on the server; it saves a temporary password in `data/admin-login.txt`.
- Five wrong tries locks that ID for a minute.

## Run it for the office (production)

Requires Node.js 24 LTS or newer (Folio uses the built-in `node:sqlite`, so there is nothing to compile). This PC has Node 26.

```powershell
npm install
npm run build
npm install -g pm2 pm2-windows-startup
pm2 start ecosystem.config.cjs
pm2 save
pm2-startup install
```

`npm start` runs the same fast version without PM2.

Folio then starts with Windows and restarts itself if it stops. `pm2 logs folio` shows the log; `pm2 restart folio` restarts it after an update (`git pull` / copy files → `npm install` → `npm run build` → `pm2 restart folio`).

### Let other PCs connect

1. Allow port 3300 through the firewall, on private networks only (run in an admin PowerShell):
   ```powershell
   New-NetFirewallRule -DisplayName "Folio 3300" -Direction Inbound -Protocol TCP -LocalPort 3300 -Action Allow -Profile Private
   ```
2. Make sure Windows treats the office network as **Private** (Settings → Network → your connection → Network profile type).
3. Reserve this PC's IP address on the office router (DHCP reservation) so the address never changes.
4. Everyone bookmarks `http://<this-pc-ip>:3300`. **Admin → Network** shows the address and a QR code for phones; "Add to Home screen" installs it like an app.

## Settings (`.env`)

| Key | Default | What it does |
|---|---|---|
| `PORT` | `3300` | Port to serve on |
| `DATA_DIR` | `./data` | Where the database, uploads and backups live |
| `BACKUP_EXTRA_DIR` | *(empty)* | Second backup location, e.g. a NAS share or another drive |
| `COOKIE_SECRET` | *(auto)* | Signs login cookies; generated into `data/secret.key` if empty |
| `APP_TIMEZONE` | `Asia/Kolkata` | Timezone that decides which day an entry belongs to |

## Backups

- Automatic: hourly (keeps 48) and daily (keeps 30), in `data/backups/`, plus `BACKUP_EXTRA_DIR` if set.
- Manual: **Admin → Backups → Back up now**, or `npm run backup`.
- Restore: **Admin → Backups → Restore**. A safety backup of the current data is taken first, then Folio restarts (PM2 brings it back up within seconds).
- To move Folio to another PC, stop it and copy the whole `data/` folder.

## Integrations

- **Webhooks** (Admin → Integrations): Folio POSTs JSON for events like `entry.created` and `task.completed`.
- **REST API** with tokens from Admin → Integrations, sent as `Authorization: Bearer <token>`:
  - `GET /api/v1/clients`
  - `GET /api/v1/tasks?client=&status=&person=`
  - `GET /api/v1/entries?from=YYYY-MM-DD&to=YYYY-MM-DD&client=&task=&person=`
  - `POST /api/v1/entries` with `{ "task_id", "text", "minutes"?, "type"? }`. This uses the same edit rules as the app.
- **CSV export** of entries: `/api/export/entries?from=…&to=…&client=…&person=…` (add `&format=md` for Markdown).

## Security note

Sign-in is an ID and password (stored hashed), and an admin has to accept every account. Passwords travel over plain HTTP unless the server sits behind HTTPS, so keep port 3300 inside the office network or put an HTTPS proxy in front.

## Stack

Next.js 16 (App Router, server actions) · React 19 · custom `server.ts` serving Next and the live-editing WebSocket on one port · BlockNote editor · Yjs + Hocuspocus for real-time co-editing (y-indexeddb keeps offline edits) · Node's built-in SQLite with FTS5 search · Tailwind CSS v4 · PM2.

## Tests

```powershell
npm test
```

Covers the task/page access rules, the formula engine, IST day boundaries and time parsing, and database filters/sorts/groups.
