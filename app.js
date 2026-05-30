'use strict';

// ═══════════════════════════════════════════
// STATE
// ═══════════════════════════════════════════
const state = {
  tasks:           [],
  templates:       [],
  history:         [],
  historyFilter:   'all',
  showMeals:       true,
  pendingDismissId: null,
  pendingDeferId:   null,
  showMorningView:  true,
  addTaskCategory:  null,
  addTplCategory:   null,
};

// ═══════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateLabel(isoDate) {
  const [y, m, day] = isoDate.split('-').map(Number);
  const d = new Date(y, m - 1, day);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((today - d) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

function getCategoryName(id) {
  return CATEGORIES.find(c => c.id === id)?.name ?? id;
}

function isMealsCat(id) {
  return CATEGORIES.find(c => c.id === id)?.isMeals ?? false;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function localId() {
  return 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
}

// ═══════════════════════════════════════════
// TOAST
// ═══════════════════════════════════════════
let _toastTimer = null;

function showToast(msg, ms = 2800) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('visible'), ms);
}

// ═══════════════════════════════════════════
// LOADING OVERLAY
// ═══════════════════════════════════════════
let _loadCount = 0;

function showLoading() {
  _loadCount++;
  document.getElementById('loading-overlay').hidden = false;
}

function hideLoading() {
  _loadCount = Math.max(0, _loadCount - 1);
  if (_loadCount === 0) document.getElementById('loading-overlay').hidden = true;
}

// ═══════════════════════════════════════════
// API MODULE
// ═══════════════════════════════════════════

function apiReady() {
  return typeof APPS_SCRIPT_URL === 'string' && APPS_SCRIPT_URL.trim() !== '';
}

async function apiGet(action, params = {}) {
  if (!apiReady()) return { data: [] };
  const url = new URL(APPS_SCRIPT_URL);
  url.searchParams.set('action', action);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)));
  const res = await fetch(url.toString(), { redirect: 'follow' });
  if (!res.ok) throw new Error(`GET ${action} → ${res.status}`);
  return res.json();
}

async function apiPost(action, payload = {}) {
  if (!apiReady()) {
    showToast('Apps Script URL not set — see Settings.');
    return { error: 'notConfigured' };
  }
  // text/plain avoids CORS preflight; Apps Script parses e.postData.contents
  const res = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ action, ...payload }),
  });
  if (res.status === 202) {
    const d = await res.json().catch(() => ({}));
    if (d.queued) showToast('Saved offline — will sync when connected.');
    return { queued: true };
  }
  if (!res.ok) throw new Error(`POST ${action} → ${res.status}`);
  return res.json();
}

// ═══════════════════════════════════════════
// PIN MODULE
// ═══════════════════════════════════════════

const PIN_SESSION_KEY = 'pinUnlocked';

function initPin() {
  if (sessionStorage.getItem(PIN_SESSION_KEY) === 'true') {
    showApp();
    return;
  }

  const pinScreen = document.getElementById('pin-screen');
  const pinInput  = document.getElementById('pin-input');
  const pinError  = document.getElementById('pin-error');
  const pinWrap   = document.getElementById('pin-input-wrap');

  pinScreen.hidden = false;
  // Slight delay so iOS keyboard doesn't obscure the input immediately
  setTimeout(() => pinInput.focus(), 100);

  pinInput.addEventListener('input', () => {
    pinError.textContent = '';
    if (pinInput.value.length !== 4) return;

    if (pinInput.value === String(APP_PIN)) {
      sessionStorage.setItem(PIN_SESSION_KEY, 'true');
      pinScreen.hidden = true;
      showApp();
    } else {
      pinWrap.classList.add('shake');
      pinError.textContent = 'Incorrect PIN — try again';
      pinInput.value = '';
      setTimeout(() => pinWrap.classList.remove('shake'), 400);
    }
  });
}

function showApp() {
  document.getElementById('pin-screen').hidden = true;
  document.getElementById('app').hidden = false;
  initApp();
}

// ═══════════════════════════════════════════
// TAB NAVIGATION
// ═══════════════════════════════════════════

const TAB_KEY = 'activeTab';

function initTabs() {
  const saved = sessionStorage.getItem(TAB_KEY) || 'today';
  switchTab(saved, { load: false });

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      switchTab(tab, { load: true });
      sessionStorage.setItem(TAB_KEY, tab);
    });
  });
}

