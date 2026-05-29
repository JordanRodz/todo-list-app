# To-Do List

A personal daily to-do list PWA hosted on GitHub Pages, backed by Google Sheets. Designed as a mobile-first daily driver — install it on your iPhone home screen for a native app experience.

---

## ⚠️ IMPORTANT: Set Your PIN Before Deploying

Open `config.js` and change `APP_PIN` from `"0000"` to your chosen 4-digit PIN **before** pushing to GitHub:

```javascript
const APP_PIN = '1234'; // replace with your actual PIN
```

**Never share `config.js` publicly or commit it with your real PIN visible.** If your repository is public (as recommended for GitHub Pages), anyone who views the source can read the PIN. To protect it:

- Set your PIN, push the repo, then immediately open `config.js` locally and confirm the value is correct
- Consider adding `config.js` to `.gitignore` if you want to keep the PIN out of git history entirely — but you will need to add the file manually to each device where you clone the repo
- Do not share the GitHub Pages URL with anyone you don't want accessing your task list

---

## Setup Overview

1. Set your PIN in `config.js`
2. Generate PWA icons using `generate-icons.html`
3. Create the Google Sheet with four tabs
4. Deploy Google Apps Script as a Web App
5. Paste the Web App URL into `config.js`
6. Set the nightly reset trigger in Apps Script
7. Enable GitHub Pages
8. Install as PWA on iPhone

---

## 1. Set Your PIN

See the warning section above. Edit `config.js`:

```javascript
const APP_PIN = 'XXXX'; // your 4-digit PIN
```

---

## 2. Generate PWA Icons

1. Open `generate-icons.html` in any browser (double-click the file)
2. Click **Download Both Icons**
3. Two files will download: `icon-192.png` and `icon-512.png`
4. Move both files into the `todo-list-app/` root folder (same level as `index.html`)

---

## 3. Create the Google Sheet

Full instructions are in [`apps-script/setup.md`](apps-script/setup.md).

**Quick reference — four sheet tabs with these exact names and column headers:**

**Tasks**
`Task ID | Title | Category | Status | Created Date | Due Date | Completed Date | Day Counter | Is Recurring | Notes`

**Recurring Templates**
`Template ID | Title Prefix | Variable Value | Category | Schedule | Days of Week | Is Active`

**History**
`Task ID | Title | Category | Completed Date | Days Carried`

**Config**
`Key | Value`

---

## 4. Deploy Apps Script

Full instructions are in [`apps-script/setup.md`](apps-script/setup.md).

**Quick reference:**

1. In your Google Sheet: **Extensions → Apps Script**
2. Paste the contents of `apps-script/Code.gs` into the editor
3. Go to **Project Settings → Script Properties** and add:
   - Key: `spreadsheetId` / Value: your Sheet ID (from the URL)
4. Run the `setup()` function once to seed Config and templates
5. **Deploy → New deployment → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
6. Copy the `/exec` URL
7. Paste it into `config.js`:
   ```javascript
   const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/.../exec';
   ```

---

## 5. Set the Nightly Reset Trigger

In the Apps Script editor:

1. Click the **clock icon** (Triggers) in the left sidebar
2. Click **+ Add Trigger**
3. Set:
   - Function: `scheduledDailyReset`
   - Event source: `Time-driven`
   - Type: `Day timer`
   - Time: `Midnight to 1am`
4. Click **Save**

The trigger runs once per night and:
- Carries forward all unchecked non-Meals tasks (increments their day counter)
- Clears all Meals tasks regardless of completion status
- Repopulates recurring template tasks for the new day
- Purges History entries older than 7 days
- Updates the last reset date in Config

---

## 6. Enable GitHub Pages

1. Push the repository to GitHub (see the GitHub Push section below)
2. Go to your repository on GitHub
3. Click **Settings → Pages**
4. Under **Source**, select **Deploy from a branch**
5. Select **main** branch, **/ (root)** folder
6. Click **Save**
7. GitHub Pages will publish your app at:
   ```
   https://jordanr0004.github.io/todo-list-app/
   ```
   It may take 1–2 minutes for the first deployment to go live.

---

## 7. Install as PWA on iPhone

1. Open Safari on your iPhone (must be Safari — Chrome on iOS cannot install PWAs)
2. Navigate to your GitHub Pages URL
3. Enter your PIN to confirm the app loads correctly
4. Tap the **Share** button (box with arrow pointing up)
5. Scroll down and tap **Add to Home Screen**
6. The name will pre-fill as "To-Do" — keep it or change it
7. Tap **Add**

The app icon will appear on your home screen. Tapping it opens the app full-screen with no Safari browser bar, just like a native app.

**Tip:** After installing, open the app from the home screen icon (not from Safari) to confirm the standalone experience works correctly.

---

## 8. Install as PWA on Android

1. Open Chrome on your Android device
2. Navigate to your GitHub Pages URL
3. Tap the **three-dot menu** (top right)
4. Tap **Add to Home screen** or **Install app**
5. Tap **Install** on the confirmation prompt

Android Chrome may also show an automatic install banner at the bottom of the screen.

---

## Storage: localStorage and sessionStorage

The app uses two browser storage mechanisms:

| Storage | What it stores | When it clears |
|---|---|---|
| `sessionStorage` | PIN unlock state, active tab | When the browser tab is closed |
| `localStorage` | Meals visibility preference | Never (until manually cleared) |

**To clear all app storage:**

- **iPhone Safari:** Settings → Safari → Clear History and Website Data (clears everything) — or go to Settings → Safari → Advanced → Website Data → find the site and swipe to delete
- **Desktop Chrome/Edge:** DevTools → Application → Storage → Clear site data
- **Any browser:** The app's Settings tab has a "Clear Today's Completed Tasks" button that clears completed tasks from view without touching storage

