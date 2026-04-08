/* ============================================================
   MOMENTUM — Task Manager  |  script.js  v3
   Features: Mood Mode · Pomodoro · Random Picker ·
             Calendar Panel · Multi-sound · Sound Toggle ·
             Focus Mode · Stagger Anims · Stats · Progress
   ============================================================ */

'use strict';

/* ── State ──────────────────────────────────────────────────── */
let tasks          = [];
let currentFilter  = 'all';
let dragSrcIdx     = null;
let focusModeOn    = false;
let soundEnabled   = true;
let currentMood    = 'productive';  // 'lazy' | 'productive' | 'grind'
let calendarOpen   = false;

// Pomodoro state
let pomoSeconds    = 25 * 60;
let pomoRunning    = false;
let pomoInterval   = null;
let pomoTotalSecs  = 25 * 60;

/* ── DOM Refs ───────────────────────────────────────────────── */
const taskInput      = document.getElementById('taskInput');
const dueDateInput   = document.getElementById('dueDateInput');
const addBtn         = document.getElementById('addBtn');
const taskList       = document.getElementById('taskList');
const emptyState     = document.getElementById('emptyState');
const taskCounter    = document.getElementById('taskCounter');
const clearCompleted = document.getElementById('clearCompleted');
const themeToggle    = document.getElementById('themeToggle');
const heroDate       = document.getElementById('heroDate');
const filterBtns     = document.querySelectorAll('.filter-btn');
const focusToggle    = document.getElementById('focusToggle');
const appWrapper     = document.getElementById('appWrapper');
const focusList      = document.getElementById('focusList');
const focusEmpty     = document.getElementById('focusEmpty');
const progressFill   = document.getElementById('progressFill');
const progressLabel  = document.getElementById('progressLabel');
const statActive     = document.getElementById('statActive');
const statDone       = document.getElementById('statDone');
const soundToggle    = document.getElementById('soundToggle');
const calToggle      = document.getElementById('calToggle');
const calendarPanel  = document.getElementById('calendarPanel');
const calBody        = document.getElementById('calBody');
const calClose       = document.getElementById('calClose');
const randomPicker   = document.getElementById('randomPicker');
const moodBtns       = document.querySelectorAll('.mood-btn');
const moodBanner     = document.getElementById('moodBanner');
// Pomodoro
const pomoDisplay    = document.getElementById('pomoDisplay');
const pomoStart      = document.getElementById('pomoStart');
const pomoPause      = document.getElementById('pomoPause');
const pomoReset      = document.getElementById('pomoReset');
const pomoDuration   = document.getElementById('pomoDuration');

/* ── Audio Engine ───────────────────────────────────────────── */
let audioCtx = null;

function initAudio() {
  if (!audioCtx) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch (_) { audioCtx = null; }
  }
}
// Boot AudioContext on first user gesture
document.addEventListener('pointerdown', initAudio, { once: true });

/**
 * playSound(type)
 * type: 'tick' | 'pop' | 'whoosh' | 'chime'
 */
