import { store, update, replaceState, defaultState } from '../store.js';
import { icon, esc, modal, toast, uid, confirmDialog, todayISO, $ } from '../ui.js';
import { topics, allQuestions } from '../model.js';
import { BUILTIN_QUESTIONS } from '../data/questions.js';

const ui = { tab: 'general' };
let info = null;

export function render(root, { query }) {
  if (query?.get('tab')) { ui.tab = query.get('tab'); history.replaceState(null, '', '#/settings'); }
  const s = store.state;
  root.innerHTML = `
    <div class="page-head"><div><h1>Settings</h1><div class="sub">Personalise StudyBuddy, edit your syllabus and manage your data.</div></div></div>
    <div class="tabs">${[['general', 'settings', 'General'], ['syllabus', 'book', 'Syllabus'], ['questions', 'quiz', 'Question bank'], ['data', 'download', 'Backup & data']].map(([k, ic, l]) => `<button data-tab="${k}" class="${ui.tab === k ? 'on' : ''}">${icon(ic, 15)} ${l}</button>`).join('')}</div>
    <div id="tb"></div>`;
  root.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { ui.tab = b.dataset.tab; render(root, {}); }));
  ({ general, syllabus, questions, data })[ui.tab]($('#tb', root));
}

function general(el) {
  const s = store.state.settings;
  el.innerHTML = `<div class="card" style="max-width:640px">
    <label class="field"><span>Your name (for greetings)</span><input type="text" id="name" value="${esc(s.name)}"></label>
    <label class="field"><span>Course name</span><input type="text" id="course" value="${esc(s.course)}"></label>
    <div class="grid g2" style="gap:12px">
      <label class="field"><span>Default quiz length</span><select id="ql">${[5, 10, 15, 20].map((n) => `<option ${s.quizLength === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="field"><span>Daily focus goal (minutes)</span><input type="number" id="goal" min="10" step="5" value="${s.dailyGoalMin}"></label>
    </div>
    <button class="btn primary" id="save">Save</button></div>`;
  $('#save', el).onclick = () => {
    update((st) => { st.settings.name = $('#name', el).value.trim(); st.settings.course = $('#course', el).value.trim() || 'Statistical Theory'; st.settings.quizLength = Number($('#ql', el).value); st.settings.dailyGoalMin = Math.max(10, Number($('#goal', el).value) || 60); });
    toast('Saved', 'good');
  };
}

function syllabus(el) {
  const s = store.state;
  el.innerHTML = `<div class="callout" style="margin-bottom:14px">${icon('info', 14)} Match the syllabus to your course: rename, reorder, move topics between units, delete what isn't covered, and add your own topics. Keywords are used to auto-tag uploaded files by filename.</div>
    ${s.units.map((u) => `<div class="card" style="margin-bottom:14px">
      <div class="card-head"><div class="row tight" style="flex:1"><span class="dot" style="background:${u.color};width:10px;height:10px"></span><input type="text" data-unit-title="${u.id}" value="${esc(u.title)}" style="font-weight:650;flex:1;max-width:420px"></div>
        <div class="row tight"><button class="btn sm" data-add-topic="${u.id}">${icon('plus', 14)} Topic</button>${s.topics.some((t) => t.unit === u.id) ? '' : `<button class="btn sm danger" data-del-unit="${u.id}">${icon('trash', 14)}</button>`}</div></div>
      <div class="list">${topics().filter((t) => t.unit === u.id).map((t) => `<div class="list-item">
        <div class="row tight" style="flex-direction:column;gap:0"><button class="btn sm ghost icon" data-up="${t.id}" title="Move up">${icon('up', 14)}</button><button class="btn sm ghost icon" data-down="${t.id}" title="Move down">${icon('down', 14)}</button></div>
        <div class="grow"><div class="title">${esc(t.title)} ${t.builtin ? '' : '<span class="badge accent">custom</span>'}</div><div class="meta">${esc((t.keywords || []).join(', ')) || 'no keywords'}</div></div>
        <button class="btn sm ghost icon" data-edit="${t.id}" title="Edit">${icon('edit', 15)}</button>
        <button class="btn sm ghost icon" data-del="${t.id}" title="Delete">${icon('trash', 15)}</button></div>`).join('') || '<div class="empty small">No topics in this unit.</div>'}</div></div>`).join('')}
    <div class="row"><button class="btn" id="add-unit">${icon('plus', 15)} Add unit</button><span class="spacer"></span><button class="btn ghost" id="restore">Restore deleted built-in topics</button></div>`;

  el.querySelectorAll('[data-unit-title]').forEach((i) => (i.onchange = () => update((st) => { st.units.find((u) => u.id === i.dataset.unitTitle).title = i.value.trim() || 'Untitled unit'; })));
  el.querySelectorAll('[data-add-topic]').forEach((b) => (b.onclick = () => topicDialog({ unit: b.dataset.addTopic })));
  el.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => topicDialog(s.topics.find((t) => t.id === b.dataset.edit))));
  el.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    const t = s.topics.find((x) => x.id === b.dataset.del);
    if (!(await confirmDialog(`Delete <b>${esc(t.title)}</b>? Its notes and quiz history will be removed from views (answers are kept in case you restore it).`, { ok: 'Delete' }))) return;
    update((st) => { st.topics = st.topics.filter((x) => x.id !== t.id); st.tasks = st.tasks.filter((x) => x.topicId !== t.id || x.done); });
  }));
  const move = (id, dir) => update((st) => {
    const list = st.topics.filter((t) => t.unit === st.topics.find((x) => x.id === id).unit).sort((a, b) => a.order - b.order);
    const i = list.findIndex((t) => t.id === id), j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i].order, list[j].order] = [list[j].order, list[i].order];
  });
  el.querySelectorAll('[data-up]').forEach((b) => (b.onclick = () => move(b.dataset.up, -1)));
  el.querySelectorAll('[data-down]').forEach((b) => (b.onclick = () => move(b.dataset.down, 1)));
  el.querySelectorAll('[data-del-unit]').forEach((b) => (b.onclick = () => update((st) => { st.units = st.units.filter((u) => u.id !== b.dataset.delUnit); })));
  $('#add-unit', el).onclick = () => update((st) => { const colors = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s7)', 'var(--s5)', 'var(--s6)', 'var(--s4)', 'var(--s8)']; st.units.push({ id: uid('u'), title: 'New unit', color: colors[st.units.length % colors.length] }); });
  $('#restore', el).onclick = () => {
    const d = defaultState();
    const missing = d.topics.filter((t) => !s.topics.some((x) => x.id === t.id));
    if (!missing.length) return toast('All built-in topics are present');
    update((st) => { for (const t of missing) { if (!st.units.some((u) => u.id === t.unit)) st.units.push(d.units.find((u) => u.id === t.unit)); st.topics.push({ ...t, order: st.topics.length + t.order }); } });
    toast(`Restored ${missing.length} topic${missing.length > 1 ? 's' : ''}`, 'good');
  };
}

function topicDialog(t) {
  const s = store.state;
  const isNew = !t.id;
  modal({
    title: isNew ? 'Add topic' : 'Edit topic',
    body: `<label class="field"><span>Title</span><input type="text" name="title" value="${esc(t.title || '')}"></label>
      <label class="field"><span>Unit</span><select name="unit">${s.units.map((u) => `<option value="${u.id}" ${u.id === t.unit ? 'selected' : ''}>${esc(u.title)}</option>`).join('')}</select></label>
      <label class="field"><span>Filename keywords (comma separated)</span><input type="text" name="kw" value="${esc((t.keywords || []).join(', '))}" placeholder="e.g. anova, f-test"></label>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Save', kind: 'primary', onClick: (c, r) => {
        const title = r.querySelector('[name=title]').value.trim();
        if (!title) { toast('Title required', 'bad'); return false; }
        const unit = r.querySelector('[name=unit]').value;
        const keywords = r.querySelector('[name=kw]').value.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
        update((st) => {
          if (isNew) st.topics.push({ id: uid('topic'), unit, title, order: Math.max(0, ...st.topics.map((x) => x.order)) + 1, builtin: false, status: 'todo', studiedAt: null, startedAt: null, starred: false, notes: '', keywords });
          else Object.assign(st.topics.find((x) => x.id === t.id), { title, unit, keywords });
        });
      },
    }],
  });
}

