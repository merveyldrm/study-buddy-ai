import { loadState, store, update, subscribe, markActivity } from './store.js';
import { icon, esc, todayISO, renderMath, toast } from './ui.js';
import { dueQuestions, topics, nextExam } from './model.js';
import * as dashboard from './views/dashboard.js';
import * as topicsView from './views/topics.js';
import * as topicView from './views/topic.js';
import * as materials from './views/materials.js';
import * as quiz from './views/quiz.js';
import * as planner from './views/planner.js';
import * as exams from './views/exams.js';
import * as lab from './views/lab.js';
import * as formulas from './views/formulas.js';
import * as settings from './views/settings.js';

const ROUTES = {
  dashboard: { view: dashboard, nav: 'dashboard' },
  topics: { view: topicsView, nav: 'topics' },
  topic: { view: topicView, nav: 'topics' },
  materials: { view: materials, nav: 'materials' },
  quiz: { view: quiz, nav: 'quiz' },
  planner: { view: planner, nav: 'planner' },
  exams: { view: exams, nav: 'exams' },
  lab: { view: lab, nav: 'lab' },
  formulas: { view: formulas, nav: 'formulas' },
  settings: { view: settings, nav: 'settings' },
};

const NAV = [
  ['dashboard', 'home', 'Dashboard'],
  ['topics', 'book', 'Topics'],
  ['materials', 'folder', 'Materials'],
  ['quiz', 'quiz', 'Quiz & Review'],
  ['planner', 'calendar', 'Study Planner'],
  ['exams', 'target', 'Exams'],
  '-',
  ['lab', 'flask', 'Visual Lab'],
  ['formulas', 'sigma', 'Formula Sheet'],
  ['settings', 'settings', 'Settings'],
];

let current = null;

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '') || 'dashboard';
  const [path, query] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  return { name: parts[0] || 'dashboard', params: parts.slice(1).map(decodeURIComponent), query: new URLSearchParams(query || '') };
}

function renderNav(active) {
  const due = dueQuestions().length;
  document.getElementById('nav').innerHTML = NAV.map((n) => {
    if (n === '-') return '<div class="sep"></div>';
    const [id, ic, label] = n;
    const badge = id === 'quiz' && due ? `<span class="badge accent">${due}</span>` : '';
    return `<a href="#/${id}" class="${active === id ? 'active' : ''}">${icon(ic)}<span>${label}</span>${badge}</a>`;
  }).join('') + `<a href="#" id="theme-toggle" title="Toggle dark mode">${icon(isDark() ? 'sun' : 'moon')}<span>${isDark() ? 'Light mode' : 'Dark mode'}</span></a>`;
  document.getElementById('theme-toggle').onclick = (e) => { e.preventDefault(); toggleTheme(); };
  document.getElementById('course-name').textContent = store.state.settings.course || 'Statistical Theory';
}

function isDark() {
  const t = document.documentElement.dataset.theme;
  return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
}
function toggleTheme() {
  const next = isDark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('studybuddy-theme', next); } catch {}
  route();
}

function route() {
  const { name, params, query } = parseHash();
  const r = ROUTES[name] || ROUTES.dashboard;
  if (current?.view?.unmount) current.view.unmount();
  current = r;
  renderNav(r.nav);
  const root = document.getElementById('view');
  root.innerHTML = '';
  r.view.render(root, { params, query });
  renderMath(root);
  if (!r.keepScroll) window.scrollTo(0, 0);
}

// Re-render the current view when state changes (views can opt out with `live = false`).
function rerender() {
  const { params, query } = parseHash();
  renderNav(current?.nav);
  if (current && current.view.live !== false) {
    const root = document.getElementById('view');
    const y = window.scrollY;
    root.innerHTML = '';
    current.view.render(root, { params, query });
    renderMath(root);
    window.scrollTo(0, y);
  }
}

// ---------- Focus timer (Pomodoro) ----------
const timer = { running: false, start: 0, elapsed: 0, target: 25 * 60, topicId: '', handle: null };

