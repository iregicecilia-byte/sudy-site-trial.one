// ---------- Storage helpers ----------
const USERS_KEY = 'wk_users', SESSION_KEY = 'wk_session', ATTEMPTS_KEY = 'wk_attempts';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const STORAGE_MSG = 'Your browser is blocking saved data. Open this page with Live Server (or allow cookies/site data for this site in Chrome) and try again.';

// Go to the study hub, with a visible fallback link if the redirect is blocked
function goToApp(kind) {
  try { sessionStorage.setItem('wk_welcome', kind); } catch { }
  flash('Success! Taking you to your study hub…', 'success');
  setTimeout(() => {
    const f = $('flash');
    f.innerHTML = 'Not redirected? <a href="app.html" style="color:#ff7a00;font-weight:700">Click here to open your study hub →</a>';
  }, 1500);
  location.assign('app.html');
}

// ---------- Password hashing (salted SHA-256) ----------
async function hash(password, salt) {
  const data = new TextEncoder().encode(salt + password);
  if (window.crypto && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback if the browser blocks crypto.subtle (rare)
  let h = 5381; for (const b of data) h = ((h << 5) + h + b) >>> 0; return 'x' + h;
}
const makeSalt = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');

// ---------- UI helpers ----------
const $ = id => document.getElementById(id);
const views = ['login', 'register'];
function show(name) {
  views.forEach(v => $('view-' + v).hidden = v !== name);
  flash('');
}
function flash(msg, type = 'error') {
  const f = $('flash');
  f.hidden = !msg; f.textContent = msg; f.className = 'flash ' + type;
}
document.querySelectorAll('[data-go]').forEach(a =>
  a.addEventListener('click', e => { e.preventDefault(); show(a.dataset.go); }));

document.querySelectorAll('[data-toggle]').forEach(btn => btn.addEventListener('click', () => {
  const input = $(btn.dataset.toggle), reveal = input.type === 'password';
  input.type = reveal ? 'text' : 'password';
  btn.textContent = reveal ? 'Hide' : 'Show';
}));

// ---------- Password strength meter ----------
const levels = [
  { w: '15%', c: '#ff5252', t: 'Too weak' }, { w: '40%', c: '#ff9b3d', t: 'Weak' },
  { w: '65%', c: '#ffd23d', t: 'Okay' }, { w: '85%', c: '#9be15d', t: 'Good' },
  { w: '100%', c: '#3ecf8e', t: 'Strong' },
];
$('r-pw').addEventListener('input', e => {
  const v = e.target.value, bar = $('meterBar'), txt = $('meterText');
  if (!v) { bar.style.width = '0'; txt.textContent = 'Use 8+ characters with letters, numbers and symbols.'; return; }
  let s = 0;
  if (v.length >= 8) s++; if (v.length >= 12) s++;
  if (/[a-z]/.test(v) && /[A-Z]/.test(v)) s++;
  if (/\d/.test(v)) s++; if (/[^A-Za-z0-9]/.test(v)) s++;
  const l = levels[Math.min(s, 4)];
  bar.style.width = l.w; bar.style.background = l.c; txt.textContent = l.t;
});

// ---------- Register ----------
$('registerForm').addEventListener('submit', async e => {
  e.preventDefault();
  const username = $('r-user').value.trim();
  const email = $('r-email').value.trim().toLowerCase();
  const pw = $('r-pw').value, confirm = $('r-confirm').value;

  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return flash('Username must be 3-20 letters, numbers or underscores.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return flash('Enter a valid email address.');
  if (pw.length < 8) return flash('Password must be at least 8 characters.');
  if (pw !== confirm) return flash('Passwords do not match.');

  const users = read(USERS_KEY, []);
  if (users.some(u => u.username.toLowerCase() === username.toLowerCase() || u.email === email))
    return flash('That username or email is already registered.');

  const salt = makeSalt();
  users.push({ username, email, salt, hash: await hash(pw, salt), created: new Date().toISOString() });
  if (!write(USERS_KEY, users) || !write(SESSION_KEY, { username })) return flash(STORAGE_MSG);
  goToApp('new');
});

// ---------- Login (with simple attempt limit) ----------
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const id = $('l-id').value.trim().toLowerCase(), pw = $('l-pw').value;
  if (!id || !pw) return flash('Please fill in both fields.');

  const now = Date.now(), WINDOW = 5 * 60 * 1000, MAX = 5;
  const tries = (read(ATTEMPTS_KEY, {})[id] || []).filter(t => now - t < WINDOW);
  if (tries.length >= MAX) return flash('Too many attempts. Try again in a few minutes.');

  const user = read(USERS_KEY, []).find(u => u.username.toLowerCase() === id || u.email === id);
  if (user && (await hash(pw, user.salt)) === user.hash) {
    const all = read(ATTEMPTS_KEY, {}); delete all[id]; write(ATTEMPTS_KEY, all);
    if (!write(SESSION_KEY, { username: user.username })) return flash(STORAGE_MSG);
    goToApp('back'); return;
  }
  const all = read(ATTEMPTS_KEY, {}); all[id] = [...tries, now]; write(ATTEMPTS_KEY, all);
  flash('Invalid username/email or password.');
});

// ---------- Already logged in? Go straight to the study hub ----------
(function () {
  const session = read(SESSION_KEY, null);
  if (session && read(USERS_KEY, []).some(u => u.username === session.username)) {
    location.replace('app.html'); return;
  }
  show('login');
  const msg = sessionStorage.getItem('wk_flash');
  if (msg) { flash(msg, 'success'); sessionStorage.removeItem('wk_flash'); }
})();
