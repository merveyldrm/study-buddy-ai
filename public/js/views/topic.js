import { store, update, markActivity } from '../store.js';
import { icon, esc, md, ring, pct, fmtDate, relDay, modal, renderMath, toast, debounce, fileKind, fmtBytes } from '../ui.js';
import { topicById, unitById, curriculumFor, mastery, importanceTable, importanceBadge, questionsFor, scheduleReviews, lastPracticed } from '../model.js';
import { uploadFiles, openViewer } from './materials.js';
import { questionEditor, questionPreview } from './qeditor.js';
import { LAB_TOOLS } from './lab.js';

const ui = { tab: 'overview', preview: false };
let lastTopic = null;

export function render(root, { params }) {
  const t = topicById(params[0]);
  if (!t) { root.innerHTML = `<div class="empty">Topic not found. <a href="#/topics">Back to topics</a></div>`; return; }
  if (lastTopic !== t.id) { ui.tab = 'overview'; ui.preview = false; lastTopic = t.id; }
  const s = store.state;
  const cur = curriculumFor(t.id);
  const unit = unitById(t.unit);
  const imp = importanceTable()[t.id];
  const m = mastery(t.id);
  const qs = questionsFor(t.id);
  const mats = s.materials.filter((x) => x.topicIds.includes(t.id));
  const attempts = s.attempts.filter((a) => a.topicIds?.includes(t.id));
  const lp = lastPracticed(t.id);

  const tabs = [
    ['overview', 'book', 'Overview'],
    ['materials', 'folder', 'Materials', mats.length],
    ['notes', 'edit', 'My notes', t.notes ? '•' : ''],
    ['questions', 'quiz', 'Questions', qs.length],
    ['history', 'chart', 'Progress'],
  ];

  root.innerHTML = `
    <div class="row small muted" style="margin-bottom:10px"><a href="#/topics">${icon('left', 13)} Topics</a><span>/</span><span class="row tight"><span class="dot" style="background:${unit?.color || 'var(--s1)'}"></span>${esc(unit?.title || '')}</span></div>
    <div class="card pad-lg" style="margin-bottom:18px">
      <div class="row" style="justify-content:space-between;align-items:flex-start;gap:20px">
        <div class="stack s8" style="flex:1;min-width:260px">
          <div class="row" style="flex-wrap:nowrap;align-items:flex-start"><h1 style="flex:1">${esc(t.title)}</h1>
            <button class="star ${t.starred ? 'on' : ''}" id="star" title="Mark as emphasised by your lecturer (raises its exam priority)">${icon('star', 22)}</button></div>
          <div class="row">
            ${importanceBadge(imp)}
            ${imp.exams ? `<span class="badge">${Math.round(imp.share * 100)}% of past exam points · ${imp.appear}/${imp.exams} exams</span>` : ''}
            ${t.studiedAt ? `<span class="badge good">${icon('check', 12)} Studied ${relDay(t.studiedAt.slice(0, 10))}</span>` : ''}
            ${lp ? `<span class="badge">Last practised ${relDay(lp)}</span>` : ''}
          </div>
          <div class="row" style="margin-top:6px">
            <div class="seg" id="status">
              <button data-s="todo" class="${t.status === 'todo' ? 'on' : ''}">Not started</button>
              <button data-s="studying" class="${t.status === 'studying' ? 'on' : ''}">${icon('play', 13)} Studying</button>
              <button data-s="done" class="${t.status === 'done' ? 'on' : ''}">${icon('check', 13)} Studied</button>
            </div>
          </div>
        </div>
        <div class="row" style="gap:18px">
          <div style="text-align:center">${ring(m, { size: 84, stroke: 8, color: m == null ? 'var(--accent)' : m >= 0.7 ? 'var(--good)' : m >= 0.4 ? 'var(--warn)' : 'var(--bad)' })}<div class="small muted" style="margin-top:4px">Mastery</div></div>
          <div class="stack s8">
            <a class="btn primary" href="#/quiz?topic=${t.id}">${icon('quiz', 16)} Test me</a>
            <button class="btn" id="focus">${icon('timer', 16)} Focus 25 min</button>
          </div>
        </div>
      </div>
    </div>

    <div class="tabs">${tabs.map(([k, ic, label, b]) => `<button data-tab="${k}" class="${ui.tab === k ? 'on' : ''}">${icon(ic, 15)} ${label}${b ? ` <span class="badge">${b}</span>` : ''}</button>`).join('')}</div>
    <div id="tab-body"></div>`;

  const body = root.querySelector('#tab-body');
  const tabRender = { overview, materials, notes, questions, history }[ui.tab];
  tabRender(body, t, { cur, mats, qs, attempts });

  root.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { ui.tab = b.dataset.tab; render(root, { params }); renderMath(root); }));
  root.querySelector('#star').onclick = () => update((st) => { const x = st.topics.find((y) => y.id === t.id); x.starred = !x.starred; });
  root.querySelector('#focus').onclick = () => { window.__startTimer?.(t.id); toast('Focus timer started — see the sidebar'); if (t.status === 'todo') setStatus(t.id, 'studying'); };
  root.querySelectorAll('#status button').forEach((b) => (b.onclick = () => setStatus(t.id, b.dataset.s)));
}