function questions(el) {
  const s = store.state;
  const all = allQuestions();
  const packs = store.packs;
  el.innerHTML = `<div class="grid g2">
    <div class="card"><div class="card-head"><h3>Overview</h3></div>
      <table class="table"><tbody>
        <tr><td>Built-in questions</td><td class="num">${s.settings.showBuiltin ? BUILTIN_QUESTIONS.length : 0}</td></tr>
        <tr><td>Your questions</td><td class="num">${s.questions.filter((q) => q.source !== 'exam').length}</td></tr>
        <tr><td>Past-exam questions</td><td class="num">${s.questions.filter((q) => q.source === 'exam').length}</td></tr>
        <tr><td>From question packs</td><td class="num">${packs.reduce((a, p) => a + (p.questions?.length || 0), 0)}</td></tr>
        <tr><td>Hidden</td><td class="num">${s.hiddenQuestions.length}</td></tr>
        <tr><td><b>Active in quizzes</b></td><td class="num"><b>${all.length}</b></td></tr></tbody></table>
      <div class="stack s8" style="margin-top:12px">
        <label class="row small"><input type="checkbox" id="builtin" ${s.settings.showBuiltin ? 'checked' : ''}> Include built-in questions</label>
        ${s.hiddenQuestions.length ? `<button class="btn sm" id="unhide" style="align-self:flex-start">Restore ${s.hiddenQuestions.length} hidden question(s)</button>` : ''}
      </div></div>
    <div class="card"><div class="card-head"><h3>Question packs</h3></div>
      <p class="small muted" style="margin-top:0">Add questions in bulk — for example questions generated from your lecture slides — by uploading a <span class="mono">.json</span> question pack.</p>
      <label class="btn sm primary" style="margin-bottom:10px">${icon('upload', 14)} Upload question pack<input type="file" accept=".json,application/json" hidden id="pack-up" multiple></label>
      ${packs.length ? `<div class="list">${packs.map((p) => `<div class="list-item"><div class="grow"><div class="title">${esc(p.name)}</div><div class="meta">${esc(p.file)} · ${p.questions.length} questions ${p.error ? `<span style="color:var(--bad)">· error: ${esc(p.error)}</span>` : ''}</div></div>
        <button class="btn sm ghost icon" data-del-pack="${esc(p.file)}" title="Remove pack">${icon('trash', 15)}</button></div>`).join('')}</div>` : '<div class="empty small">No packs loaded.</div>'}
      <details style="margin-top:10px"><summary class="small">Pack format</summary><pre class="mono small" style="white-space:pre-wrap;background:var(--surface-2);padding:10px;border-radius:8px">{
  "name": "Week 5 – MLE",
  "questions": [
    { "id": "w5-1", "topic": "mle", "type": "mcq",
      "prompt": "MLE of $p$ for Bernoulli data?",
      "choices": ["$\\\\bar X$", "$1/\\\\bar X$"], "answer": 0,
      "explain": "Maximise the log-likelihood." },
    { "id": "w5-2", "topic": "mle", "type": "num",
      "prompt": "...", "answer": 2.5, "tol": 0.01 },
    { "id": "w5-3", "topic": "mle", "type": "tf", "prompt": "...", "answer": true },
    { "id": "w5-4", "topic": "mle", "type": "open", "prompt": "...", "answer": "model solution" }
  ]
}</pre><p class="small muted">Topic ids: ${topics().map((t) => `<span class="mono">${esc(t.id)}</span>`).join(', ')}</p></details>
    </div></div>`;
  $('#builtin', el).onchange = (e) => update((st) => { st.settings.showBuiltin = e.target.checked; });
  $('#unhide', el)?.addEventListener('click', () => update((st) => { st.hiddenQuestions = []; }));
  const reloadPacks = async () => { const r = await fetch('/api/packs'); if (r.ok) store.packs = await r.json(); questions(el); };
  $('#pack-up', el).onchange = async (e) => {
    for (const f of e.target.files) {
      const r = await fetch(`/api/packs?name=${encodeURIComponent(f.name)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: await f.text() });
      const j = await r.json().catch(() => ({}));
      toast(r.ok ? `Added ${f.name}` : `${f.name}: ${j.error || r.statusText}`, r.ok ? 'good' : 'bad');
    }
    reloadPacks();
  };
  el.querySelectorAll('[data-del-pack]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmDialog(`Remove the question pack <b>${esc(b.dataset.delPack)}</b>?`, { ok: 'Remove' }))) return;
    await fetch(`/api/packs/${encodeURIComponent(b.dataset.delPack)}`, { method: 'DELETE' });
    reloadPacks();
  }));
  if (!info) fetch('/api/info').then((r) => r.json()).then((j) => { info = j; if (ui.tab === 'questions' && document.body.contains(el)) questions(el); }).catch(() => {});
}

function data(el) {
  const s = store.state;
  el.innerHTML = `<div class="grid g2">
    <div class="card"><div class="card-head"><h3>${icon('download', 16)} Backup</h3></div>
      <p class="small muted" style="margin-top:0">${info?.mode === 'cloud'
        ? 'Your progress is saved automatically to your Cloudflare database, with a daily backup copy in your R2 storage. Uploaded files live in R2 too.'
        : `Your progress is saved automatically to <span class="mono">${esc(info?.dataDir || 'data')}\\state.json</span>, with a daily copy in <span class="mono">data/backups</span> (last 14 days). Uploaded files live in <span class="mono">data/materials</span>.`}</p>
      <div class="row"><button class="btn primary" id="export">${icon('download', 15)} Export progress (.json)</button>
      <label class="btn">${icon('upload', 15)} Import backup<input type="file" accept=".json" hidden id="import"></label></div></div>
    ${info?.mode === 'cloud' ? `<div class="card"><div class="card-head"><h3>${icon('external', 16)} Account</h3></div><p class="small muted" style="margin-top:0">Signed in on this device for 30 days.</p><a class="btn" href="/logout">Sign out</a></div>` : ''}
    <div class="card"><div class="card-head"><h3>${icon('alert', 16)} Reset</h3></div>
      <p class="small muted" style="margin-top:0">Clear quiz answers and scores but keep topics, notes, materials, exams and plan.</p>
      <button class="btn danger" id="reset-progress">Reset quiz progress</button>
      <div class="divider"></div>
      <p class="small muted">Start completely fresh (uploaded files stay on disk).</p>
      <button class="btn danger" id="reset-all">Reset everything</button></div></div>`;
  $('#export', el).onclick = () => {
    const blob = new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `studybuddy-backup-${todayISO()}.json`; a.click();
  };
  $('#import', el).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!j.topics || !j.settings) throw new Error('Not a StudyBuddy backup');
      if (!(await confirmDialog('Replace all current progress with this backup?', { ok: 'Import' }))) return;
      replaceState(j); toast('Backup imported', 'good');
    } catch (err) { toast(`Import failed: ${err.message}`, 'bad'); }
  };
  $('#reset-progress', el).onclick = async () => { if (await confirmDialog('Delete all quiz answers, spaced-repetition data and scores?', { ok: 'Reset' })) update((st) => { st.answers = []; st.srs = {}; st.attempts = []; }); };
  $('#reset-all', el).onclick = async () => {
    if (!(await confirmDialog('This erases topics status, notes, exams, plan and quiz history. Export a backup first if unsure.', { ok: 'Erase everything' }))) return;
    const fresh = defaultState(); fresh.materials = s.materials; replaceState(fresh); toast('Everything reset');
  };
  if (!info) fetch('/api/info').then((r) => r.json()).then((j) => { info = j; if (ui.tab === 'data' && document.body.contains(el)) data(el); }).catch(() => {});
}
