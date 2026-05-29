// ═══════════════════════════════════════════════════════════════
// To-Do List — Google Apps Script Backend
// ═══════════════════════════════════════════════════════════════
//
// SETUP: Before deploying, set your spreadsheet ID in
//   Extensions → Apps Script → Project Settings → Script Properties
//   Key: spreadsheetId   Value: <your-google-sheet-id>
//
// Then run setup() once to initialize Config and seed templates.
// ═══════════════════════════════════════════════════════════════

// ── Sheet column indices (0-based) ──
// Tasks:              [0]taskId [1]title [2]category [3]status [4]createdDate
//                     [5]dueDate [6]completedDate [7]dayCounter [8]isRecurring [9]notes/templateRef
// Recurring Templates:[0]templateId [1]titlePrefix [2]variableValue [3]category
//                     [4]schedule [5]daysOfWeek [6]isActive
// History:            [0]taskId [1]title [2]category [3]completedDate [4]daysCarried
// Config:             [0]key [1]value

const HISTORY_DAYS = 7;

// ─────────────────────────────────────────
// SHEET ACCESSORS
// ─────────────────────────────────────────

function getSpreadsheet() {
  const id = PropertiesService.getScriptProperties().getProperty('spreadsheetId');
  if (!id) throw new Error('spreadsheetId not set in Script Properties. See setup instructions.');
  return SpreadsheetApp.openById(id);
}

function tasksSheet()     { return getSpreadsheet().getSheetByName('Tasks'); }
function templatesSheet() { return getSpreadsheet().getSheetByName('Recurring Templates'); }
function historySheet()   { return getSpreadsheet().getSheetByName('History'); }
function configSheet()    { return getSpreadsheet().getSheetByName('Config'); }

// ─────────────────────────────────────────
// RESPONSE HELPER
// ─────────────────────────────────────────

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ─────────────────────────────────────────
// doGet — Read endpoint
// ─────────────────────────────────────────

function doGet(e) {
  try {
    const action = (e.parameter && e.parameter.action) || '';
    let data;
    switch (action) {
      case 'getTasks':     data = getTasks();     break;
      case 'getHistory':   data = getHistory();   break;
      case 'getTemplates': data = getTemplates(); break;
      case 'getConfig':    data = getConfig();    break;
      default: return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
    }
    return jsonResponse({ ok: true, data: data });
  } catch (err) {
    Logger.log('doGet error: ' + err.message);
    return jsonResponse({ ok: false, error: err.message });
  }
}

// ─────────────────────────────────────────
// doPost — Write endpoint
// ─────────────────────────────────────────

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    const action  = payload.action || '';
    let result;
    switch (action) {
      case 'addTask':        result = addTask(payload);        break;
      case 'completeTask':   result = completeTask(payload);   break;
      case 'dismissTask':    result = dismissTask(payload);    break;
      case 'deferTask':      result = deferTask(payload);      break;
      case 'updateTemplate': result = updateTemplate(payload); break;
      case 'addTemplate':    result = addTemplate(payload);    break;
      case 'resetDay':       result = dailyReset();            break;
      case 'clearCompleted': result = clearCompleted();        break;
      default: return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
    }
    return jsonResponse({ ok: true, ...result });
  } catch (err) {
    Logger.log('doPost error: ' + err.message);
    return jsonResponse({ ok: false, error: err.message });
  }
}

// ─────────────────────────────────────────
// READ OPERATIONS
// ─────────────────────────────────────────

function getTasks() {
  const sheet = tasksSheet();
  const rows  = getDataRows(sheet);
  const today = todayStr();
  const tasks = [];

  rows.forEach(row => {
    const status        = String(row[3]);
    const dueDate       = formatDate(row[5]);
    const completedDate = formatDate(row[6]);

    const activeAndDue      = status === 'active'    && dueDate       <= today;
    const completedToday    = status === 'completed' && completedDate === today;

    if (activeAndDue || completedToday) {
      tasks.push(rowToTask(row));
    }
  });

  return tasks;
}

function getHistory() {
  const sheet  = historySheet();
  const rows   = getDataRows(sheet);
  const cutoff = pastDateStr(HISTORY_DAYS);

  return rows
    .filter(row => formatDate(row[3]) >= cutoff)
    .map(row => ({
      taskId:        String(row[0]),
      title:         String(row[1]),
      category:      String(row[2]),
      completedDate: formatDate(row[3]),
      daysCarried:   Number(row[4]) || 0,
    }));
}

function getTemplates() {
  const sheet = templatesSheet();
  const rows  = getDataRows(sheet);
  return rows
    .filter(row => row[6] !== false && String(row[6]) !== 'false')
    .map(rowToTemplate);
}