function switchTab(tabId, { load = true } = {}) {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    const on = btn.dataset.tab === tabId;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', String(on));
  });
  document.querySelectorAll('.tab-panel').forEach(panel => {
    const on = panel.id === `tab-${tabId}`;
    panel.classList.toggle('active', on);
    panel.hidden = !on;
  });

  if (!load) return;
  if (tabId === 'today')    refreshTodayTab();
  if (tabId === 'add')      refreshAddTab();
  if (tabId === 'history')  refreshHistoryTab();
  if (tabId === 'settings') refreshSettingsTab();
}

// ═══════════════════════════════════════════
// DATA LOADING
// ═══════════════════════════════════════════

async function loadTasks() {
  const res = await apiGet('getTasks');
  state.tasks = res.data || [];
}

async function loadTemplates() {
  const res = await apiGet('getTemplates');
  state.templates = res.data || [];
}

async function loadHistory() {
  const res = await apiGet('getHistory');
  state.history = res.data || [];
}

async function loadAllData() {
  showLoading();
  try {
    await Promise.all([loadTasks(), loadTemplates()]);
  } catch (err) {
    console.error('loadAllData:', err);
    showToast('Could not load tasks. Check your connection.');
  } finally {
    hideLoading();
  }
}

// ═══════════════════════════════════════════
// TODAY TAB
// ═══════════════════════════════════════════

function isEveningMode() {
  return new Date().getHours() >= EVENING_MODE_HOUR;
}

async function refreshTodayTab() {
  showLoading();
  try { await loadTasks(); } catch { showToast('Could not refresh tasks.'); }
  finally { hideLoading(); }
  renderTodayTab();
}

function renderTodayTab() {
  state.showMeals = localStorage.getItem('showMeals') !== 'false';

  const activeTasks = state.tasks.filter(t =>
    t.status === 'active' && (state.showMeals || !isMealsCat(t.category))
  );

  const useEvening = isEveningMode() || !state.showMorningView;
  if (useEvening) {
    renderEveningView(activeTasks);
  } else {
    renderMorningView(activeTasks);
  }
}

// ── Morning View ──

function renderMorningView(activeTasks) {
  document.getElementById('morning-view').hidden = false;
  document.getElementById('evening-view').hidden  = true;

  document.getElementById('today-date-label').textContent =
    new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  const today   = todayISO();
  const carried = activeTasks.filter(t => t.dayCounter > 0 || t.dueDate < today);
  const fresh   = activeTasks.filter(t => t.dayCounter === 0 && t.dueDate >= today);

  // Carried-forward section
  const secCarried = document.getElementById('section-carried');
  if (carried.length > 0) {
    secCarried.hidden = false;
    document.getElementById('carried-count').textContent = String(carried.length);
    const list = document.getElementById('list-carried');
    list.innerHTML = '';
    carried
      .slice().sort((a, b) => (b.dayCounter || 0) - (a.dayCounter || 0))
      .forEach(t => list.appendChild(buildTaskCard(t)));
  } else {
    secCarried.hidden = true;
  }

  // Today's fresh tasks
  const listToday = document.getElementById('list-today');
  listToday.innerHTML = '';
  fresh.forEach(t => listToday.appendChild(buildTaskCard(t)));

  // Empty state
  document.getElementById('today-empty').hidden = carried.length + fresh.length > 0;
}

// ── Evening View ──

function renderEveningView(activeTasks) {
  document.getElementById('morning-view').hidden = true;
  document.getElementById('evening-view').hidden  = false;

  const completedToday = state.tasks.filter(t =>
    t.status === 'completed' && t.completedDate === todayISO()
  );

  document.getElementById('evening-done').textContent  = completedToday.length;
  document.getElementById('evening-total').textContent = completedToday.length + activeTasks.length;

  // Completed list
  const compSection = document.getElementById('evening-completed-section');
  const compList    = document.getElementById('list-evening-completed');
  compSection.hidden = completedToday.length === 0;
  compList.innerHTML = '';
  completedToday.forEach(t => compList.appendChild(buildTaskCard(t, { readonly: true })));

  // Remaining list
  const remSection = document.getElementById('evening-remaining-section');
  const remList    = document.getElementById('list-evening-remaining');
  remSection.hidden = activeTasks.length === 0;
  remList.innerHTML = '';
  activeTasks.forEach(t => remList.appendChild(buildEveningRow(t)));
}

// ── Task Card ──