function setStatus(id, status) {
  const t = topicById(id);
  if (t.status === status) return;
  update((s) => {
    const x = s.topics.find((y) => y.id === id);
    x.status = status;
    if (status === 'studying' && !x.startedAt) x.startedAt = new Date().toISOString();
    if (status === 'done') { x.studiedAt = new Date().toISOString(); scheduleReviews(s, id); }
    markActivity(s);
  });
  if (status === 'done') {
    const n = questionsFor(id).length;
    modal({
      title: '🎉 Topic studied!',
      body: `<p>Great work on <b>${esc(t.title)}</b>. The best time to test yourself is right now, while it's fresh — retrieval practice locks it into memory.</p>
        <p class="muted small">I've also added two spaced review sessions to your planner (in 2 days and in 1 week).</p>
        ${n ? '' : '<div class="callout warn">This topic has no questions yet — add some from the Questions tab or your past exams.</div>'}`,
      actions: [{ label: 'Later' }, ...(n ? [{ label: `${icon('quiz', 15)} Test me now (${Math.min(n, store.state.settings.quizLength)} questions)`, kind: 'primary', onClick: () => { location.hash = `#/quiz?topic=${id}&start=1`; } }] : [])],
    });
  }
}

// ---------- Tabs ----------
function overview(el, t, { cur, mats, qs }) {
  const tools = (cur?.tools || []).map((k) => LAB_TOOLS.find((x) => x.id === k)).filter(Boolean);
  el.innerHTML = `<div class="grid g-main">
    <div class="stack">
      <div class="card"><div class="card-head"><h2>Summary</h2></div>
        ${cur ? `<div class="prose">${md(cur.summary)}</div>` : `<p class="muted">This is one of your own topics. Write your summary in <b>My notes</b>, attach your slides under <b>Materials</b>, and add questions to test yourself.</p>`}</div>
      ${cur?.formulas?.length ? `<div class="card"><div class="card-head"><h2>${icon('sigma', 18)} Key formulas</h2><a class="btn sm ghost" href="#/formulas">Formula sheet ${icon('right', 13)}</a></div>
        <div class="stack s8">${cur.formulas.map((f) => `<div class="formula"><div class="f-name">${esc(f.name)}</div>$$${f.tex}$$</div>`).join('')}</div></div>` : ''}
    </div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>${icon('sparkles', 16)} How to study this topic</h3></div>
        <ol class="small" style="padding-left:18px;margin:0;line-height:1.9">
          <li>Set status to <b>Studying</b> and start a focus session.</li>
          <li>Work through your slides${mats.length ? ` (${mats.length} attached)` : ''} and write key points in <b>My notes</b>.</li>
          ${tools.length ? '<li>Play with the related <b>visual lab</b> tools below.</li>' : ''}
          <li>Mark it <b>Studied</b> → take the quiz (${qs.length} questions available).</li>
          <li>Come back for the scheduled <b>reviews</b>.</li>
        </ol></div>
      ${tools.length ? `<div class="card"><div class="card-head"><h3>${icon('flask', 16)} Visual lab</h3></div><div class="stack s8">
        ${tools.map((x) => `<a class="list-item clickable" href="#/lab/${x.id}" style="color:inherit;text-decoration:none;padding:8px"><span class="file-ico" style="background:${x.color};width:32px;height:32px">${icon(x.icon, 16)}</span><div class="grow"><div class="title">${esc(x.title)}</div><div class="meta">${esc(x.short)}</div></div>${icon('right', 15)}</a>`).join('')}
      </div></div>` : ''}
      <div class="card"><div class="card-head"><h3>${icon('folder', 16)} Materials</h3><button class="btn sm ghost" data-goto="materials">Manage</button></div>
        ${mats.length ? `<div class="list">${mats.slice(0, 5).map(matRow).join('')}</div>` : `<p class="muted small">No slides attached yet.</p><button class="btn sm" data-goto="materials">${icon('upload', 14)} Add slides</button>`}</div>
    </div></div>`;
  bindMatRows(el, mats);
  el.querySelectorAll('[data-goto]').forEach((b) => (b.onclick = () => document.querySelector(`[data-tab="${b.dataset.goto}"]`)?.click()));
}