Clearing sessionStorage logs you out (PIN required on next open). Clearing localStorage resets the Meals visibility preference to "on".

---

## Troubleshooting

**Tasks not syncing / nothing saves**

- Confirm `APPS_SCRIPT_URL` in `config.js` is set and ends in `/exec` (not `/dev`)
- Open the Settings tab in the app — the URL should display there
- Open your browser's DevTools → Console and look for network errors
- Make sure the Apps Script deployment has "Who has access: Anyone" (not "Only myself")
- If you recently updated `Code.gs`, redeploy: Apps Script → Deploy → Manage deployments → edit → New version

**Recurring tasks not populating**

- Confirm the `scheduledDailyReset` trigger is set (Apps Script → Triggers clock icon)
- You can manually trigger it: in Apps Script, select `scheduledDailyReset` in the function dropdown and click Run
- Check the Recurring Templates tab in your Google Sheet — templates must have `Is Active = TRUE`
- The two default templates are seeded by `setup()` — if the sheet is empty, run `setup()` again

**PIN issues — locked out**

- The PIN is stored only in `config.js` — open that file to confirm the value
- If you forgot your PIN, open `config.js`, find `APP_PIN`, and read the value
- If you're locked out on a device, clear the site's sessionStorage (see Storage section above) — this just resets the login state, it does not change the PIN

**App shows "Apps Script URL not set" toast**

- Open `config.js` and confirm `APPS_SCRIPT_URL` has a value
- If you just added the URL, push the updated `config.js` to GitHub and wait ~1 minute for Pages to redeploy

**Evening mode not showing**

- Evening mode activates automatically at 7 PM (19:00) local time
- You can adjust the hour in `config.js` by changing `EVENING_MODE_HOUR`
- If you are past 7 PM and still see morning view, tap the refresh button (↻) in the top right of the Today tab

**Offline tasks not syncing when back online**

- The service worker queues failed POST requests in IndexedDB
- When you reopen the app with a connection, it sends a message to the service worker to replay the queue
- You will see a "Synced X offline actions" toast if items were replayed
- If items seem stuck, close and reopen the app to trigger a fresh replay attempt

**Icons not showing / PWA install prompt not appearing**

- Make sure `icon-192.png` and `icon-512.png` are in the repository root (generated via `generate-icons.html`)
- GitHub Pages must be active and serving the site over HTTPS (required for PWA)
- iOS requires Safari — Chrome on iOS cannot install PWAs

**Dark mode not working**

- Dark mode follows your system preference (`prefers-color-scheme` media query)
- On iPhone: Settings → Display & Brightness → Dark
- On Mac: System Settings → Appearance → Dark

**History tab is empty**

- History is populated when tasks are completed (checkmark tapped or swipe right)
- History only shows the past 7 days — older entries are purged by the nightly reset
- If you just set up the app today, history will be empty until you complete tasks

---

## GitHub Push

After setup is confirmed:

```bash
cd todo-list-app
git init
git add .
git commit -m "Initial build — To-Do List PWA"
git remote add origin https://github.com/jordanr0004/todo-list-app.git
git push -u origin main
```

**Before pushing:** confirm `config.js` contains your real PIN and the Apps Script URL. If you want to keep your PIN out of git history, add `config.js` to `.gitignore` first.

**After pushing:** enable GitHub Pages in the repository Settings (see Step 6 above).

---

## Updating the App

To push changes after initial deployment:

```bash
git add config.js  # or whichever files changed
git commit -m "Update Apps Script URL / adjust PIN / etc."
git push
```

GitHub Pages redeploys automatically within ~1 minute of each push.

---

## Future: Morning Brief Integration

This section documents the Google Sheets structure for a future Claude Code session that will integrate the To-Do List with the Gmail Morning Assistant.

**Spreadsheet name:** `To-Do List` (in jordanr0004@gmail.com Google Drive)

**Sheet to read from:** `Tasks`

**Filter for today's active tasks:**
- Column 4 (`Status`) = `active`
- Column 6 (`Due Date`) = today's date in `yyyy-MM-dd` format

**Columns the morning brief needs:**

| Column | Header | Index (0-based) | Notes |
|---|---|---|---|
| 2 | Title | 1 | The task description |
| 3 | Category | 2 | work, personal, cfa, appointments, wedding, meals |
| 8 | Day Counter | 7 | 0 = new today; >0 = carried forward N days |

**Carried-forward priority:** Sort by Day Counter descending so oldest tasks surface first in the brief.

**Apps Script doGet endpoint:**

```
GET https://script.google.com/macros/s/.../exec?action=getTasks
```

Response shape:
```json
{
  "ok": true,
  "data": [
    {
      "taskId": "uuid",
      "title": "CFA Study — Derivatives LM2",
      "category": "cfa",
      "status": "active",
      "dueDate": "2026-05-28",
      "dayCounter": 0,
      "isRecurring": true,
      "notes": ""
    }
  ]
}
```

**Integration approach for the future session:**

1. The Gmail Morning Assistant fetches the `getTasks` endpoint at brief-generation time (7:15 AM PDT)
2. Filters `data` array for `status === "active"` and `dueDate === todayStr`
3. Groups by category, surfaces high-`dayCounter` tasks prominently
4. Includes a "Today's Tasks" section in the morning email brief

**Note:** The Apps Script URL will be stored in the Morning Assistant's Google Sheet config or as an environment variable — the future session should ask for this URL at setup time.

This integration will be built in a separate Claude Code session once both projects are confirmed working independently.