function buildTaskCard(task, opts = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'task-card-wrap';

  if (!opts.readonly) {
    const revealRight = document.createElement('div');
    revealRight.className = 'swipe-action-right';
    revealRight.innerHTML = `
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="20 6 9 17 4 12"/>
      </svg>&nbsp;Complete`;

    const revealLeft = document.createElement('div');
    revealLeft.className = 'swipe-action-left';
    revealLeft.innerHTML = `
      <button class="swipe-btn swipe-btn-defer"   data-action="defer">Defer</button>
      <button class="swipe-btn swipe-btn-dismiss" data-action="dismiss">Dismiss</button>`;

    revealLeft.querySelector('[data-action="defer"]').addEventListener('click', () => openDeferModal(task.taskId));
    revealLeft.querySelector('[data-action="dismiss"]').addEventListener('click', () => openDismissModal(task.taskId, task.title));

    wrap.appendChild(revealRight);
    wrap.appendChild(revealLeft);
  }

  const card = document.createElement('div');
  card.className = 'task-card' + (task.status === 'completed' ? ' completed' : '');
  card.dataset.id       = task.taskId;
  card.dataset.category = task.category || 'personal';

  // Checkbox
  const chk = document.createElement('button');
  chk.className = 'task-checkbox' + (task.status === 'completed' ? ' checked' : '');
  chk.setAttribute('aria-label', task.status === 'completed' ? 'Completed' : 'Mark complete');
  chk.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="20 6 9 17 4 12"/></svg>`;

  // Body
  const body = document.createElement('div');
  body.className = 'task-body';
  const titleEl = document.createElement('div');
  titleEl.className = 'task-title';
  titleEl.textContent = task.title;
  body.appendChild(titleEl);
  if (task.notes && !task.isRecurring) {
    const noteEl = document.createElement('div');
    noteEl.className = 'task-note';
    noteEl.textContent = task.notes;
    body.appendChild(noteEl);
  }

  card.appendChild(chk);
  card.appendChild(body);

  // Day-counter badge
  if (task.dayCounter > 0) {
    const badge = document.createElement('span');
    const d = Number(task.dayCounter);
    badge.className = 'badge ' + (d >= 3 ? 'badge-red' : d === 2 ? 'badge-amber' : 'badge-neutral');
    badge.textContent = d === 1 ? '1 day' : `${d} days`;
    card.appendChild(badge);
  }

  if (!opts.readonly) {
    chk.addEventListener('click', (e) => {
      e.stopPropagation();
      if (task.status !== 'completed') handleComplete(task, wrap);
    });
    attachSwipe(wrap, card, task);
  }

  wrap.appendChild(card);
  return wrap;
}

// ── Evening remaining row ──

function buildEveningRow(task) {
  const row = document.createElement('div');
  row.className = 'evening-task-row';
  row.dataset.category = task.category || 'personal';

  const title = document.createElement('div');
  title.className = 'evening-task-title';
  title.textContent = task.title;

  const actions = document.createElement('div');
  actions.className = 'evening-task-actions';

  const keepBtn = document.createElement('button');
  keepBtn.className = 'btn-carry-forward';
  keepBtn.textContent = 'Keep';
  keepBtn.title = 'Will carry forward automatically at midnight';

  const dismissBtn = document.createElement('button');
  dismissBtn.className = 'btn-evening-dismiss';
  dismissBtn.textContent = 'Dismiss';
  dismissBtn.addEventListener('click', () => openDismissModal(task.taskId, task.title));

  actions.appendChild(keepBtn);
  actions.appendChild(dismissBtn);
  row.appendChild(title);
  row.appendChild(actions);
  return row;
}

// ── Swipe Gesture Handler ──

function attachSwipe(wrap, card, task) {
  let startX = 0, startY = 0, dx = 0;
  let locked = null; // 'h' | 'v' | null
  const THRESHOLD = 80;
  const SNAP = 130;

  card.addEventListener('touchstart', (e) => {
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    dx = 0; locked = null;
    card.style.transition = 'none';
    wrap.classList.remove('actions-visible');
  }, { passive: true });

  card.addEventListener('touchmove', (e) => {
    const curDx = e.touches[0].clientX - startX;
    const curDy = e.touches[0].clientY - startY;

    if (!locked) {
      if (Math.abs(curDx) < 5 && Math.abs(curDy) < 5) return;
      locked = Math.abs(curDx) > Math.abs(curDy) ? 'h' : 'v';
    }
    if (locked !== 'h') return;

    e.preventDefault();
    dx = curDx;
    card.style.transform = `translateX(${dx}px)`;
    wrap.classList.toggle('swiping-right', dx > 20);
    wrap.classList.toggle('swiping-left',  dx < -20);
  }, { passive: false });

  card.addEventListener('touchend', () => {
    if (locked !== 'h') return;
    card.style.transition = '';

    if (dx > THRESHOLD) {
      // Complete — animate off right
      card.style.transform = `translateX(110%)`;
      card.style.opacity   = '0';
      setTimeout(() => handleComplete(task, wrap), 280);
    } else if (dx < -THRESHOLD) {
      // Snap to reveal action buttons
      card.style.transform = `translateX(-${SNAP}px)`;
      wrap.classList.add('actions-visible');
      wrap.classList.remove('swiping-left');
      // Tap on card body resets
      card.addEventListener('touchstart', resetCard, { once: true, passive: true });
    } else {
      resetCard();
    }
  });

  function resetCard() {
    card.style.transform = '';
    wrap.classList.remove('swiping-right', 'swiping-left', 'actions-visible');
  }
}

// ── Complete Task ──

async function handleComplete(task, wrap) {
  try {
    await apiPost('completeTask', { taskId: task.taskId });
    const t = state.tasks.find(x => x.taskId === task.taskId);
    if (t) { t.status = 'completed'; t.completedDate = todayISO(); }
    showToast('Completed!');
    collapseCard(wrap);
    checkEmpty();
  } catch (err) {
    console.error(err);
    showToast('Could not complete task — try again.');
    // Spring back
    const card = wrap.querySelector('.task-card');
    if (card) { card.style.transition = ''; card.style.transform = ''; card.style.opacity = ''; }
  }
}

function collapseCard(wrap) {
  const h = wrap.offsetHeight;
  wrap.style.maxHeight  = h + 'px';
  wrap.style.overflow   = 'hidden';
  wrap.style.transition = 'max-height 0.28s ease, opacity 0.28s ease, margin-bottom 0.28s ease';
  requestAnimationFrame(() => {
    wrap.style.maxHeight    = '0';
    wrap.style.opacity      = '0';
    wrap.style.marginBottom = '0';
  });
  setTimeout(() => wrap.remove(), 300);
}

function checkEmpty() {
  const hasCards =
    document.querySelectorAll('#list-today .task-card-wrap, #list-carried .task-card-wrap').length > 0;
  document.getElementById('today-empty').hidden = hasCards;
}

// ── Dismiss Modal ──

function openDismissModal(taskId, title) {
  state.pendingDismissId = taskId;
  document.getElementById('modal-dismiss-body').textContent = `"${title}" will be permanently removed.`;
  document.getElementById('modal-dismiss').hidden = false;
}

function closeDismissModal() {
  state.pendingDismissId = null;
  document.getElementById('modal-dismiss').hidden = true;
}

async function confirmDismiss() {
  const taskId = state.pendingDismissId;
  closeDismissModal();
  if (!taskId) return;
  try {
    await apiPost('dismissTask', { taskId });
    state.tasks = state.tasks.filter(t => t.taskId !== taskId);
    const wrap = document.querySelector(`.task-card[data-id="${taskId}"]`)?.closest('.task-card-wrap');
    if (wrap) collapseCard(wrap);
    showToast('Task dismissed.');
    checkEmpty();
  } catch (err) {
    console.error(err);
    showToast('Could not dismiss — try again.');
  }
}

// ── Defer Modal ──

function openDeferModal(taskId) {
  state.pendingDeferId = taskId;
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  document.getElementById('input-defer-date').value =
    tomorrow.toISOString().slice(0, 10);
  document.getElementById('modal-defer').hidden = false;
}

function closeDeferModal() {
  state.pendingDeferId = null;
  document.getElementById('modal-defer').hidden = true;
}

async function confirmDefer() {
  const taskId  = state.pendingDeferId;
  const newDate = document.getElementById('input-defer-date').value;
  closeDeferModal();
  if (!taskId || !newDate) return;
  if (newDate <= todayISO()) { showToast('Please choose a future date.'); return; }
  try {
    await apiPost('deferTask', { taskId, newDate });
    state.tasks = state.tasks.filter(t => t.taskId !== taskId);
    const wrap = document.querySelector(`.task-card[data-id="${taskId}"]`)?.closest('.task-card-wrap');
    if (wrap) collapseCard(wrap);
    showToast(`Deferred to ${formatDateLabel(newDate)}.`);
    checkEmpty();
  } catch (err) {
    console.error(err);
    showToast('Could not defer — try again.');
  }
}

// ── Evening Controls ──

function initEveningControls() {
  document.getElementById('btn-reset-tomorrow').addEventListener('click', async () => {
    showLoading();
    try {
      await apiPost('resetDay', {});
      showToast("Tomorrow's list is ready!");
      await loadAllData();
      state.showMorningView = true;
      renderTodayTab();
    } catch { showToast('Reset failed — try again.'); }
    finally { hideLoading(); }
  });

  document.getElementById('btn-back-morning').addEventListener('click', () => {
    state.showMorningView = true;
    renderTodayTab();
  });
}

function scheduleEveningSwitch() {
  if (isEveningMode()) return;
  const switchAt = new Date();
  switchAt.setHours(EVENING_MODE_HOUR, 0, 5, 0);
  setTimeout(() => {
    if (sessionStorage.getItem(TAB_KEY) === 'today') renderTodayTab();
  }, switchAt - Date.now());
}

// ═══════════════════════════════════════════
// ADD TAB
// ═══════════════════════════════════════════

function buildCategoryGrid(containerId, stateKey) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  if (!state[stateKey]) state[stateKey] = CATEGORIES[0].id;

  CATEGORIES.forEach(cat => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cat-btn' + (state[stateKey] === cat.id ? ' selected' : '');
    btn.dataset.catId = cat.id;
    btn.style.setProperty('--selected-color', cat.color);
    btn.innerHTML = `<span class="cat-swatch" style="background:${cat.color}"></span><span>${escapeHtml(cat.name)}</span>`;
    btn.addEventListener('click', () => {
      state[stateKey] = cat.id;
      container.querySelectorAll('.cat-btn').forEach(b =>
        b.classList.toggle('selected', b.dataset.catId === cat.id));
    });
    container.appendChild(btn);
  });
}

function refreshAddTab() {
  buildCategoryGrid('category-selector',     'addTaskCategory');
  buildCategoryGrid('tpl-category-selector', 'addTplCategory');
  renderTemplates('list-templates');
}

function renderTemplates(containerId) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  if (!state.templates.length) {
    container.innerHTML = '<p style="padding:12px 0;color:var(--color-text-muted);font-size:.9rem;">No templates yet.</p>';
    return;
  }
  state.templates.forEach(tpl => container.appendChild(buildTemplateCard(tpl)));
}

function buildTemplateCard(tpl) {
  const displayTitle = tpl.titlePrefix.replace(/\[.*?\]/, tpl.variableValue ?? '');

  const card = document.createElement('div');
  card.className = 'template-card';
  card.dataset.category = tpl.category || 'personal';
  card.innerHTML = `
    <div class="template-header">
      <div class="template-info">
        <div class="template-title">${escapeHtml(displayTitle)}</div>
        <div class="template-meta">${escapeHtml(tpl.schedule || 'daily')} · ${escapeHtml(getCategoryName(tpl.category))}</div>
      </div>
      <button class="template-edit-btn" type="button" aria-expanded="false">Edit</button>
    </div>
    <div class="template-edit-form" hidden>
      <input type="text" value="${escapeHtml(tpl.variableValue ?? '')}" placeholder="Variable value" aria-label="Template variable value" maxlength="150">
      <button class="btn-save-tpl" type="button">Save</button>
    </div>`;

  const editBtn   = card.querySelector('.template-edit-btn');
  const editForm  = card.querySelector('.template-edit-form');
  const editInput = editForm.querySelector('input');
  const saveBtn   = card.querySelector('.btn-save-tpl');

  editBtn.addEventListener('click', () => {
    const open = editForm.hidden;
    editForm.hidden = !open;
    editBtn.setAttribute('aria-expanded', String(open));
    if (open) editInput.focus();
  });

  saveBtn.addEventListener('click', async () => {
    const newVal = editInput.value.trim();
    try {
      await apiPost('updateTemplate', { templateId: tpl.templateId, variableValue: newVal });
      tpl.variableValue = newVal;
      card.querySelector('.template-title').textContent = tpl.titlePrefix.replace(/\[.*?\]/, newVal);
      editForm.hidden = true;
      editBtn.setAttribute('aria-expanded', 'false');
      showToast('Template updated.');
    } catch { showToast('Could not save template.'); }
  });

  return card;
}

function initAddTab() {
  // New task form
  document.getElementById('form-add-task').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title    = document.getElementById('input-task-title').value.trim();
    const notes    = document.getElementById('input-task-note').value.trim();
    const category = state.addTaskCategory || CATEGORIES[0].id;
    if (!title) { showToast('Please enter a task title.'); return; }

    showLoading();
    try {
      const res = await apiPost('addTask', { title, category, notes, dueDate: todayISO() });
      state.tasks.push({
        taskId:      res.taskId || localId(),
        title, category, notes,
        status:      'active',
        dueDate:     todayISO(),
        dayCounter:  0,
        isRecurring: false,
        createdDate: todayISO(),
      });
      document.getElementById('input-task-title').value = '';
      document.getElementById('input-task-note').value  = '';
      showToast('Task added!');
      switchTab('today', { load: false });
      sessionStorage.setItem(TAB_KEY, 'today');
      renderTodayTab();
    } catch (err) {
      console.error(err);
      showToast('Could not add task — try again.');
    } finally { hideLoading(); }
  });

  // Schedule selector
  document.querySelectorAll('.schedule-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.schedule-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('day-picker').hidden = btn.dataset.schedule !== 'specific';
    });
  });

  // Day-of-week buttons
  document.querySelectorAll('.day-btn').forEach(btn =>
    btn.addEventListener('click', () => btn.classList.toggle('selected'))
  );

  // New template form
  document.getElementById('form-add-template').addEventListener('submit', async (e) => {
    e.preventDefault();
    const titlePrefix = document.getElementById('input-tpl-title').value.trim();
    const category    = state.addTplCategory || CATEGORIES[0].id;
    const schedule    = document.querySelector('.schedule-btn.active')?.dataset.schedule || 'daily';
    const daysOfWeek  = [...document.querySelectorAll('.day-btn.selected')].map(b => b.dataset.day).join(',');
    if (!titlePrefix) { showToast('Please enter a template title.'); return; }

    const match = titlePrefix.match(/\[([^\]]*)\]/);
    const variableValue = match ? match[1] : '';

    showLoading();
    try {
      await apiPost('addTemplate', { titlePrefix, variableValue, category, schedule, daysOfWeek });
      document.getElementById('input-tpl-title').value = '';
      document.querySelectorAll('.day-btn').forEach(b => b.classList.remove('selected'));
      showToast('Template saved!');
      await loadTemplates();
      renderTemplates('list-templates');
    } catch { showToast('Could not save template.'); }
    finally { hideLoading(); }
  });
}

// ═══════════════════════════════════════════
// HISTORY TAB
// ═══════════════════════════════════════════

async function refreshHistoryTab() {
  showLoading();
  try { await loadHistory(); } catch { showToast('Could not load history.'); }
  finally { hideLoading(); }
  renderHistoryTab();
}

function renderHistoryTab() {
  buildFilterPills();

  const filtered = state.historyFilter === 'all'
    ? state.history
    : state.history.filter(h => h.category === state.historyFilter);

  document.getElementById('history-summary').textContent =
    `${state.history.length} task${state.history.length !== 1 ? 's' : ''} completed this week`;

  const container = document.getElementById('list-history');
  const empty     = document.getElementById('history-empty');
  container.innerHTML = '';

  if (!filtered.length) { empty.hidden = false; return; }
  empty.hidden = true;

  // Group by date descending
  const groups = {};
  filtered.forEach(h => {
    const d = h.completedDate;
    (groups[d] ??= []).push(h);
  });

  Object.keys(groups).sort((a, b) => b.localeCompare(a)).forEach(date => {
    const group = document.createElement('div');
    group.className = 'history-date-group';

    const label = document.createElement('div');
    label.className = 'history-date-label';
    label.textContent = formatDateLabel(date);
    group.appendChild(label);

    groups[date].forEach(h => {
      const entry = document.createElement('div');
      entry.className = 'history-entry';
      entry.dataset.category = h.category || 'personal';
      const carried = h.daysCarried > 0 ? ` · carried ${h.daysCarried}d` : '';
      entry.innerHTML = `
        <svg class="history-check" width="18" height="18" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="20 6 9 17 4 12"/>
        </svg>
        <div class="history-title">${escapeHtml(h.title)}</div>
        <div class="history-meta">${escapeHtml(getCategoryName(h.category))}${carried}</div>`;
      group.appendChild(entry);
    });
    container.appendChild(group);
  });
}

function buildFilterPills() {
  const container = document.getElementById('filter-pills');
  container.innerHTML = '';

  const makePill = (id, label) => {
    const p = document.createElement('button');
    p.className = 'pill' + (state.historyFilter === id ? ' active' : '');
    p.dataset.filter = id;
    p.textContent = label;
    p.addEventListener('click', () => { state.historyFilter = id; renderHistoryTab(); });
    return p;
  };

  container.appendChild(makePill('all', 'All'));
  CATEGORIES.forEach(c => container.appendChild(makePill(c.id, c.name)));
}

// ═══════════════════════════════════════════
// SETTINGS TAB
// ═══════════════════════════════════════════

function refreshSettingsTab() {
  renderTemplates('settings-templates');
  document.getElementById('toggle-meals').checked = localStorage.getItem('showMeals') !== 'false';
  document.getElementById('display-script-url').textContent = APPS_SCRIPT_URL || 'Not configured — see README';
  document.getElementById('app-version-label').textContent = `v${APP_VERSION}`;
}

function initSettingsTab() {
  document.getElementById('toggle-meals').addEventListener('change', (e) => {
    localStorage.setItem('showMeals', String(e.target.checked));
    state.showMeals = e.target.checked;
    if (sessionStorage.getItem(TAB_KEY) === 'today') renderTodayTab();
  });

  document.getElementById('btn-clear-completed').addEventListener('click', async () => {
    if (!confirm('Remove completed tasks from view? This does not delete history.')) return;
    showLoading();
    try {
      await apiPost('clearCompleted', {});
      state.tasks = state.tasks.filter(t => t.status !== 'completed');
      showToast('Cleared.');
      if (sessionStorage.getItem(TAB_KEY) === 'today') renderTodayTab();
    } catch { showToast('Could not clear.'); }
    finally { hideLoading(); }
  });
}

// ═══════════════════════════════════════════
// MODALS
// ═══════════════════════════════════════════

function initModals() {
  document.getElementById('btn-dismiss-cancel').addEventListener('click', closeDismissModal);
  document.getElementById('btn-dismiss-confirm').addEventListener('click', confirmDismiss);
  document.getElementById('btn-defer-cancel').addEventListener('click', closeDeferModal);
  document.getElementById('btn-defer-confirm').addEventListener('click', confirmDefer);

  document.getElementById('modal-dismiss').addEventListener('click', e => {
    if (e.target === e.currentTarget) closeDismissModal();
  });
  document.getElementById('modal-defer').addEventListener('click', e => {
    if (e.target === e.currentTarget) closeDeferModal();
  });
}

// ═══════════════════════════════════════════
// SERVICE WORKER BRIDGE
// ═══════════════════════════════════════════

function initSwBridge() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.ready.then(reg => {
    if (APPS_SCRIPT_URL) {
      reg.active?.postMessage({ type: 'setAppsScriptUrl', url: APPS_SCRIPT_URL });
    }
    reg.active?.postMessage('replayOfflineQueue');
  });

  navigator.serviceWorker.addEventListener('message', ({ data }) => {
    if (data?.type === 'syncComplete' && data.success > 0) {
      showToast(`Synced ${data.success} offline action${data.success !== 1 ? 's' : ''}.`);
      refreshTodayTab();
    }
  });
}

// ═══════════════════════════════════════════
// APP INIT
// ═══════════════════════════════════════════

async function initApp() {
  initModals();
  initTabs();
  initAddTab();
  initSettingsTab();
  initEveningControls();
  scheduleEveningSwitch();
  initSwBridge();

  document.getElementById('btn-refresh-today').addEventListener('click', refreshTodayTab);

  // Warn if not configured
  if (!apiReady()) {
    showToast('Set your Apps Script URL in config.js to sync tasks.', 4000);
  }

  state.showMorningView = !isEveningMode();

  await loadAllData();
  renderTodayTab();
  refreshSettingsTab();

  // Background history load
  loadHistory().then(() => {
    if (sessionStorage.getItem(TAB_KEY) === 'history') renderHistoryTab();
  });
}

// ── Entry point ──
document.addEventListener('DOMContentLoaded', initPin);