function getConfig() {
  const sheet = configSheet();
  const rows  = getDataRows(sheet);
  const config = {};
  rows.forEach(row => { config[String(row[0])] = String(row[1]); });
  return config;
}

// ─────────────────────────────────────────
// WRITE OPERATIONS
// ─────────────────────────────────────────

function addTask(p) {
  const id    = generateId();
  const today = todayStr();
  tasksSheet().appendRow([
    id,
    String(p.title || ''),
    String(p.category || 'personal'),
    'active',
    today,
    String(p.dueDate || today),
    '',
    0,
    false,
    String(p.notes || ''),
  ]);
  return { taskId: id };
}

function completeTask(p) {
  const sheet   = tasksSheet();
  const rowNum  = findRow(sheet, 0, p.taskId);
  if (!rowNum) throw new Error('Task not found: ' + p.taskId);

  const today   = todayStr();
  const rowData = sheet.getRange(rowNum, 1, 1, 10).getValues()[0];
  const task    = rowToTask(rowData);

  sheet.getRange(rowNum, 4).setValue('completed'); // Status
  sheet.getRange(rowNum, 7).setValue(today);       // Completed Date

  // Append to History
  historySheet().appendRow([
    task.taskId,
    task.title,
    task.category,
    today,
    task.dayCounter,
  ]);

  return { ok: true };
}

function dismissTask(p) {
  const sheet  = tasksSheet();
  const rowNum = findRow(sheet, 0, p.taskId);
  if (!rowNum) throw new Error('Task not found: ' + p.taskId);
  sheet.getRange(rowNum, 4).setValue('dismissed');
  return { ok: true };
}

function deferTask(p) {
  const sheet  = tasksSheet();
  const rowNum = findRow(sheet, 0, p.taskId);
  if (!rowNum) throw new Error('Task not found: ' + p.taskId);
  sheet.getRange(rowNum, 4).setValue('active');  // Status
  sheet.getRange(rowNum, 6).setValue(String(p.newDate)); // Due Date
  sheet.getRange(rowNum, 8).setValue(0);          // Reset Day Counter
  return { ok: true };
}

function updateTemplate(p) {
  const sheet  = templatesSheet();
  const rowNum = findRow(sheet, 0, p.templateId);
  if (!rowNum) throw new Error('Template not found: ' + p.templateId);
  sheet.getRange(rowNum, 3).setValue(String(p.variableValue || '')); // Variable Value
  return { ok: true };
}

function addTemplate(p) {
  const id = generateId();
  templatesSheet().appendRow([
    id,
    String(p.titlePrefix || ''),
    String(p.variableValue || ''),
    String(p.category || 'personal'),
    String(p.schedule || 'daily'),
    String(p.daysOfWeek || ''),
    true,
  ]);
  return { templateId: id };
}

function clearCompleted() {
  const sheet = tasksSheet();
  const today = todayStr();
  const rows  = sheet.getDataRange().getValues();

  // Delete from bottom up to keep row indices valid
  for (let i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][3]) === 'completed' && formatDate(rows[i][6]) === today) {
      sheet.deleteRow(i + 1);
    }
  }
  return { ok: true };
}

// ─────────────────────────────────────────
// DAILY RESET
// ─────────────────────────────────────────

function dailyReset() {
  const tSheet  = tasksSheet();
  const tplSh   = templatesSheet();
  const histSh  = historySheet();
  const cfgSh   = configSheet();
  const today   = todayStr();

  const rows = tSheet.getDataRange().getValues();

  // Process active tasks from bottom up (safe for potential deletes later)
  for (let i = rows.length - 1; i >= 1; i--) {
    const row        = rows[i];
    const status     = String(row[3]);
    const category   = String(row[2]);
    const dayCounter = Number(row[7]) || 0;

    if (status !== 'active') continue;

    if (category === 'meals') {
      // Meals always clear at midnight
      tSheet.getRange(i + 1, 4).setValue('dismissed');
    } else {
      // Non-meals: carry forward — bump counter, reset due date to today
      tSheet.getRange(i + 1, 6).setValue(today);           // Due Date → today
      tSheet.getRange(i + 1, 8).setValue(dayCounter + 1);  // Day Counter + 1
    }
  }

  // Repopulate recurring templates for the new day
  populateRecurringTasks(today, tSheet, tplSh);

  // Purge history older than HISTORY_DAYS
  purgeOldHistory(histSh);

  // Record reset date
  setConfigValue(cfgSh, 'lastResetDate', today);

  return { ok: true, resetDate: today };
}