function renderTimer() {
  const el = document.getElementById('timer');
  const remaining = Math.max(0, timer.target - currentElapsed());
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0'), ss = String(Math.floor(remaining % 60)).padStart(2, '0');
  const opts = topics().map((t) => `<option value="${t.id}" ${t.id === timer.topicId ? 'selected' : ''}>${esc(t.title)}</option>`).join('');
  el.innerHTML = `
    <div class="timer-head"><span class="row tight">${icon('timer', 14)} Focus timer</span>
      <select id="tm-len" style="width:auto;margin:0;padding:2px 6px" ${timer.running || timer.elapsed ? 'disabled' : ''}>
        ${[15, 25, 45, 60].map((m) => `<option value="${m}" ${timer.target === m * 60 ? 'selected' : ''}>${m}m</option>`).join('')}
      </select></div>
    <div class="t-time ${timer.running ? 'running' : ''}" id="tm-time">${mm}:${ss}</div>
    <select id="tm-topic"><option value="">General study</option>${opts}</select>
    <div class="row tight">
      ${timer.running ? `<button class="btn sm" id="tm-pause">${icon('pause', 14)} Pause</button>` : `<button class="btn sm primary" id="tm-start">${icon('play', 14)} ${timer.elapsed ? 'Resume' : 'Start'}</button>`}
      ${timer.elapsed || timer.running ? `<button class="btn sm" id="tm-stop" title="Stop and log time">${icon('stop', 14)} Log</button>` : ''}
    </div>`;
  el.querySelector('#tm-len').onchange = (e) => { timer.target = Number(e.target.value) * 60; renderTimer(); };
  el.querySelector('#tm-topic').onchange = (e) => { timer.topicId = e.target.value; };
  el.querySelector('#tm-start')?.addEventListener('click', () => startTimer());
  el.querySelector('#tm-pause')?.addEventListener('click', () => { timer.elapsed = currentElapsed(); timer.running = false; clearInterval(timer.handle); renderTimer(); });
  el.querySelector('#tm-stop')?.addEventListener('click', () => stopTimer());
}
const currentElapsed = () => timer.elapsed + (timer.running ? (Date.now() - timer.start) / 1000 : 0);
export function startTimer(topicId) {
  if (topicId !== undefined) timer.topicId = topicId;
  if (timer.running) return renderTimer();
  timer.running = true; timer.start = Date.now();
  clearInterval(timer.handle);
  timer.handle = setInterval(() => {
    const remaining = timer.target - currentElapsed();
    const el = document.getElementById('tm-time');
    if (el) { const r = Math.max(0, remaining); el.textContent = `${String(Math.floor(r / 60)).padStart(2, '0')}:${String(Math.floor(r % 60)).padStart(2, '0')}`; }
    if (remaining <= 0) {
      stopTimer(true);
      try { new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=').play(); } catch {}
      if ('Notification' in window && Notification.permission === 'granted') new Notification('StudyBuddy', { body: 'Focus session complete — take a 5 minute break!' });
    }
  }, 500);
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  renderTimer();
}
function stopTimer(completed = false) {
  const minutes = Math.round(currentElapsed() / 60);
  clearInterval(timer.handle);
  timer.running = false; timer.elapsed = 0;
  if (minutes >= 1) {
    update((s) => { s.studyLog.push({ date: todayISO(), minutes, topicId: timer.topicId || null }); markActivity(s); });
    toast(completed ? `Session complete! ${minutes} min logged 🎉` : `${minutes} min logged`, 'good');
  }
  renderTimer();
}
window.__startTimer = startTimer;

// ---------- Boot ----------
(async function boot() {
  document.getElementById('view').innerHTML = '<div class="empty">Loading…</div>';
  await loadState();
  subscribe(rerender);
  window.addEventListener('hashchange', route);
  window.addEventListener('studybuddy-nav', () => renderNav(current?.nav));
  route();
  renderTimer();
  // Re-check for a new day (streaks, today's tasks) if the tab is left open overnight.
  let day = todayISO();
  setInterval(() => { if (todayISO() !== day) { day = todayISO(); rerender(); } }, 60000);
  const ne = nextExam();
  if (ne) document.title = `StudyBuddy — ${ne.name}`;
})();
