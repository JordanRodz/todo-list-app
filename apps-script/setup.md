# Apps Script Deployment Guide

Follow these steps in order. The whole process takes about 10 minutes.

---

## Step 1 — Create the Google Sheet

1. Go to [Google Drive](https://drive.google.com) and sign in as **jordanr0004@gmail.com**
2. Click **New → Google Sheets → Blank spreadsheet**
3. Rename the spreadsheet: click "Untitled spreadsheet" at the top and type **To-Do List**
4. Create four sheet tabs by clicking the **+** button at the bottom left. Name them exactly:
   - `Tasks`
   - `Recurring Templates`
   - `History`
   - `Config`

   > You can delete the default "Sheet1" tab once the others are created.

5. Add header rows to each tab:

**Tasks** (row 1):
| Task ID | Title | Category | Status | Created Date | Due Date | Completed Date | Day Counter | Is Recurring | Notes |
|---|---|---|---|---|---|---|---|---|---|

**Recurring Templates** (row 1):
| Template ID | Title Prefix | Variable Value | Category | Schedule | Days of Week | Is Active |
|---|---|---|---|---|---|---|

**History** (row 1):
| Task ID | Title | Category | Completed Date | Days Carried |
|---|---|---|---|---|

**Config** (row 1):
| Key | Value |
|---|---|

6. Copy the **Spreadsheet ID** from the URL bar. It looks like this:
   ```
   https://docs.google.com/spreadsheets/d/SPREADSHEET_ID_HERE/edit
   ```
   Save this ID — you will need it in Step 3.

---

## Step 2 — Open Apps Script

1. In your Google Sheet, click **Extensions → Apps Script**
2. The Apps Script editor opens in a new tab
3. Delete any placeholder code in the editor (the default `function myFunction() {}`)
4. Open the file `apps-script/Code.gs` from this repository
5. Copy its entire contents and paste it into the Apps Script editor
6. Click the floppy disk icon (or press **Ctrl+S / Cmd+S**) to save
7. Name the project: click "Untitled project" at the top and type **To-Do List**

---

## Step 3 — Set the Spreadsheet ID

1. In the Apps Script editor, click the gear icon (**Project Settings**) in the left sidebar
2. Scroll down to **Script Properties**
3. Click **Add script property**
4. Set:
   - **Property**: `spreadsheetId`
   - **Value**: paste the Spreadsheet ID you copied in Step 1
5. Click **Save script properties**

---

## Step 4 — Run the Setup Function

1. In the Apps Script editor, click the dropdown next to the Run button (it shows a function name)
2. Select **setup** from the dropdown
3. Click **Run**
4. You will be prompted to authorize the script — click **Review permissions**, choose your Google account, and click **Allow**
5. After it runs, check the **Execution log** at the bottom — you should see:
   ```
   Setup complete. Spreadsheet: To-Do List
   Seeded 2 recurring templates.
   ```
6. Open your Google Sheet and verify:
   - **Config** tab has two rows: `lastResetDate` and `appVersion`
   - **Recurring Templates** tab has two rows (CFA Study and Love and Respect)

---

## Step 5 — Deploy as Web App

1. In the Apps Script editor, click **Deploy → New deployment**
2. Click the gear icon next to "Select type" and choose **Web app**
3. Configure:
   - **Description**: `To-Do List v1`
   - **Execute as**: `Me (jordanr0004@gmail.com)`
   - **Who has access**: `Anyone`
4. Click **Deploy**
5. Copy the **Web app URL** — it ends in `/exec` and looks like:
   ```
   https://script.google.com/macros/s/AKfy.../exec
   ```
   > **Important:** Always use the `/exec` URL, not the `/dev` URL. The `/dev` URL requires you to be logged in and will break CORS.

---

## Step 6 — Add the URL to config.js

1. Open `config.js` in this repository
2. Find the line:
   ```javascript
   const APPS_SCRIPT_URL = '';
   ```
3. Paste your Web App URL between the quotes:
   ```javascript
   const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfy.../exec';
   ```
4. Save the file

---

## Step 7 — Set the Daily Reset Trigger

This trigger runs `dailyReset()` automatically at midnight Pacific time.

1. In the Apps Script editor, click the **clock icon** (Triggers) in the left sidebar
2. Click **+ Add Trigger** (bottom right)
3. Configure:
   - **Function to run**: `scheduledDailyReset`
   - **Deployment to run**: `Head`
   - **Event source**: `Time-driven`
   - **Type of time based trigger**: `Day timer`
   - **Time of day**: `Midnight to 1am`
4. Click **Save**

> The trigger fires once per night between midnight and 1 AM Pacific. It carries forward unchecked tasks, clears Meals tasks, repopulates recurring templates, and purges history older than 7 days.

---

## Step 8 — Test the Connection

1. Open your `todo-list-app` site (locally via `index.html` or on GitHub Pages)
2. Enter your PIN
3. Go to the **Add** tab and add a test task
4. Switch to the **Today** tab — the task should appear
5. Open your Google Sheet **Tasks** tab and verify the row was written

If the task does not appear in the sheet, check the troubleshooting section in the README.

---

## Redeploying After Code Changes

If you update `Code.gs` and want the changes to take effect:

1. In Apps Script, click **Deploy → Manage deployments**
2. Click the pencil (edit) icon on your deployment
3. Change the **Version** dropdown to **New version**
4. Click **Deploy**

> The Web App URL does **not** change when you create a new version — no need to update `config.js`.

---

## Notes on Internal Data Format

- Recurring tasks store the `templateId` in the **Notes** column (column 10 of the Tasks sheet). This is used internally to detect duplicates when repopulating templates each morning. Do not manually edit this value.
- If a task was created from a template, its **Notes** column contains a UUID, not free text. Manually added tasks have user-provided notes (or blank).
- The **Days of Week** column in Recurring Templates uses comma-separated numbers: `0`=Sunday, `1`=Monday … `6`=Saturday. Example: `1,2,3,4,5` for weekdays.
