import { store } from '../store.js';
import { icon, esc, ring, pct } from '../ui.js';
import { topics, mastery, importanceTable, importanceBadge, questionsFor, hasExamData } from '../model.js';

const ui = { filter: 'all', q: '', sort: 'syllabus' };

export function render(root) {
  const s = store.state;
  const imp = importanceTable();
  const all = topics();
  const counts = { all: all.length, todo: 0, studying: 0, done: 0 };
  all.forEach((t) => counts[t.status]++);
  const match = (t) => (ui.filter === 'all' || t.status === ui.filter) && (!ui.q || t.title.toLowerCase().includes(ui.q.toLowerCase()));
  const matsFor = (id) => s.materials.filter((m) => m.topicIds.includes(id)).length;

  const card = (t) => {
    const m = mastery(t.id);
    const nq = questionsFor(t.id).length;
    const statusLabel = { todo: 'Not started', studying: 'Studying', done: 'Studied' }[t.status];
    const statusCls = { todo: '', studying: 'warn', done: 'good' }[t.status];
    return `<div class="topic-card" data-id="${t.id}">
      <span class="status-stripe status-${t.status}"></span>
      <div class="row" style="justify-content:space-between;align-items:flex-start;flex-wrap:nowrap;gap:10px">
        <div class="t-title">${esc(t.title)}</div>${ring(m, { size: 42, stroke: 4, color: m == null ? 'var(--accent)' : m >= 0.7 ? 'var(--good)' : m >= 0.4 ? 'var(--warn)' : 'var(--bad)' })}
      </div>
      <div class="t-meta">
        <span class="badge ${statusCls}">${statusLabel}</span>
        ${importanceBadge(imp[t.id])}
        ${t.starred ? `<span class="badge warn">${icon('star', 11)} Emphasised</span>` : ''}
      </div>
      <div class="t-meta faint small">${icon('file', 13)} ${matsFor(t.id)} material${matsFor(t.id) === 1 ? '' : 's'} · ${icon('quiz', 13)} ${nq} questions</div>
    </div>`;
  };

  let body = '';
  if (ui.sort === 'importance') {
    const list = all.filter(match).sort((a, b) => (imp[b.id].score ?? -1) - (imp[a.id].score ?? -1));
    body = `<div class="topic-grid">${list.map(card).join('')}</div>`;
  } else if (ui.sort === 'weakest') {
    const list = all.filter(match).sort((a, b) => (mastery(a.id) ?? -1) - (mastery(b.id) ?? -1));
    body = `<div class="topic-grid">${list.map(card).join('')}</div>`;
  } else {
    body = s.units.map((u) => {
      const list = all.filter((t) => t.unit === u.id && match(t));
      if (!list.length) return '';
      const unitAll = all.filter((t) => t.unit === u.id);
      const d = unitAll.filter((t) => t.status === 'done').length;
      return `<div class="unit-block"><div class="unit-head"><span class="dot" style="background:${u.color};width:10px;height:10px"></span><h2>${esc(u.title)}</h2>
        <span class="badge">${d}/${unitAll.length}</span><div class="bar thin" style="width:120px"><i style="width:${(d / unitAll.length) * 100}%;background:${u.color}"></i></div></div>
        <div class="topic-grid">${list.map(card).join('')}</div></div>`;
    }).join('');
    const orphans = all.filter((t) => !s.units.some((u) => u.id === t.unit) && match(t));
    if (orphans.length) body += `<div class="unit-block"><div class="unit-head"><h2>Other</h2></div><div class="topic-grid">${orphans.map(card).join('')}</div></div>`;
  }

  root.innerHTML = `
    <div class="page-head">
      <div><h1>Topics</h1><div class="sub">${counts.done} of ${counts.all} studied · overall mastery ${pct(avg(all.map((t) => mastery(t.id))))}</div></div>
      <div class="row"><a class="btn" href="#/settings?tab=syllabus">${icon('edit', 15)} Edit syllabus</a></div>
    </div>
    <div class="row" style="margin-bottom:18px">
      <div class="seg" id="f-status">
        ${['all', 'todo', 'studying', 'done'].map((k) => `<button data-k="${k}" class="${ui.filter === k ? 'on' : ''}">${{ all: 'All', todo: 'Not started', studying: 'Studying', done: 'Studied' }[k]} <span class="faint">${counts[k]}</span></button>`).join('')}
      </div>
      <input type="search" id="f-q" placeholder="Search topics…" value="${esc(ui.q)}" style="width:220px">
      <div class="spacer"></div>
      <span class="small muted">Sort</span>
      <div class="seg" id="f-sort">
        <button data-k="syllabus" class="${ui.sort === 'syllabus' ? 'on' : ''}">Syllabus</button>
        <button data-k="importance" class="${ui.sort === 'importance' ? 'on' : ''}" ${hasExamData() ? '' : 'title="Add past exams to rank by importance"'}>Exam importance</button>
        <button data-k="weakest" class="${ui.sort === 'weakest' ? 'on' : ''}">Weakest first</button>
      </div>
    </div>
    ${body || '<div class="empty">No topics match.</div>'}`;

  root.querySelectorAll('#f-status button').forEach((b) => (b.onclick = () => { ui.filter = b.dataset.k; render(root); }));
  root.querySelectorAll('#f-sort button').forEach((b) => (b.onclick = () => { ui.sort = b.dataset.k; render(root); }));
  const q = root.querySelector('#f-q');
  q.oninput = () => { ui.q = q.value; const pos = q.selectionStart; render(root); const nq = root.querySelector('#f-q'); nq.focus(); nq.setSelectionRange(pos, pos); };
  root.querySelectorAll('.topic-card').forEach((c) => (c.onclick = () => (location.hash = `#/topic/${c.dataset.id}`)));
}

function avg(vals) { const v = vals.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; }