// Triggered by time-based trigger at midnight Pacific
function scheduledDailyReset() {
  dailyReset();
}

function populateRecurringTasks(today, tSheet, tplSh) {
  const todayDate = new Date(today + 'T12:00:00');
  const dow       = todayDate.getDay(); // 0 = Sunday

  const tplRows  = getDataRows(tplSh);
  const taskRows = tSheet.getDataRange().getValues();

  tplRows.forEach(tplRow => {
    const tpl = rowToTemplate(tplRow);
    if (!tpl.isActive) return;
    if (!scheduleFires(tpl, dow)) return;

    // Check: does an active recurring task for this template already exist today?
    const alreadyExists = taskRows.slice(1).some(row =>
      String(row[9]) === tpl.templateId &&
      formatDate(row[5]) === today &&
      String(row[3]) === 'active'
    );
    if (alreadyExists) return;

    const title = tpl.titlePrefix.replace(/\[.*?\]/, tpl.variableValue || '');

    tSheet.appendRow([
      generateId(),
      title,
      tpl.category,
      'active',
      today,
      today,
      '',
      0,
      true,
      tpl.templateId, // Stored in notes column as internal reference for duplicate detection
    ]);
  });
}

function scheduleFires(tpl, dayOfWeek) {
  switch (String(tpl.schedule)) {
    case 'daily':    return true;
    case 'weekdays': return dayOfWeek >= 1 && dayOfWeek <= 5;
    case 'specific': {
      if (!tpl.daysOfWeek) return false;
      const days = String(tpl.daysOfWeek).split(',').map(d => parseInt(d, 10));
      return days.includes(dayOfWeek);
    }
    default: return true;
  }
}

function purgeOldHistory(histSh) {
  const cutoff = pastDateStr(HISTORY_DAYS);
  const rows   = histSh.getDataRange().getValues();
  for (let i = rows.length - 1; i >= 1; i--) {
    if (formatDate(rows[i][3]) < cutoff) histSh.deleteRow(i + 1);
  }
}

// ─────────────────────────────────────────
// INITIAL SETUP — run once after deployment
// ─────────────────────────────────────────

function setup() {
  _initConfig();
  _seedTemplates();
  Logger.log('Setup complete. Spreadsheet: ' + getSpreadsheet().getName());
}

function _initConfig() {
  const sheet = configSheet();
  if (getDataRows(sheet).length > 0) {
    Logger.log('Config already initialized.');
    return;
  }
  sheet.appendRow(['lastResetDate', '']);
  sheet.appendRow(['appVersion', '1.0.0']);
}

function _seedTemplates() {
  const sheet = templatesSheet();
  if (getDataRows(sheet).length > 0) {
    Logger.log('Templates already seeded.');
    return;
  }
  sheet.appendRow([generateId(), 'CFA Study — [Enter Module]',              'Enter Module', 'cfa',      'daily', '', true]);
  sheet.appendRow([generateId(), 'Read Love and Respect — Chapter [1]',     '1',            'personal', 'daily', '', true]);
  Logger.log('Seeded 2 recurring templates.');
}

// ─────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────

function todayStr() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function pastDateStr(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function formatDate(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val).slice(0, 10);
}

function generateId() {
  return Utilities.getUuid();
}

// Returns all data rows except header (row index 1+)
function getDataRows(sheet) {
  const all = sheet.getDataRange().getValues();
  return all.length > 1 ? all.slice(1) : [];
}

// Returns 1-based sheet row number for first row where column colIdx matches value
function findRow(sheet, colIdx, value) {
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][colIdx]) === String(value)) return i + 1;
  }
  return null;
}

function rowToTask(row) {
  return {
    taskId:        String(row[0]),
    title:         String(row[1]),
    category:      String(row[2]),
    status:        String(row[3]),
    createdDate:   formatDate(row[4]),
    dueDate:       formatDate(row[5]),
    completedDate: formatDate(row[6]),
    dayCounter:    Number(row[7]) || 0,
    isRecurring:   row[8] === true || String(row[8]) === 'true',
    notes:         String(row[9] || ''),
  };
}

function rowToTemplate(row) {
  return {
    templateId:    String(row[0]),
    titlePrefix:   String(row[1]),
    variableValue: String(row[2] || ''),
    category:      String(row[3]),
    schedule:      String(row[4] || 'daily'),
    daysOfWeek:    String(row[5] || ''),
    isActive:      row[6] !== false && String(row[6]) !== 'false',
  };
}

function setConfigValue(sheet, key, value) {
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === key) {
      sheet.getRange(i + 1, 2).setValue(value);
      return;
    }
  }
  sheet.appendRow([key, value]);
}
