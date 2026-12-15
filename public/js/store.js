// App state: loaded from / saved to the local server (data/state.json), with a localStorage safety copy.
import { UNITS, TOPICS } from './data/curriculum.js';
import { todayISO, uid, toast } from './ui.js';

const LS_KEY = 'studybuddy-state-backup';
const listeners = new Set();
export const store = { state: null, packs: [], serverOk: true };

export function defaultState() {
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    settings: { name: '', course: 'Course Name', quizLength: 10, showBuiltin: true, dailyGoalMin: 60 },
    units: UNITS.map((u) => ({ ...u })),
    topics: TOPICS.map((t, i) => ({
      id: t.id, unit: t.unit, title: t.title, order: i, builtin: true,
      status: 'todo', studiedAt: null, startedAt: null, starred: false, notes: '',
      keywords: t.keywords.slice(),
    })),
    materials: [],     // {id, name, file, size, kind, topicIds, addedAt, read}
    questions: [],     // custom questions (same shape as built-in, source: 'custom' | 'exam')
    hiddenQuestions: [],
    answers: [],       // {q, t, ok, d}  (question id, topic id, 0..1, ISO datetime)
    srs: {},           // qid -> {box, due}
    attempts: [],      // {id, date, mode, topicIds, score, total}
    tasks: [],         // planner tasks {id, date, topicId, kind, title, done, auto}
    exams: [],         // upcoming exams {id, name, date, topicIds}
    pastExams: [],     // {id, name, year, materialId, items:[{id, label, topicId, points}]}
    studyLog: [],      // {date, minutes, topicId}
    activity: {},      // date -> count
    planSettings: { days: [0, 1, 2, 3, 4], perDay: 2, reviews: true },
  };
}

// Bring older/partial states up to the current shape (and pick up new built-in topics).
function migrate(s) {
  const d = defaultState();
  for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
  s.settings = { ...d.settings, ...s.settings };
  if (s.settings.course === 'Statistical Theory') s.settings.course = d.settings.course; // old default
  s.planSettings = { ...d.planSettings, ...s.planSettings };
  return s;
}

// ---------- Sync ----------
// The server keeps a revision number. Every save says which revision it was based on; if another
// device (or tab) saved in between, the server answers 409 with its copy and we do a three-way merge:
// base = what this device last synced, local = this device now, server = the other device's save.
store.rev = '0';        // server revision this device last synced with
store.baseJson = null;  // JSON of the state at that revision

const itemKey = (x) => (x === null || typeof x !== 'object' ? String(x) : x.id != null ? `id:${x.id}` : x.q && x.d ? `a:${x.q}|${x.d}` : JSON.stringify(x));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);

