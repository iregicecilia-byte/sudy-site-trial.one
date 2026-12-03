// =====================================================
// Wakanyenje Study – app logic (runs fully in the browser)
// =====================================================
const SESSION_KEY = 'wk_session', USERS_KEY = 'wk_users';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const z = n => String(n).padStart(2, '0');
const dstr = d => d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate());
const todayStr = () => dstr(new Date());

// ---------- Auth guard ----------
const session = read(SESSION_KEY, null);
const user = session && read(USERS_KEY, []).find(u => u.username === session.username);
if (!user) {
  location.replace('index.html');
} else {
  init();
}

function init() {
  // ---------- Per-user data ----------
  const DATA_KEY = 'wk_data_' + user.username;
  const data = Object.assign({ tasks: [], notes: [], decks: [], sessions: [], timetable: [], goal: 120 }, read(DATA_KEY, {}));
  const save = () => write(DATA_KEY, data);

  $('whoName').textContent = user.username;

  // ---------- Toast ----------
  let toastTimer;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 3200);
  }

  // ---------- Tabs ----------
  const renderers = { overview: renderOverview, timer: renderTimerPage, tasks: renderTasks, notes: renderNotes, cards: renderCards, timetable: renderTimetable };
  function openTab(name) {
    document.querySelectorAll('.tab').forEach(t => t.hidden = t.id !== 'tab-' + name);
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    renderers[name]();
    try { history.replaceState(null, '', '#' + name); } catch { }
  }
  document.querySelectorAll('#nav button').forEach(b => b.addEventListener('click', () => openTab(b.dataset.tab)));

  $('logoutBtn').addEventListener('click', () => {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.setItem('wk_flash', 'You have been logged out.');
    location.href = 'index.html';
  });

  // ---------- Helpers for sessions ----------
  const minutesOn = date => data.sessions.filter(s => s.date === date).reduce((a, s) => a + s.minutes, 0);
  const fmtMin = m => m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm';
  function streak() {
    let n = 0; const d = new Date();
    if (!minutesOn(dstr(d))) d.setDate(d.getDate() - 1);
    while (minutesOn(dstr(d)) > 0) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function logSession(minutes, subject) {
    data.sessions.push({ id: uid(), date: todayStr(), minutes, subject: (subject || 'General').trim() || 'General' });
    save();
  }

  // =====================================================
  // OVERVIEW
  // =====================================================
  const quotes = [
    'Small steps every day add up to big results.',
    'Discipline is choosing what you want most over what you want now.',
    'You do not have to be perfect, just consistent.',
    'Study now so future you can say thank you.',
    'Focus on progress, not perfection.',
    'Every expert was once a beginner.',
  ];
  function renderOverview() {
    const h = new Date().getHours();
    const part = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    const welcome = sessionStorage.getItem('wk_welcome'); sessionStorage.removeItem('wk_welcome');
    $('greeting').textContent = (welcome === 'new' ? 'Welcome, ' : part + ', ') + user.username + ' 👋';
    $('quote').textContent = welcome === 'new'
      ? 'Your account is ready. Start with a focus session or add your first task.'
      : quotes[new Date().getDate() % quotes.length];

    const today = minutesOn(todayStr());
    const total = data.sessions.reduce((a, s) => a + s.minutes, 0);
    $('sToday').textContent = fmtMin(today);
    $('sStreak').textContent = streak();
    $('sTotal').textContent = total >= 60 ? (total / 60).toFixed(1) + 'h' : total + 'm';
    $('sPending').textContent = data.tasks.filter(t => !t.done).length;

    const pct = Math.min(100, Math.round(today / data.goal * 100));
    $('goalFill').style.width = pct + '%';
    $('goalText').textContent = today + ' / ' + data.goal + ' minutes (' + pct + '%)' + (pct >= 100 ? ' 🎉 Goal reached!' : '');
    $('goalInput').value = data.goal;

    // week chart
    const days = []; const base = new Date();
    for (let i = 6; i >= 0; i--) { const d = new Date(base); d.setDate(base.getDate() - i); days.push(d); }
    const vals = days.map(d => minutesOn(dstr(d)));
    const max = Math.max(data.goal, ...vals, 1);
    $('weekChart').innerHTML = days.map((d, i) =>
      `<div class="col"><span>${vals[i] || ''}</span><div class="bar ${vals[i] ? '' : 'zero'}" style="height:${Math.round(vals[i] / max * 100)}%"></div><span>${d.toLocaleDateString(undefined, { weekday: 'short' })}</span></div>`).join('');

    // upcoming tasks
    const up = data.tasks.filter(t => !t.done).sort((a, b) => (a.due || '9999') .localeCompare(b.due || '9999')).slice(0, 5);
    $('upcoming').innerHTML = up.length ? up.map(t =>
      `<li class="item"><div class="grow"><div class="t">${esc(t.title)}</div><div class="m">${esc(t.subject || 'No subject')}${t.due ? ' · due ' + esc(t.due) : ''}</div></div></li>`).join('')
      : '<li class="muted">Nothing pending. Add a task to get started.</li>';
  }
  $('goalInput').addEventListener('change', e => {
    const v = Math.max(10, Math.min(720, parseInt(e.target.value, 10) || 120));
    data.goal = v; save(); renderOverview();
  });

  // =====================================================
  // FOCUS TIMER
  // =====================================================
  const timer = { mode: 'focus', total: 25 * 60, remaining: 25 * 60, running: false, endAt: 0, tick: null };
  const fmtClock = s => z(Math.floor(s / 60)) + ':' + z(s % 60);

  function drawClock() {
    $('clock').textContent = fmtClock(timer.remaining);
    $('startBtn').textContent = timer.running ? 'Pause' : (timer.remaining < timer.total ? 'Resume' : 'Start');
    document.title = timer.running ? fmtClock(timer.remaining) + ' · Wakanyenje Study' : 'Wakanyenje Study';
  }
  function setMode(mode, minutes) {
    stopTick();
    timer.mode = mode; timer.total = timer.remaining = minutes * 60; timer.running = false;
    $('customMin').value = minutes;
    document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    drawClock();
  }
  function stopTick() { clearInterval(timer.tick); timer.tick = null; timer.running = false; }
  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.35, 0.7].forEach(t => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.2, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.3);
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.3);
      });
    } catch { }
  }
  function finish() {
    stopTick(); timer.remaining = 0; drawClock(); beep();
    if (timer.mode === 'focus') {
      const mins = Math.round(timer.total / 60);
      logSession(mins, $('timerSubject').value);
      toast('Focus session complete! +' + mins + ' min logged 🎉 Take a break.');
      renderTimerPage();
      setMode('short', 5);
    } else {
      toast('Break over. Ready to focus again?');
      setMode('focus', 25);
    }
  }
  function toggleTimer() {
    if (timer.running) {
      timer.remaining = Math.max(0, Math.round((timer.endAt - Date.now()) / 1000));
      stopTick(); drawClock(); return;
    }
    if (timer.remaining <= 0) timer.remaining = timer.total;
    timer.running = true; timer.endAt = Date.now() + timer.remaining * 1000;
    timer.tick = setInterval(() => {
      timer.remaining = Math.max(0, Math.round((timer.endAt - Date.now()) / 1000));
      drawClock();
      if (timer.remaining <= 0) finish();
    }, 250);
    drawClock();
  }
  document.querySelectorAll('#modes button').forEach(b =>
    b.addEventListener('click', () => setMode(b.dataset.mode, +b.dataset.min)));
  $('startBtn').addEventListener('click', toggleTimer);
  $('resetBtn').addEventListener('click', () => setMode(timer.mode, Math.round(timer.total / 60)));
  $('customMin').addEventListener('change', e => {
    const m = Math.max(1, Math.min(180, parseInt(e.target.value, 10) || 25));
    setMode(timer.mode, m);
  });
  $('manualForm').addEventListener('submit', e => {
    e.preventDefault();
    const m = parseInt($('manualMin').value, 10);
    if (!m || m < 1) return;
    logSession(m, $('manualSubject').value);
    e.target.reset(); toast('Logged ' + m + ' minutes ✅'); renderTimerPage();
  });
  function renderTimerPage() {
    drawClock();
    const by = {};
    data.sessions.forEach(s => by[s.subject] = (by[s.subject] || 0) + s.minutes);
    const entries = Object.entries(by).sort((a, b) => b[1] - a[1]);
    const max = entries.length ? entries[0][1] : 1;
    $('subjectBars').innerHTML = entries.length ? entries.map(([name, m]) =>
      `<div class="sbar"><div class="top"><span>${esc(name)}</span><span class="muted">${fmtMin(m)}</span></div><div class="track"><span style="width:${Math.round(m / max * 100)}%"></span></div></div>`).join('')
      : '<p class="muted">No study time logged yet.</p>';
  }

  // =====================================================
  // TASKS
  // =====================================================
  let taskFilter = 'pending';
  $('taskForm').addEventListener('submit', e => {
    e.preventDefault();
    const title = $('taskTitle').value.trim();
    if (!title) return;
    data.tasks.push({ id: uid(), title, subject: $('taskSubject').value.trim(), due: $('taskDue').value, priority: +$('taskPriority').value, done: false });
    save(); e.target.reset(); $('taskPriority').value = '2'; renderTasks();
  });
  $('taskFilters').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    taskFilter = b.dataset.f;
    document.querySelectorAll('#taskFilters button').forEach(x => x.classList.toggle('active', x === b));
    renderTasks();
  });
  $('taskList').addEventListener('click', e => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    const t = data.tasks.find(x => x.id === li.dataset.id); if (!t) return;
    if (e.target.matches('input[type=checkbox]')) { t.done = e.target.checked; save(); renderTasks(); }
    if (e.target.matches('.x')) { data.tasks = data.tasks.filter(x => x.id !== t.id); save(); renderTasks(); }
  });
  function renderTasks() {
    const names = { 1: 'Low', 2: 'Medium', 3: 'High' };
    const list = data.tasks
      .filter(t => taskFilter === 'all' || (taskFilter === 'done') === t.done)
      .sort((a, b) => a.done - b.done || (a.due || '9999').localeCompare(b.due || '9999') || b.priority - a.priority);
    $('taskList').innerHTML = list.length ? list.map(t => {
      const late = !t.done && t.due && t.due < todayStr();
      return `<li class="item ${t.done ? 'done' : ''}" data-id="${t.id}">
        <input type="checkbox" ${t.done ? 'checked' : ''} aria-label="Done">
        <div class="grow"><div class="t">${esc(t.title)}</div>
        <div class="m">${esc(t.subject || 'No subject')}${t.due ? ' · due ' + esc(t.due) : ''}</div></div>
        ${late ? '<span class="tag late">Overdue</span>' : ''}
        <span class="tag p${t.priority}">${names[t.priority]}</span>
        <button class="x" aria-label="Delete">✕</button></li>`;
    }).join('') : '<li class="muted">Nothing here yet.</li>';
  }

  // =====================================================
  // NOTES
  // =====================================================
  let activeNote = null;
  $('newNote').addEventListener('click', () => {
    const n = { id: uid(), title: '', subject: '', body: '', updated: Date.now() };
    data.notes.unshift(n); save(); activeNote = n.id; renderNotes(); $('noteTitle').focus();
  });
  $('noteSearch').addEventListener('input', renderNoteList);
  $('noteList').addEventListener('click', e => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    activeNote = li.dataset.id; renderNotes();
  });
  function currentNote() { return data.notes.find(n => n.id === activeNote); }
  ['noteTitle', 'noteSubject', 'noteBody'].forEach(id => $(id).addEventListener('input', () => {
    const n = currentNote(); if (!n) return;
    n.title = $('noteTitle').value; n.subject = $('noteSubject').value; n.body = $('noteBody').value; n.updated = Date.now();
    save(); $('noteStamp').textContent = 'Saved ' + new Date(n.updated).toLocaleTimeString();
    renderNoteList();
  }));
  $('noteDelete').addEventListener('click', () => {
    const n = currentNote(); if (!n) return;
    if (!confirm('Delete this note?')) return;
    data.notes = data.notes.filter(x => x.id !== n.id); save(); activeNote = null; renderNotes();
  });
  function renderNoteList() {
    const q = $('noteSearch').value.trim().toLowerCase();
    const list = data.notes.filter(n => !q || (n.title + ' ' + n.subject + ' ' + n.body).toLowerCase().includes(q))
      .sort((a, b) => b.updated - a.updated);
    $('noteList').innerHTML = list.length ? list.map(n =>
      `<li class="item ${n.id === activeNote ? 'active' : ''}" data-id="${n.id}"><div class="grow"><div class="t">${esc(n.title || 'Untitled')}</div><div class="m">${esc(n.subject || 'No subject')}</div></div></li>`).join('')
      : '<li class="muted">No notes found.</li>';
  }
  function renderNotes() {
    renderNoteList();
    const n = currentNote();
    $('noteFields').hidden = !n; $('noteEmpty').hidden = !!n;
    if (n) {
      $('noteTitle').value = n.title; $('noteSubject').value = n.subject; $('noteBody').value = n.body;
      $('noteStamp').textContent = 'Last edited ' + new Date(n.updated).toLocaleString();
    }
  }

  // =====================================================
  // FLASHCARDS
  // =====================================================
  const fc = { view: 'decks', deckId: null, queue: [], idx: 0, flipped: false, got: 0 };
  const deckById = id => data.decks.find(d => d.id === id);

  function renderCards() {
    const root = $('cardsRoot');
    if (fc.view === 'decks') {
      root.innerHTML = `
        <form id="deckForm" class="panel row" style="margin-top:0">
          <input id="deckName" placeholder="New deck name (e.g. Biology – Cells)" required>
          <button class="btn small" type="submit">Create deck</button>
        </form>
        <div class="decks">${data.decks.length ? data.decks.map(d =>
          `<div class="deck" data-id="${d.id}"><strong>${esc(d.name)}</strong><span class="muted">${d.cards.length} card${d.cards.length === 1 ? '' : 's'}</span></div>`).join('')
          : '<p class="muted">No decks yet. Create one above.</p>'}</div>`;
    } else if (fc.view === 'deck') {
      const d = deckById(fc.deckId);
      root.innerHTML = `
        <button class="backlink" data-act="back">← All decks</button>
        <h3>${esc(d.name)}</h3>
        <form id="cardForm" class="panel">
          <input id="cardQ" placeholder="Question / term" required>
          <input id="cardA" placeholder="Answer / definition" required style="margin-top:10px">
          <div class="row"><button class="btn small" type="submit">Add card</button>
          <button class="ghost" type="button" data-act="study" ${d.cards.length ? '' : 'disabled'}>Study this deck</button>
          <button class="ghost danger" type="button" data-act="delDeck">Delete deck</button></div>
        </form>
        <ul class="list">${d.cards.map(c =>
          `<li class="item" data-cid="${c.id}"><div class="grow"><div class="t">${esc(c.q)}</div><div class="m">${esc(c.a)}</div></div><button class="x" aria-label="Delete card">✕</button></li>`).join('')}</ul>`;
    } else {
      const d = deckById(fc.deckId);
      if (fc.idx >= fc.queue.length) {
        root.innerHTML = `<div class="panel center"><h3>Deck complete 🎉</h3>
          <p class="muted">You knew ${fc.got} of ${fc.queue.length} cards.</p>
          <div class="row"><button class="btn" data-act="study">Study again</button><button class="ghost" data-act="deckview">Back to deck</button></div></div>`;
      } else {
        const c = fc.queue[fc.idx];
        root.innerHTML = `
          <button class="backlink" data-act="deckview">← ${esc(d.name)}</button>
          <p class="muted">Card ${fc.idx + 1} of ${fc.queue.length} · Tap the card to flip</p>
          <div class="flip" data-act="flip"><div><small>${fc.flipped ? 'Answer' : 'Question'}</small>${esc(fc.flipped ? c.a : c.q)}</div></div>
          <div class="row" style="justify-content:center">
            <button class="ghost" data-act="again">Again 🔁</button>
            <button class="btn" data-act="got">Got it ✅</button>
          </div>`;
      }
    }
  }
  $('cardsRoot').addEventListener('submit', e => {
    e.preventDefault();
    if (e.target.id === 'deckForm') {
      const name = $('deckName').value.trim(); if (!name) return;
      data.decks.push({ id: uid(), name, cards: [] }); save(); renderCards();
    }
    if (e.target.id === 'cardForm') {
      const q = $('cardQ').value.trim(), a = $('cardA').value.trim(); if (!q || !a) return;
      deckById(fc.deckId).cards.push({ id: uid(), q, a }); save(); renderCards(); $('cardQ').focus();
    }
  });
  $('cardsRoot').addEventListener('click', e => {
    const deckEl = e.target.closest('.deck');
    if (deckEl) { fc.view = 'deck'; fc.deckId = deckEl.dataset.id; return renderCards(); }
    const cardLi = e.target.closest('li[data-cid]');
    if (cardLi && e.target.matches('.x')) {
      const d = deckById(fc.deckId); d.cards = d.cards.filter(c => c.id !== cardLi.dataset.cid); save(); return renderCards();
    }
    const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
    const d = fc.deckId ? deckById(fc.deckId) : null;
    if (act === 'back') { fc.view = 'decks'; }
    if (act === 'deckview') { fc.view = 'deck'; }
    if (act === 'delDeck') { if (!confirm('Delete this deck and all its cards?')) return; data.decks = data.decks.filter(x => x.id !== d.id); save(); fc.view = 'decks'; }
    if (act === 'study') {
      fc.queue = [...d.cards].sort(() => Math.random() - 0.5); fc.idx = 0; fc.flipped = false; fc.got = 0; fc.view = 'study';
    }
    if (act === 'flip') fc.flipped = !fc.flipped;
    if (act === 'got') { fc.got++; fc.idx++; fc.flipped = false; }
    if (act === 'again') { fc.queue.push(fc.queue[fc.idx]); fc.idx++; fc.flipped = false; }
    renderCards();
  });

  // =====================================================
  // TIMETABLE
  // =====================================================
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  $('ttForm').addEventListener('submit', e => {
    e.preventDefault();
    data.timetable.push({ id: uid(), day: $('ttDay').value, time: $('ttTime').value, subject: $('ttSubject').value.trim(), note: $('ttNote').value.trim() });
    save(); $('ttTime').value = ''; $('ttSubject').value = ''; $('ttNote').value = ''; renderTimetable();
  });
  $('weekGrid').addEventListener('click', e => {
    if (!e.target.matches('.x')) return;
    data.timetable = data.timetable.filter(x => x.id !== e.target.dataset.id); save(); renderTimetable();
  });
  function renderTimetable() {
    const todayName = DAYS[(new Date().getDay() + 6) % 7];
    $('weekGrid').innerHTML = DAYS.map(day => {
      const slots = data.timetable.filter(s => s.day === day).sort((a, b) => a.time.localeCompare(b.time));
      return `<div class="day ${day === todayName ? 'today' : ''}"><h4>${day}${day === todayName ? ' · Today' : ''}</h4>${slots.map(s =>
        `<div class="slot"><b>${esc(s.time)}</b>${esc(s.subject)}${s.note ? '<br><span class="muted">' + esc(s.note) + '</span>' : ''}<button class="x" data-id="${s.id}" aria-label="Delete">✕</button></div>`).join('') || '<span class="muted">Free</span>'}</div>`;
    }).join('');
  }

  // ---------- Warn if timer running when leaving ----------
  window.addEventListener('beforeunload', e => { if (timer.running) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- Start ----------
  const startTab = (location.hash || '').slice(1);
  openTab(renderers[startTab] ? startTab : 'overview');
}