const matRow = (m) => {
  const k = fileKind(m.name);
  return `<div class="list-item clickable" data-mat="${m.id}" style="padding:8px"><span class="file-ico ${k.cls}" style="width:30px;height:36px;font-size:9px">${k.label}</span>
    <div class="grow"><div class="title">${esc(m.name)}</div><div class="meta">${fmtBytes(m.size)} ${m.read ? '· ✓ read' : ''}</div></div></div>`;
};
function bindMatRows(el, mats) {
  el.querySelectorAll('[data-mat]').forEach((r) => (r.onclick = () => openViewer(mats.find((m) => m.id === r.dataset.mat))));
}

function materials(el, t, { mats }) {
  const others = store.state.materials.filter((m) => !m.topicIds.includes(t.id));
  el.innerHTML = `<div class="stack">
    <label class="dropzone" id="dz"><input type="file" multiple hidden id="file">${icon('upload', 26)}<div style="margin-top:6px"><b>Drop slides here</b> or click to upload — they'll be attached to this topic</div><div class="small faint">PDF previews in the app · PPTX/DOCX can be opened in your own app (tip: export slides to PDF)</div></label>
    <div class="card"><div class="card-head"><h3>Attached to this topic</h3>${others.length ? `<button class="btn sm" id="attach">${icon('link', 14)} Attach existing</button>` : ''}</div>
      ${mats.length ? `<div class="list">${mats.map((m) => `<div class="list-item">${matRow(m).replace('class="list-item clickable"', 'class="grow clickable row" style="padding:6px;flex-wrap:nowrap"')}
        <button class="btn sm" data-read="${m.id}">${m.read ? 'Mark unread' : 'Mark read'}</button>
        <button class="btn sm ghost icon" data-detach="${m.id}" title="Detach from topic">${icon('x', 15)}</button></div>`).join('')}</div>` : '<div class="empty">Nothing attached yet.</div>'}
    </div></div>`;
  bindMatRows(el, mats);
  const input = el.querySelector('#file'), dz = el.querySelector('#dz');
  input.onchange = () => uploadFiles(input.files, [t.id]);
  dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); };
  dz.ondragleave = () => dz.classList.remove('over');
  dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); uploadFiles(e.dataTransfer.files, [t.id]); };
  el.querySelectorAll('[data-read]').forEach((b) => (b.onclick = () => update((s) => { const m = s.materials.find((x) => x.id === b.dataset.read); m.read = !m.read; if (m.read) markActivity(s); })));
  el.querySelectorAll('[data-detach]').forEach((b) => (b.onclick = () => update((s) => { const m = s.materials.find((x) => x.id === b.dataset.detach); m.topicIds = m.topicIds.filter((x) => x !== t.id); })));
  el.querySelector('#attach')?.addEventListener('click', () => {
    modal({
      title: 'Attach materials', body: `<div class="stack s8">${others.map((m) => `<label class="row" style="flex-wrap:nowrap"><input type="checkbox" value="${m.id}"> <span>${esc(m.name)}</span></label>`).join('')}</div>`,
      actions: [{ label: 'Cancel' }, { label: 'Attach', kind: 'primary', onClick: (close, r) => { const ids = [...r.querySelectorAll('input:checked')].map((i) => i.value); update((s) => s.materials.forEach((m) => { if (ids.includes(m.id)) m.topicIds.push(t.id); })); } }],
    });
  });
}

function notes(el, t) {
  el.innerHTML = `<div class="card">
    <div class="card-head"><h3>My notes</h3><div class="row tight"><span class="small faint" id="saved"></span>
      <div class="seg"><button id="m-edit" class="${ui.preview ? '' : 'on'}">Write</button><button id="m-prev" class="${ui.preview ? 'on' : ''}">Preview</button></div></div></div>
    ${ui.preview ? `<div class="note-preview prose" id="np">${md(t.notes || 'Nothing written yet.')}</div>`
      : `<textarea id="notes" rows="18" placeholder="Summarise the slides in your own words. Math works: $\\hat\\theta = \\bar X$ or $$\\int_0^1 f(x)\\,dx = 1$$">${esc(t.notes || '')}</textarea>`}
    <p class="small faint" style="margin:8px 0 0">Tip: writing a summary in your own words is one of the most effective study techniques. Use $…$ for inline math and $$…$$ for display math.</p></div>`;
  const ta = el.querySelector('#notes');
  if (ta) {
    const saved = el.querySelector('#saved');
    const persist = debounce(() => { update((s) => { s.topics.find((x) => x.id === t.id).notes = ta.value; }, { silent: true }); saved.textContent = 'Saved'; }, 500);
    ta.oninput = () => { saved.textContent = 'Saving…'; persist(); };
  } else renderMath(el.querySelector('#np'));
  el.querySelector('#m-edit').onclick = () => { ui.preview = false; notes(el, topicById(t.id)); };
  el.querySelector('#m-prev').onclick = () => { ui.preview = true; notes(el, topicById(t.id)); };
}