export function merge3(base, local, server) {
  if (same(local, base)) return server;
  if (same(server, base) || server === undefined) return local;
  if (Array.isArray(local) && Array.isArray(server)) {
    const B = new Map((Array.isArray(base) ? base : []).map((x) => [itemKey(x), x]));
    const L = new Map(local.map((x) => [itemKey(x), x]));
    const out = [];
    for (const s of server) {
      const k = itemKey(s);
      const b = B.get(k), l = L.get(k);
      if (b !== undefined && l === undefined && same(s, b)) continue; // deleted on this device
      out.push(l !== undefined && b !== undefined ? merge3(b, l, s) : l !== undefined ? l : s);
    }
    const inOut = new Set(out.map(itemKey));
    for (const l of local) { const k = itemKey(l); if (!inOut.has(k) && !B.has(k)) out.push(l); } // added on this device
    return out;
  }
  if (isObj(local) && isObj(server)) {
    const out = {};
    for (const k of new Set([...Object.keys(server), ...Object.keys(local)])) {
      const b = isObj(base) ? base[k] : undefined;
      if (!(k in local) && k in server && b !== undefined && same(server[k], b)) continue; // deleted here
      const v = merge3(b, local[k], server[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  return local; // genuine conflict on a single value: this device's latest action wins
}

async function getServerState() {
  const r = await fetch('/api/state', { cache: 'no-store' });
  if (r.status === 401) { location.href = '/login'; return new Promise(() => {}); }
  if (!r.ok) throw new Error(r.statusText);
  return { data: await r.json(), rev: r.headers.get('X-State-Rev') || '0' };
}

export async function loadState() {
  let s = null;
  try {
    const { data, rev } = await getServerState();
    s = data; store.rev = rev;
    store.baseJson = data ? JSON.stringify(data) : null;
  } catch (e) {
    store.serverOk = false;
    try { s = JSON.parse(localStorage.getItem(LS_KEY) || localStorage.getItem('statstudy-state-backup')); } catch {} // old key from before the rename
  }
  store.state = migrate(s || defaultState());
  if (!s || !store.serverOk) save(true);
  try {
    const r = await fetch('/api/packs');
    if (r.ok) store.packs = await r.json();
  } catch {}
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshFromServer(); });
  window.addEventListener('focus', () => refreshFromServer());
  return store.state;
}

let saveTimer = null;
let inflight = Promise.resolve();
let lastRefresh = 0;

function applyMerge(serverData, serverRev) {
  const base = store.baseJson ? JSON.parse(store.baseJson) : {};
  const merged = migrate(merge3(base, store.state, serverData || {}));
  store.state = merged;
  store.rev = serverRev;
  store.baseJson = JSON.stringify(serverData);
}

async function putState(attempt = 0) {
  const json = JSON.stringify(store.state);
  try { localStorage.setItem(LS_KEY, json); } catch {}
  try {
    const r = await fetch('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Base-Rev': store.rev || '0' }, body: json });
    if (r.status === 401) { toast('Your session expired — please sign in again', 'bad'); setTimeout(() => (location.href = '/login'), 1500); return; }
    if (r.status === 409 && attempt < 3) {
      const j = await r.json();
      applyMerge(j.data ? JSON.parse(j.data) : null, j.rev);
      emit();
      toast('Synced with changes from another device', 'good');
      return putState(attempt + 1);
    }
    if (!r.ok) { let msg = r.statusText; try { msg = (await r.json()).error || msg; } catch {} throw new Error(msg); }
    const j = await r.json();
    store.rev = j.rev || store.rev;
    store.baseJson = json;
    if (!store.serverOk) { store.serverOk = true; toast('Reconnected — progress saved', 'good'); }
  } catch (e) {
    if (store.serverOk) toast(`Could not save to the server (${e.message || 'offline'}) — kept in this browser for now`, 'bad');
    store.serverOk = false;
  }
}

export function save(immediate = false) {
  clearTimeout(saveTimer);
  saveTimer = null;
  const run = () => { saveTimer = null; inflight = inflight.then(() => putState()); return inflight; };
  if (immediate) run(); else saveTimer = setTimeout(run, 350);
}

// Pull changes made on another device when this tab becomes active again.
export async function refreshFromServer() {
  if (Date.now() - lastRefresh < 3000 || saveTimer) return;
  lastRefresh = Date.now();
  await inflight;
  try {
    const { data, rev } = await getServerState();
    if (rev === store.rev) return;
    const unsynced = JSON.stringify(store.state) !== store.baseJson;
    if (unsynced) { applyMerge(data, rev); save(true); }
    else { store.state = migrate(data || defaultState()); store.rev = rev; store.baseJson = JSON.stringify(data); }
    emit();
  } catch {}
}

// update(fn): mutate state, persist, notify. Pass {silent:true} to skip re-render (e.g. typing in notes).
export function update(fn, { silent = false } = {}) {
  fn(store.state);
  save();
  if (!silent) emit();
}
export function emit() { for (const l of listeners) l(store.state); }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function markActivity(s, n = 1) {
  const d = todayISO();
  s.activity[d] = (s.activity[d] || 0) + n;
}

export function replaceState(next) {
  store.state = migrate(next);
  save(true);
  emit();
}

export { uid };