function playSound(type) {
  if (!soundEnabled || !audioCtx) return;
  try {
    const t = audioCtx.currentTime;
    switch (type) {

      case 'tick': {
        // Soft sine ding — task complete
        const osc = audioCtx.createOscillator();
        const g   = audioCtx.createGain();
        osc.connect(g); g.connect(audioCtx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, t);
        osc.frequency.exponentialRampToValueAtTime(440, t + 0.12);
        g.gain.setValueAtTime(0.12, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
        osc.start(t); osc.stop(t + 0.2);
        break;
      }

      case 'pop': {
        // Short high sine blip — task added
        const osc = audioCtx.createOscillator();
        const g   = audioCtx.createGain();
        osc.connect(g); g.connect(audioCtx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(660, t);
        osc.frequency.exponentialRampToValueAtTime(880, t + 0.06);
        g.gain.setValueAtTime(0.09, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.10);
        osc.start(t); osc.stop(t + 0.10);
        break;
      }

      case 'whoosh': {
        // Filtered noise sweep — task deleted
        const buf    = audioCtx.createBuffer(1, audioCtx.sampleRate * 0.18, audioCtx.sampleRate);
        const data   = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1);
        const src    = audioCtx.createBufferSource();
        src.buffer   = buf;
        const filter = audioCtx.createBiquadFilter();
        filter.type  = 'bandpass'; filter.frequency.value = 600; filter.Q.value = 0.6;
        const g      = audioCtx.createGain();
        src.connect(filter); filter.connect(g); g.connect(audioCtx.destination);
        g.gain.setValueAtTime(0.08, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        src.start(t); src.stop(t + 0.18);
        break;
      }

      case 'chime': {
        // Two-note ascending chime — focus mode toggle
        [523, 784].forEach((freq, i) => {
          const osc = audioCtx.createOscillator();
          const g   = audioCtx.createGain();
          osc.connect(g); g.connect(audioCtx.destination);
          osc.type = 'triangle';
          osc.frequency.value = freq;
          const start = t + i * 0.12;
          g.gain.setValueAtTime(0.10, start);
          g.gain.exponentialRampToValueAtTime(0.0001, start + 0.25);
          osc.start(start); osc.stop(start + 0.25);
        });
        break;
      }

      case 'done': {
        // Pomodoro finish — ascending three-note fanfare
        [523, 659, 784].forEach((freq, i) => {
          const osc = audioCtx.createOscillator();
          const g   = audioCtx.createGain();
          osc.connect(g); g.connect(audioCtx.destination);
          osc.type = 'sine';
          osc.frequency.value = freq;
          const start = t + i * 0.15;
          g.gain.setValueAtTime(0.11, start);
          g.gain.exponentialRampToValueAtTime(0.0001, start + 0.30);
          osc.start(start); osc.stop(start + 0.30);
        });
        break;
      }
    }
  } catch (_) {}
}

/* ── Init ───────────────────────────────────────────────────── */
function init() {
  loadFromStorage();
  renderDate();
  renderTasks();
  renderFocusPanel();
  updateStats();
  loadTheme();
  loadFocusMode();
  loadSoundPref();
  loadMoodPref();
  updatePomoDisplay();
}

/* ── Date ───────────────────────────────────────────────────── */
function renderDate() {
  heroDate.textContent = new Date()
    .toLocaleDateString('en-US', { weekday:'long', month:'long', day:'numeric' })
    .toUpperCase();
}

/* ── Storage ────────────────────────────────────────────────── */
function loadFromStorage() {
  try { tasks = JSON.parse(localStorage.getItem('opus-tasks')) || []; }
  catch { tasks = []; }
}
function saveToStorage() { localStorage.setItem('opus-tasks', JSON.stringify(tasks)); }

/* ── Task CRUD ──────────────────────────────────────────────── */
function addTask() {
  const text = taskInput.value.trim();
  if (!text) {
    taskInput.classList.add('shake');
    setTimeout(() => taskInput.classList.remove('shake'), 400);
    return;
  }
  const task = {
    id: Date.now(), text, completed: false,
    dueDate: dueDateInput.value || null,
    createdAt: new Date().toISOString(),
  };
  tasks.unshift(task);
  saveToStorage();
  renderTasks();
  renderFocusPanel();
  updateStats();
  if (calendarOpen) renderCalendar();
  taskInput.value = '';
  dueDateInput.value = '';
  taskInput.focus();
  playSound('pop');
  showToast('Task added', 'accent');
}

function deleteTask(id) {
  const item = taskList.querySelector(`[data-id="${id}"]`);
  if (item) {
    item.classList.add('removing');
    item.addEventListener('animationend', () => {
      tasks = tasks.filter(t => t.id !== id);
      saveToStorage();
      renderTasks();
      renderFocusPanel();
      updateStats();
      if (calendarOpen) renderCalendar();
    }, { once: true });
  }
  playSound('whoosh');
  showToast('Task removed', 'red');
}

function toggleComplete(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  task.completed = !task.completed;
  saveToStorage();
  renderTasks();
  renderFocusPanel();
  updateStats();
  if (calendarOpen) renderCalendar();
  if (task.completed) { playSound('tick'); showToast('Task completed ✦', 'green'); }
}

function saveEditedTask(id, newText) {
  const trimmed = newText.trim();
  if (!trimmed) return;
  const task = tasks.find(t => t.id === id);
  if (task) { task.text = trimmed; saveToStorage(); }
}

function clearDone() {
  const count = tasks.filter(t => t.completed).length;
  if (!count) return;
  const completedItems = taskList.querySelectorAll('.task-item.completed');
  let done = 0;
  completedItems.forEach(item => {
    item.classList.add('removing');
    item.addEventListener('animationend', () => {
      done++;
      if (done === completedItems.length) {
        tasks = tasks.filter(t => !t.completed);
        saveToStorage();
        renderTasks();
        renderFocusPanel();
        updateStats();
        if (calendarOpen) renderCalendar();
      }
    }, { once: true });
  });
  playSound('whoosh');
  showToast(`Cleared ${count} task${count > 1 ? 's' : ''}`, 'red');
}

/* ── Render Tasks (with stagger + mood logic) ───────────────── */
function renderTasks() {
  let list = getFiltered();

  // Lazy mode: show only the shortest active task
  if (currentMood === 'lazy') {
    const active = list.filter(t => !t.completed);
    if (active.length > 0) {
      const shortest = active.reduce((a, b) => a.text.length <= b.text.length ? a : b);
      list = [shortest];
    } else {
      list = [];
    }
  }

  taskList.innerHTML = '';
  const isEmpty = list.length === 0;
  emptyState.classList.toggle('visible', isEmpty);

  list.forEach((task, idx) => {
    const li = createTaskElement(task, idx);
    taskList.appendChild(li);
  });
}

function getFiltered() {
  switch (currentFilter) {
    case 'active':    return tasks.filter(t => !t.completed);
    case 'completed': return tasks.filter(t => t.completed);
    default:          return [...tasks];
  }
}

/* ── Create Task Element ────────────────────────────────────── */
function createTaskElement(task, idx = 0) {
  const li = document.createElement('li');
  li.className = `task-item${task.completed ? ' completed' : ''}`;
  li.dataset.id  = task.id;
  li.draggable   = true;
  li.style.animationDelay = `${Math.min(idx * 55, 400)}ms`;

  /* Checkbox */
  const checkLabel = document.createElement('label');
  checkLabel.className = 'task-checkbox';
  checkLabel.setAttribute('aria-label', task.completed ? 'Mark incomplete' : 'Mark complete');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox'; checkbox.checked = task.completed;
  checkbox.addEventListener('change', () => toggleComplete(task.id));
  const checkBox = document.createElement('span');
  checkBox.className = 'task-checkbox-box';
  checkBox.innerHTML = `<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="1.5 6 4.5 9 10.5 3"/></svg>`;
  checkLabel.appendChild(checkbox);
  checkLabel.appendChild(checkBox);

  /* Body */
  const body     = document.createElement('div');
  body.className = 'task-body';
  const textSpan = document.createElement('span');
  textSpan.className   = 'task-text';
  textSpan.textContent = task.text;
  textSpan.title       = 'Double-click to edit';

  textSpan.addEventListener('dblclick', () => {
    if (task.completed) return;
    textSpan.contentEditable = 'true';
    textSpan.focus();
    const range = document.createRange();
    range.selectNodeContents(textSpan);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(range);
  });
  textSpan.addEventListener('blur', () => {
    textSpan.contentEditable = 'false';
    saveEditedTask(task.id, textSpan.textContent);
  });
  textSpan.addEventListener('keydown', e => {
    if (e.key === 'Enter')  { e.preventDefault(); textSpan.blur(); }
    if (e.key === 'Escape') { textSpan.textContent = task.text; textSpan.blur(); }
  });
  body.appendChild(textSpan);

  /* Due date badge */
  if (task.dueDate) {
    const dueSpan = document.createElement('span');
    dueSpan.className = 'task-due';
    const cls = getDueDateClass(task.dueDate);
    if (cls) dueSpan.classList.add(cls);
    dueSpan.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>${formatDueDate(task.dueDate)}`;
    body.appendChild(dueSpan);
  }

  /* Drag handle */
  const handle = document.createElement('div');
  handle.className = 'drag-handle';
  handle.setAttribute('aria-hidden', 'true');
  handle.innerHTML = '<span></span><span></span><span></span>';

  /* Action buttons */
  const actions  = document.createElement('div');
  actions.className = 'task-actions';
  const editBtn  = document.createElement('button');
  editBtn.className = 'action-btn edit'; editBtn.setAttribute('aria-label','Edit task');
  editBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`;
  editBtn.addEventListener('click', () => textSpan.dispatchEvent(new MouseEvent('dblclick')));

  const delBtn   = document.createElement('button');
  delBtn.className = 'action-btn delete'; delBtn.setAttribute('aria-label','Delete task');
  delBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6M9 6V4h6v2"/></svg>`;
  delBtn.addEventListener('click', () => deleteTask(task.id));

  actions.appendChild(editBtn); actions.appendChild(delBtn);
  li.appendChild(handle); li.appendChild(checkLabel); li.appendChild(body); li.appendChild(actions);
  attachDragEvents(li);
  return li;
}

/* ── Today's Focus ──────────────────────────────────────────── */
function renderFocusPanel() {
  focusList.innerHTML = '';
  const today      = getTodayStr();
  let focusTasks   = tasks.filter(t => t.dueDate === today);
  if (focusTasks.length === 0) focusTasks = tasks.filter(t => !t.completed).slice(0, 3);
  else focusTasks = focusTasks.slice(0, 5);

  focusEmpty.classList.toggle('visible', focusTasks.length === 0);
  focusTasks.forEach(task => {
    const li  = document.createElement('li');
    li.className = 'focus-item';
    const cls = task.dueDate ? getDueDateClass(task.dueDate) : '';
    if (task.completed) li.classList.add('focus-done');
    else if (cls === 'overdue') li.classList.add('focus-overdue');
    const dot = document.createElement('span'); dot.className = 'focus-dot';
    const txt = document.createElement('span'); txt.textContent = task.text;
    li.appendChild(dot); li.appendChild(txt);
    focusList.appendChild(li);
  });
}

/* ── Stats + Progress ───────────────────────────────────────── */
function updateStats() {
  const total     = tasks.length;
  const completed = tasks.filter(t => t.completed).length;
  const active    = total - completed;
  const pct       = total > 0 ? Math.round((completed / total) * 100) : 0;
  taskCounter.textContent    = `${active} task${active !== 1 ? 's' : ''} left`;
  statActive.textContent     = active;
  statDone.textContent       = completed;
  progressFill.style.width   = `${pct}%`;
  progressLabel.textContent  = `${pct}% complete`;
}

/* ── Random Picker ──────────────────────────────────────────── */
function pickRandomTask() {
  const active = tasks.filter(t => !t.completed);
  if (!active.length) { showToast('No active tasks!', 'red'); return; }

  // Remove previous pick highlight
  document.querySelectorAll('.task-item.picked').forEach(el => el.classList.remove('picked'));

  const picked = active[Math.floor(Math.random() * active.length)];
  const el     = taskList.querySelector(`[data-id="${picked.id}"]`);

  if (el) {
    el.classList.add('picked');
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // Auto-remove after 3s
    setTimeout(() => el.classList.remove('picked'), 3000);
  } else {
    // Task might be filtered — switch to active filter and retry
    setFilter('active');
    setTimeout(() => {
      const el2 = taskList.querySelector(`[data-id="${picked.id}"]`);
      if (el2) { el2.classList.add('picked'); el2.scrollIntoView({ behavior:'smooth', block:'center' }); setTimeout(() => el2.classList.remove('picked'), 3000); }
    }, 200);
  }
  playSound('chime');
  showToast(`Try: "${picked.text.slice(0, 36)}${picked.text.length > 36 ? '…' : ''}"`, 'accent');
}

randomPicker.addEventListener('click', pickRandomTask);

/* ── Calendar Panel ─────────────────────────────────────────── */
function toggleCalendar() {
  calendarOpen = !calendarOpen;
  calendarPanel.classList.toggle('open', calendarOpen);
  calendarPanel.setAttribute('aria-hidden', !calendarOpen);
  calToggle.classList.toggle('active', calendarOpen);
  if (calendarOpen) renderCalendar();
}

function renderCalendar() {
  calBody.innerHTML = '';

  // Group tasks by due date
  const groups = {};
  const noDue  = [];

  tasks.forEach(task => {
    if (!task.dueDate) { noDue.push(task); return; }
    if (!groups[task.dueDate]) groups[task.dueDate] = [];
    groups[task.dueDate].push(task);
  });

  const today   = getTodayStr();
  const sorted  = Object.keys(groups).sort();

  if (sorted.length === 0 && noDue.length === 0) {
    calBody.innerHTML = '<p style="font-size:13px;color:var(--text-muted);font-style:italic;">No tasks to show.</p>';
    return;
  }

  sorted.forEach(dateStr => {
    const group    = document.createElement('div');
    const label    = document.createElement('p');
    label.className = 'cal-group-label';
    const cls      = getDueDateClass(dateStr);
    if (cls === 'overdue') label.classList.add('overdue-label');
    if (cls === 'today')   label.classList.add('today-label');
    label.textContent = formatDueDate(dateStr);
    group.appendChild(label);

    groups[dateStr].forEach(task => {
      const item = document.createElement('div');
      item.className = `cal-task-item${task.completed ? ' completed' : ''}`;
      const dot  = document.createElement('span');
      dot.className = 'cal-task-dot';
      if (task.completed)        dot.classList.add('done');
      else if (cls === 'overdue') dot.classList.add('overdue');
      else if (cls === 'today')   dot.classList.add('today');
      const txt = document.createElement('span');
      txt.textContent = task.text;
      item.appendChild(dot); item.appendChild(txt);
      group.appendChild(item);
    });
    calBody.appendChild(group);
  });

  // No-due tasks
  if (noDue.length) {
    const group   = document.createElement('div');
    const label   = document.createElement('p');
    label.className = 'cal-group-label';
    label.textContent = 'No due date';
    group.appendChild(label);
    noDue.forEach(task => {
      const item = document.createElement('div');
      item.className = `cal-task-item${task.completed ? ' completed' : ''}`;
      const dot = document.createElement('span'); dot.className = 'cal-task-dot';
      if (task.completed) dot.classList.add('done');
      const txt = document.createElement('span'); txt.textContent = task.text;
      item.appendChild(dot); item.appendChild(txt);
      group.appendChild(item);
    });
    calBody.appendChild(group);
  }
}

calToggle.addEventListener('click', toggleCalendar);
calClose.addEventListener('click', () => { calendarOpen = false; calendarPanel.classList.remove('open'); calendarPanel.setAttribute('aria-hidden','true'); calToggle.classList.remove('active'); });

/* ── Pomodoro Timer ─────────────────────────────────────────── */
function updatePomoDisplay() {
  const m = String(Math.floor(pomoSeconds / 60)).padStart(2, '0');
  const s = String(pomoSeconds % 60).padStart(2, '0');
  pomoDisplay.textContent = `${m}:${s}`;
  pomoDisplay.classList.toggle('running', pomoRunning);
  pomoDisplay.classList.toggle('finishing', pomoRunning && pomoSeconds <= 60);
}

function startPomo() {
  if (pomoRunning) return;
  pomoRunning = true;
  pomoStart.style.display = 'none';
  pomoPause.style.display = 'flex';

  // Auto-enable focus mode when timer starts
  if (!focusModeOn) { focusModeOn = true; applyFocusMode(); renderTasks(); }
  playSound('chime');
  showToast('Focus timer started ⏱', 'accent');

  pomoInterval = setInterval(() => {
    if (pomoSeconds > 0) {
      pomoSeconds--;
      updatePomoDisplay();
    } else {
      clearInterval(pomoInterval);
      pomoRunning = false;
      pomoStart.style.display = 'flex';
      pomoPause.style.display = 'none';
      playSound('done');
      showToast('Session complete! Take a break 🎉', 'green');
      pomoDisplay.classList.remove('running', 'finishing');
      // Exit focus mode
      if (focusModeOn) { focusModeOn = false; applyFocusMode(); renderTasks(); }
    }
  }, 1000);
}

function pausePomo() {
  if (!pomoRunning) return;
  clearInterval(pomoInterval);
  pomoRunning = false;
  pomoStart.style.display = 'flex';
  pomoPause.style.display = 'none';
  updatePomoDisplay();
  showToast('Timer paused', 'accent');
}

function resetPomo() {
  clearInterval(pomoInterval);
  pomoRunning = false;
  pomoStart.style.display = 'flex';
  pomoPause.style.display = 'none';
  pomoSeconds   = parseInt(pomoDuration.value, 10) * 60;
  pomoTotalSecs = pomoSeconds;
  updatePomoDisplay();
  pomoDisplay.classList.remove('running', 'finishing');
}

pomoStart.addEventListener('click', startPomo);
pomoPause.addEventListener('click', pausePomo);
pomoReset.addEventListener('click', resetPomo);
pomoDuration.addEventListener('change', () => {
  if (!pomoRunning) {
    pomoSeconds   = parseInt(pomoDuration.value, 10) * 60;
    pomoTotalSecs = pomoSeconds;
    updatePomoDisplay();
  }
});

/* ── Mood Mode ──────────────────────────────────────────────── */
const MOOD_BANNERS = {
  lazy:       '😴 Lazy Mode — Just the one small thing. Start there.',
  productive: '',
  grind:      '🔥 Grind Mode — Lock in. Every task in focus.',
};

function applyMood(mood) {
  currentMood = mood;
  localStorage.setItem('opus-mood', mood);
  document.documentElement.setAttribute('data-mood', mood);

  // Update button states
  moodBtns.forEach(b => b.classList.toggle('active', b.dataset.mood === mood));

  // Banner
  const msg = MOOD_BANNERS[mood];
  moodBanner.textContent = msg;
  moodBanner.classList.toggle('visible', !!msg);

  // Grind → enable focus mode
  if (mood === 'grind' && !focusModeOn) {
    focusModeOn = true; applyFocusMode();
    playSound('chime');
  }
  // Leaving grind → exit focus if it was auto-enabled
  if (mood !== 'grind' && focusModeOn) {
    focusModeOn = false; applyFocusMode();
  }

  renderTasks();
  showToast(mood === 'lazy' ? '😴 Easy does it' : mood === 'grind' ? '🔥 Time to grind' : '⚡ Full list restored', 'accent');
}

moodBtns.forEach(btn => btn.addEventListener('click', () => applyMood(btn.dataset.mood)));

function loadMoodPref() {
  const saved = localStorage.getItem('opus-mood') || 'productive';
  applyMood(saved);
}

/* ── Focus Mode ─────────────────────────────────────────────── */
function loadFocusMode() {
  focusModeOn = localStorage.getItem('opus-focus') === 'true';
  applyFocusMode();
}
function toggleFocusMode() {
  focusModeOn = !focusModeOn;
  localStorage.setItem('opus-focus', focusModeOn);
  applyFocusMode();
  renderTasks();
  playSound('chime');
  showToast(focusModeOn ? 'Focus mode on ◎' : 'Focus mode off', 'accent');
}
function applyFocusMode() {
  appWrapper.classList.toggle('focus-mode', focusModeOn);
  focusToggle.classList.toggle('active', focusModeOn);
  focusToggle.setAttribute('aria-pressed', focusModeOn);
}
focusToggle.addEventListener('click', toggleFocusMode);

/* ── Sound Toggle ───────────────────────────────────────────── */
function loadSoundPref() {
  soundEnabled = localStorage.getItem('opus-sound') !== 'false';
  applySoundUI();
}
function applySoundUI() {
  soundToggle.classList.toggle('muted', !soundEnabled);
  soundToggle.setAttribute('aria-label', soundEnabled ? 'Mute sounds' : 'Unmute sounds');
}
soundToggle.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  localStorage.setItem('opus-sound', soundEnabled);
  applySoundUI();
  if (soundEnabled) { initAudio(); playSound('pop'); }
  showToast(soundEnabled ? 'Sound on 🔊' : 'Sound off 🔇', 'accent');
});

/* ── Theme ──────────────────────────────────────────────────── */
function loadTheme() {
  const saved = localStorage.getItem('opus-theme') || 'dark';
  document.documentElement.setAttribute('data-theme', saved);
}
function toggleTheme() {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('opus-theme', next);
}
themeToggle.addEventListener('click', toggleTheme);

/* ── Filters ────────────────────────────────────────────────── */
function setFilter(f) {
  currentFilter = f;
  filterBtns.forEach(b => b.classList.toggle('active', b.dataset.filter === f));
  renderTasks();
}
filterBtns.forEach(btn => btn.addEventListener('click', () => setFilter(btn.dataset.filter)));

/* ── Main Listeners ─────────────────────────────────────────── */
addBtn.addEventListener('click', addTask);
taskInput.addEventListener('keydown', e => { if (e.key === 'Enter') addTask(); });
clearCompleted.addEventListener('click', clearDone);

/* ── Keyboard Shortcuts ─────────────────────────────────────── */
document.addEventListener('keydown', e => {
  if (document.activeElement === taskInput) return;
  if (e.key === 'f' || e.key === 'F') toggleFocusMode();
  if (e.key === 'Escape') { taskInput.value = ''; taskInput.blur(); if (focusModeOn) toggleFocusMode(); }
  if (e.key === 'r' || e.key === 'R') pickRandomTask();
});

/* ── Drag & Drop ────────────────────────────────────────────── */
function attachDragEvents(li) {
  li.addEventListener('dragstart', e => {
    dragSrcIdx = tasks.findIndex(t => t.id === parseInt(li.dataset.id, 10));
    li.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', li.dataset.id);
  });
  li.addEventListener('dragend', () => {
    li.classList.remove('dragging');
    document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
    dragSrcIdx = null;
  });
  li.addEventListener('dragover', e => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
    li.classList.add('drag-over');
  });
  li.addEventListener('drop', e => {
    e.preventDefault();
    const tgtId  = parseInt(li.dataset.id, 10);
    const srcId  = parseInt(e.dataTransfer.getData('text/plain'), 10);
    if (srcId === tgtId) return;
    const src    = tasks.find(t => t.id === srcId);
    const tgtIdx = tasks.findIndex(t => t.id === tgtId);
    tasks = tasks.filter(t => t.id !== srcId);
    tasks.splice(tgtIdx, 0, src);
    saveToStorage(); renderTasks();
  });
}