function questions(el, t, { qs }) {
  const s = store.state;
  el.innerHTML = `<div class="card">
    <div class="card-head"><h3>${qs.length} questions</h3><div class="row tight">
      <button class="btn sm" id="add-q">${icon('plus', 14)} Add question</button>
      <a class="btn sm primary" href="#/quiz?topic=${t.id}">${icon('quiz', 14)} Quiz</a></div></div>
    ${qs.length ? `<div class="list">${qs.map((q) => {
      const r = s.srs[q.id];
      const hist = s.answers.filter((a) => a.q === q.id);
      const ok = hist.filter((a) => a.ok >= 1).length;
      return `<div class="list-item" style="align-items:flex-start">
        <div class="grow">${questionPreview(q)}
          <div class="row tight small faint" style="margin-top:4px"><span class="badge">${{ mcq: 'Multiple choice', tf: 'True / False', num: 'Numeric', open: 'Open / proof' }[q.type]}</span>
          ${q.source === 'exam' ? '<span class="badge bad">Past exam</span>' : q.source === 'custom' ? '<span class="badge accent">Mine</span>' : q.source === 'pack' ? `<span class="badge accent">${esc(q.pack || 'Pack')}</span>` : ''}
          ${hist.length ? `<span>${ok}/${hist.length} correct</span>` : '<span>not answered yet</span>'}${r ? `<span>· next review ${relDay(r.due)}</span>` : ''}</div></div>
        ${q.source === 'custom' || q.source === 'exam' ? `<button class="btn sm ghost icon" data-edit="${q.id}" title="Edit">${icon('edit', 15)}</button><button class="btn sm ghost icon" data-del="${q.id}" title="Delete">${icon('trash', 15)}</button>`
          : `<button class="btn sm ghost icon" data-hide="${q.id}" title="Hide this question">${icon('x', 15)}</button>`}
      </div>`;
    }).join('')}</div>` : '<div class="empty">No questions yet. Add your own, or questions from past exams.</div>'}
  </div>`;
  renderMath(el);
  el.querySelector('#add-q').onclick = () => questionEditor({ topicId: t.id });
  el.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => questionEditor({ question: s.questions.find((q) => q.id === b.dataset.edit) })));
  el.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => update((st) => { st.questions = st.questions.filter((q) => q.id !== b.dataset.del); })));
  el.querySelectorAll('[data-hide]').forEach((b) => (b.onclick = () => { update((st) => { st.hiddenQuestions.push(b.dataset.hide); }); toast('Question hidden (restore in Settings)'); }));
}

function history(el, t, { attempts }) {
  const s = store.state;
  const ans = s.answers.filter((a) => a.t === t.id);
  const mins = s.studyLog.filter((l) => l.topicId === t.id).reduce((a, l) => a + l.minutes, 0);
  el.innerHTML = `<div class="grid g3" style="margin-bottom:16px">
      <div class="card tile"><span class="label">Answers</span><span class="value">${ans.length}</span><span class="foot">${ans.filter((a) => a.ok >= 1).length} correct</span></div>
      <div class="card tile"><span class="label">Quizzes</span><span class="value">${attempts.length}</span></div>
      <div class="card tile"><span class="label">Focus time</span><span class="value">${mins}<small>min</small></span></div></div>
    <div class="card"><div class="card-head"><h3>Quiz history</h3></div>
    ${attempts.length ? `<table class="table"><thead><tr><th>Date</th><th>Mode</th><th class="num">Score</th></tr></thead><tbody>
      ${attempts.slice().reverse().map((a) => `<tr><td>${fmtDate(a.date, { day: 'numeric', month: 'short', year: 'numeric' })}</td><td>${esc(a.mode)}</td><td class="num"><b>${Math.round((a.score / a.total) * 100)}%</b> <span class="faint">(${a.score}/${a.total})</span></td></tr>`).join('')}</tbody></table>`
      : '<div class="empty">No quizzes on this topic yet.</div>'}</div>`;
}