/* ── Toast ──────────────────────────────────────────────────── */
function showToast(message, type = 'accent') {
  const container = document.getElementById('toast-container');
  const toast     = document.createElement('div');
  toast.className = 'toast';
  const dotClass  = type === 'accent' ? '' : type;
  toast.innerHTML = `<span class="toast-dot ${dotClass}"></span>${message}`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('toast-out');
    toast.addEventListener('animationend', () => toast.remove(), { once: true });
  }, 2800);
}

/* ── Due Date Helpers ───────────────────────────────────────── */
function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function getDueDateClass(dateStr) {
  const today = new Date(); today.setHours(0,0,0,0);
  const due   = new Date(dateStr + 'T00:00:00');
  if (due < today) return 'overdue';
  if (due.getTime() === today.getTime()) return 'today';
  return '';
}
function formatDueDate(dateStr) {
  const today = new Date(); today.setHours(0,0,0,0);
  const due   = new Date(dateStr + 'T00:00:00');
  const diff  = Math.round((due - today) / 86400000);
  if (diff === 0)  return 'Today';
  if (diff === 1)  return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff < 0)   return `${Math.abs(diff)}d overdue`;
  if (diff < 7)   return `In ${diff}d`;
  return due.toLocaleDateString('en-US', { month:'short', day:'numeric' });
}

/* ── Shake animation injection ──────────────────────────────── */
const shakeStyle = document.createElement('style');
shakeStyle.textContent = `
  @keyframes shake {
    0%,100%{transform:translateX(0);}
    20%{transform:translateX(-6px);}
    40%{transform:translateX(6px);}
    60%{transform:translateX(-4px);}
    80%{transform:translateX(4px);}
  }
  .shake { animation:shake 0.35s ease; }
`;
document.head.appendChild(shakeStyle);

/* ── Boot ───────────────────────────────────────────────────── */
init();