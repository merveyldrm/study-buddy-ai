import { store, update } from '../store.js';
import { icon, esc, md, ring, pct, shuffle, renderMath, evalNumber, fmtNum, todayISO, toast, $ } from '../ui.js';
import { topics, topicById, topicTitle, questionsFor, allQuestions, dueQuestions, mastery, importanceTable, recordAnswer, nextExam, hasExamData, unitColor } from '../model.js';

export const live = false;
let session = null;
let rootEl = null;
let timerHandle = null;
const setup = { mode: 'topic', topics: new Set(), count: null, timed: false };

const MODES = [
  { id: 'topic', icon: 'book', title: 'Topic quiz', text: 'Test yourself on the topics you just studied.' },
  { id: 'review', icon: 'brain', title: 'Spaced review', text: 'Questions that are due today, spaced for long-term memory.' },
  { id: 'weak', icon: 'target', title: 'Weak spots', text: 'Focus on your lowest-mastery topics.' },
  { id: 'exam', icon: 'trophy', title: 'Exam simulation', text: 'Mixed, timed, weighted by past-exam importance.' },
];

export function unmount() { clearInterval(timerHandle); }

export function render(root, { query }) {
  rootEl = root;
  clearInterval(timerHandle);
  if (query.get('topic') || query.get('mode')) session = null; // a new request replaces any unfinished quiz
  if (query.get('topic')) { setup.mode = 'topic'; setup.topics = new Set([query.get('topic')]); }
  if (query.get('mode')) setup.mode = query.get('mode');
  const autostart = query.get('start') === '1' || query.get('mode') === 'review';
  if (autostart || session?.active) {
    if (!session?.active) { const ok = startSession(); if (!ok) return renderSetup(root); }
    history.replaceState(null, '', '#/quiz');
    return renderQuestion();
  }
  renderSetup(root);
}

// ---------- Selection ----------
function priority(q) {
  const s = store.state;
  const r = s.srs[q.id];
  const hist = s.answers.filter((a) => a.q === q.id);
  let p = Math.random();
  if (!hist.length) p += 3;
  else if (hist[hist.length - 1].ok < 1) p += 2.5;
  if (r && r.due <= todayISO()) p += 1.5;
  if (q.source === 'exam') p += 1;
  return p;
}
function pick(pool, n) { return pool.map((q) => ({ q, p: priority(q) })).sort((a, b) => b.p - a.p).slice(0, n).map((x) => x.q); }

function buildQuestions() {
  const n = setup.count || store.state.settings.quizLength || 10;
  if (setup.mode === 'topic') {
    const pool = allQuestions().filter((q) => setup.topics.has(q.topic));
    return { qs: shuffle(pick(pool, n)), label: setup.topics.size === 1 ? topicTitle([...setup.topics][0]) : `${setup.topics.size} topics` };
  }
  if (setup.mode === 'review') {
    const due = dueQuestions();
    return { qs: shuffle(pick(due, n)), label: 'Spaced review' };
  }
  if (setup.mode === 'weak') {
    const ranked = topics().filter((t) => t.status !== 'todo' || mastery(t.id) != null)
      .map((t) => ({ t, m: mastery(t.id) ?? 0 })).filter((x) => questionsFor(x.t.id).length).sort((a, b) => a.m - b.m).slice(0, 3);
    const pool = ranked.flatMap((x) => questionsFor(x.t.id));
    return { qs: shuffle(pick(pool, n)), label: `Weak spots: ${ranked.map((x) => x.t.title).join(', ')}` };
  }
  // exam simulation: allocate questions to topics proportional to importance
  const imp = importanceTable();
  const ne = nextExam();
  const cover = ne?.topicIds?.length ? new Set(ne.topicIds) : null;
  const cands = topics().filter((t) => (!cover || cover.has(t.id)) && questionsFor(t.id).length);
  const w = cands.map((t) => ({ t, w: hasExamData() || t.starred ? 0.15 + (imp[t.id].score ?? 0) / 100 : 1 }));
  const chosen = [];
  const used = new Set();
  for (let k = 0; k < n * 4 && chosen.length < n; k++) {
    const total = w.reduce((a, x) => a + x.w, 0);
    let r = Math.random() * total, sel = w[0];
    for (const x of w) { r -= x.w; if (r <= 0) { sel = x; break; } }
    if (!sel) break;
    const q = pick(questionsFor(sel.t.id).filter((q) => !used.has(q.id)), 1)[0];
    if (q) { used.add(q.id); chosen.push(q); }
  }
  return { qs: chosen, label: ne ? `Exam simulation — ${ne.name}` : 'Exam simulation' };
}

function startSession() {
  const { qs, label } = buildQuestions();
  if (!qs.length) {
    toast(setup.mode === 'review' ? 'Nothing due right now — great job! Try a topic quiz.' : 'No questions available for this selection', 'bad');
    session = null;
    return false;
  }
  session = {
    active: true, mode: setup.mode, label, qs, i: 0, results: [], answered: false,
    order: qs.map((q) => (q.type === 'mcq' ? shuffle(q.choices.map((_, i) => i)) : null)),
    startedAt: Date.now(), timeLimit: setup.mode === 'exam' && setup.timed ? qs.length * 90 : 0, revealed: false,
  };
  return true;
}

// ---------- Setup screen ----------
function renderSetup(root) {
  const s = store.state;
  const due = dueQuestions().length;
  const all = topics();
  const studied = all.filter((t) => t.status !== 'todo');
  if (!setup.topics.size && studied.length) setup.topics = new Set([studied[studied.length - 1].id]);
  const n = setup.count || s.settings.quizLength || 10;
  const poolSize = setup.mode === 'topic' ? allQuestions().filter((q) => setup.topics.has(q.topic)).length : setup.mode === 'review' ? due : allQuestions().length;

  root.innerHTML = `
    <div class="page-head"><div><h1>Quiz & Review</h1><div class="sub">${allQuestions().length} questions in your bank · ${due} due for review · ${s.answers.length} answered all-time</div></div></div>
    <div class="grid g4" style="margin-bottom:18px">
      ${MODES.map((m) => `<div class="card mode-card ${setup.mode === m.id ? 'on' : ''}" data-mode="${m.id}"><div class="m-ico">${icon(m.icon, 20)}</div><h3>${m.title}${m.id === 'review' && due ? ` <span class="badge accent">${due}</span>` : ''}</h3><div class="small muted">${m.text}</div></div>`).join('')}
    </div>
    <div class="card pad-lg">
      ${setup.mode === 'topic' ? `
        <div class="card-head"><h3>Choose topics</h3><div class="row tight"><button class="btn sm ghost" id="sel-studied">Studied topics</button><button class="btn sm ghost" id="sel-none">Clear</button></div></div>
        ${s.units.map((u) => { const ts = all.filter((t) => t.unit === u.id); if (!ts.length) return ''; return `<div style="margin-bottom:12px"><div class="small muted row tight" style="margin-bottom:6px;font-weight:600"><span class="dot" style="background:${u.color}"></span>${esc(u.title)}</div>
          <div class="row tight">${ts.map((t) => `<span class="chip ${setup.topics.has(t.id) ? 'on' : ''}" data-topic="${t.id}">${t.status === 'done' ? icon('check', 12) : ''}${esc(t.title)} <span class="faint">${questionsFor(t.id).length}</span></span>`).join('')}</div></div>`; }).join('')}`
      : setup.mode === 'review' ? `<div class="row" style="gap:18px">${ring(Math.min(1, due / Math.max(1, n)), { size: 70, label: String(due) })}<div><h3>${due ? `${due} question${due > 1 ? 's' : ''} due today` : 'All caught up!'}</h3><p class="muted small" style="margin:4px 0 0">Spaced repetition brings back each question just before you'd forget it: correct answers move to longer intervals (1 → 3 → 7 → 14 → 30 days); mistakes come back tomorrow. Questions from topics you mark <b>Studied</b> enter the queue automatically.</p></div></div>`
      : setup.mode === 'weak' ? `<h3 style="margin-bottom:8px">Your weakest topics</h3>${weakList()}`
      : `<h3 style="margin-bottom:6px">Exam simulation</h3><p class="muted small">${nextExam() ? `Covers the topics of <b>${esc(nextExam().name)}</b>.` : 'Covers all topics.'} ${hasExamData() ? 'Topics that carried more points in past exams appear more often, and past-exam questions are prioritised.' : 'Add past exams on the Exams page to weight topics by importance.'}</p>
         <label class="row small"><input type="checkbox" id="timed" ${setup.timed ? 'checked' : ''}> Timed (90 seconds per question)</label>`}
      <div class="divider"></div>
      <div class="row">
        <span class="small muted">Questions</span>
        <div class="seg" id="count">${[5, 10, 15, 20].map((k) => `<button data-n="${k}" class="${n === k ? 'on' : ''}">${k}</button>`).join('')}</div>
        <span class="small faint">${poolSize} available</span>
        <div class="spacer"></div>
        <button class="btn primary lg" id="start" ${poolSize ? '' : 'disabled'}>${icon('play', 16)} Start</button>
      </div>
    </div>
    ${recentAttempts()}`;

  root.querySelectorAll('[data-mode]').forEach((c) => (c.onclick = () => { setup.mode = c.dataset.mode; renderSetup(root); }));
  root.querySelectorAll('[data-topic]').forEach((c) => (c.onclick = () => { const id = c.dataset.topic; setup.topics.has(id) ? setup.topics.delete(id) : setup.topics.add(id); renderSetup(root); }));
  root.querySelectorAll('#count button').forEach((b) => (b.onclick = () => { setup.count = Number(b.dataset.n); renderSetup(root); }));
  $('#sel-studied', root)?.addEventListener('click', () => { setup.topics = new Set(studied.map((t) => t.id)); renderSetup(root); });
  $('#sel-none', root)?.addEventListener('click', () => { setup.topics = new Set(); renderSetup(root); });
  $('#timed', root)?.addEventListener('change', (e) => { setup.timed = e.target.checked; });
  $('#start', root).onclick = () => { if (startSession()) renderQuestion(); };
  renderMath(root);
}

function weakList() {
  const ranked = topics().filter((t) => mastery(t.id) != null || t.status !== 'todo').map((t) => ({ t, m: mastery(t.id) })).sort((a, b) => (a.m ?? 0) - (b.m ?? 0)).slice(0, 3);
  if (!ranked.length) return '<p class="muted small">Study a topic and take a quiz first — then your weak spots will show up here.</p>';
  return `<div class="list">${ranked.map((x) => `<div class="list-item"><span class="dot" style="background:${unitColor(x.t.unit)}"></span><div class="grow"><div class="title">${esc(x.t.title)}</div></div>${ring(x.m, { size: 38, stroke: 4 })}</div>`).join('')}</div>`;
}

function recentAttempts() {
  const a = store.state.attempts.slice(-6).reverse();
  if (!a.length) return '';
  return `<div class="card" style="margin-top:16px"><div class="card-head"><h3>Recent quizzes</h3></div><table class="table"><tbody>
    ${a.map((x) => `<tr><td>${new Date(x.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</td><td>${esc(x.label || x.mode)}</td><td class="num"><b>${Math.round((x.score / x.total) * 100)}%</b> <span class="faint">${fmtNum(x.score, 1)}/${x.total}</span></td></tr>`).join('')}</tbody></table></div>`;
}

// ---------- Question screen ----------
function renderQuestion() {
  const root = rootEl;
  const ss = session;
  if (ss.i >= ss.qs.length) return renderResults();
  const q = ss.qs[ss.i];
  const res = ss.results[ss.i];
  const t = topicById(q.topic);
  const diff = q.difficulty || 1;

  let input = '';
  if (q.type === 'mcq') {
    input = `<div class="choices">${ss.order[ss.i].map((ci, k) => {
      let cls = '';
      if (res) { if (ci === q.answer) cls = 'correct'; else if (res.given === ci) cls = 'wrong'; }
      return `<button class="choice ${cls}" data-c="${ci}" ${res ? 'disabled' : ''}><span class="key">${k + 1}</span><span>${md(q.choices[ci])}</span></button>`;
    }).join('')}</div>`;
  } else if (q.type === 'tf') {
    input = `<div class="choices" style="flex-direction:row">${[true, false].map((v, k) => {
      let cls = '';
      if (res) { if (v === q.answer) cls = 'correct'; else if (res.given === v) cls = 'wrong'; }
      return `<button class="choice ${cls}" data-tf="${v}" ${res ? 'disabled' : ''} style="justify-content:center"><span class="key">${v ? 'T' : 'F'}</span>${v ? 'True' : 'False'}</button>`;
    }).join('')}</div>`;
  } else if (q.type === 'num') {
    input = `<div class="row" style="flex-wrap:nowrap"><input type="text" id="num" placeholder="Your answer (e.g. 0.25, 1/4, sqrt(2)/2)" style="flex:1;font-size:16px;padding:11px 14px" ${res ? `disabled value="${esc(res.raw)}"` : ''}>
      ${res ? '' : `<button class="btn primary lg" id="submit">Check</button>`}</div>`;
  } else {
    input = `<textarea id="open" rows="5" placeholder="Write your answer / proof sketch here (optional), then reveal the model answer." ${res ? 'disabled' : ''}>${esc(ss.draft || '')}</textarea>
      ${ss.revealed || res ? `<div class="feedback neutral"><h3>${icon('book', 16)} Model answer</h3><div class="prose">${md(q.answer)}</div></div>
        ${res ? '' : `<div class="row" style="margin-top:12px"><span class="small muted">How did you do?</span><button class="btn" data-self="0">${icon('x', 15)} Missed it</button><button class="btn" data-self="0.5">Partly</button><button class="btn primary" data-self="1">${icon('check', 15)} Got it</button></div>`}`
      : `<div class="row" style="margin-top:12px"><button class="btn primary" id="reveal">${icon('eye', 15)} Reveal model answer</button></div>`}`;
  }

  let feedback = '';
  if (res) {
    const ok = res.score >= 1, partial = res.score > 0 && res.score < 1;
    let correctText = '';
    if (q.type === 'num') correctText = `Correct answer: <b>${fmtNum(q.answer, 4)}</b>`;
    if (q.type === 'tf') correctText = `The statement is <b>${q.answer ? 'true' : 'false'}</b>.`;
    feedback = q.type === 'open' && !q.explain ? '' : `<div class="feedback ${ok ? 'ok' : partial ? 'neutral' : 'no'}">
      <h3>${ok ? `${icon('check', 18)} Correct!` : partial ? 'Partly correct' : `${icon('x', 18)} Not quite`}</h3>
      ${!ok && correctText ? `<p>${correctText}</p>` : ''}${q.explain ? `<div class="prose" style="font-size:14.5px">${md(q.explain)}</div>` : ''}</div>`;
  }

  const elapsed = (Date.now() - ss.startedAt) / 1000;
  root.innerHTML = `<div class="quiz-wrap">
    <div class="quiz-progress">
      <button class="btn sm ghost" id="quit">${icon('x', 15)} End</button>
      <div class="bar"><i style="width:${(ss.i / ss.qs.length) * 100}%"></i></div>
      <span class="small muted nowrap">${ss.i + 1} / ${ss.qs.length}</span>
      ${ss.timeLimit ? `<span class="badge ${ss.timeLimit - elapsed < 60 ? 'bad' : 'accent'}" id="clock">${icon('clock', 12)} ${fmtClock(ss.timeLimit - elapsed)}</span>` : ''}
    </div>
    <div class="card q-card">
      <div class="row tight"><a class="badge" href="#/topic/${q.topic}" style="text-decoration:none"><span class="dot" style="background:${unitColor(t?.unit)}"></span>${esc(t?.title || '')}</a>
        ${q.source === 'exam' ? '<span class="badge bad">Past exam</span>' : ''}<span class="badge" title="Difficulty">${'●'.repeat(diff)}${'○'.repeat(3 - diff)}</span>
        <span class="spacer"></span>${ss.label !== t?.title ? `<span class="small faint">${esc(ss.label)}</span>` : ''}</div>
      <div class="q-prompt">${md(q.prompt)}</div>
      ${input}
      ${feedback}
      ${res ? `<div class="row" style="margin-top:18px;justify-content:flex-end"><span class="small faint">Press <span class="kbd">Enter</span></span><button class="btn primary lg" id="next">${ss.i + 1 < ss.qs.length ? `Next ${icon('right', 16)}` : `See results ${icon('trophy', 16)}`}</button></div>` : ''}
    </div>
    <p class="small faint" style="text-align:center;margin-top:12px">Keyboard: <span class="kbd">1</span>–<span class="kbd">${q.type === 'mcq' ? q.choices.length : 4}</span> to answer${q.type === 'tf' ? ', <span class="kbd">T</span>/<span class="kbd">F</span>' : ''}, <span class="kbd">Enter</span> to continue</p>
  </div>`;
  renderMath(root);

  root.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => answer(Number(b.dataset.c) === q.answer ? 1 : 0, Number(b.dataset.c))));
  root.querySelectorAll('[data-tf]').forEach((b) => (b.onclick = () => answer((b.dataset.tf === 'true') === q.answer ? 1 : 0, b.dataset.tf === 'true')));
  const numEl = $('#num', root);
  if (numEl && !res) {
    numEl.focus();
    const submit = () => {
      const v = evalNumber(numEl.value);
      if (!isFinite(v)) { toast('Enter a number or simple expression like 3/8', 'bad'); return; }
      const tol = q.tol ?? Math.max(Math.abs(q.answer) * 0.01, 1e-3);
      answer(Math.abs(v - q.answer) <= tol + 1e-12 ? 1 : 0, v, numEl.value);
    };
    $('#submit', root).onclick = submit;
    numEl.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); submit(); } };
  }
  const openEl = $('#open', root);
  if (openEl) openEl.oninput = () => (ss.draft = openEl.value);
  $('#reveal', root)?.addEventListener('click', () => { ss.revealed = true; renderQuestion(); });
  root.querySelectorAll('[data-self]').forEach((b) => (b.onclick = () => answer(Number(b.dataset.self), ss.draft || '')));
  $('#next', root)?.addEventListener('click', next);
  $('#quit', root).onclick = () => { if (ss.results.filter(Boolean).length) renderResults(); else { session = null; renderSetup(root); } };
  document.onkeydown = keyHandler;

  if (ss.timeLimit) {
    clearInterval(timerHandle);
    timerHandle = setInterval(() => {
      const left = ss.timeLimit - (Date.now() - ss.startedAt) / 1000;
      const c = document.getElementById('clock');
      if (c) { c.innerHTML = `${icon('clock', 12)} ${fmtClock(left)}`; c.className = `badge ${left < 60 ? 'bad' : 'accent'}`; }
      if (left <= 0) { clearInterval(timerHandle); toast("Time's up!", 'bad'); renderResults(); }
    }, 1000);
  }
}

const fmtClock = (sec) => { const s = Math.max(0, Math.round(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function keyHandler(e) {
  if (!session?.active || !document.body.contains(rootEl) || !location.hash.startsWith('#/quiz')) { document.onkeydown = null; return; }
  if (e.target.tagName === 'TEXTAREA' || (e.target.tagName === 'INPUT' && e.key !== 'Enter')) return;
  const q = session.qs[session.i];
  const res = session.results[session.i];
  if (e.key === 'Enter' && res) { e.preventDefault(); next(); return; }
  if (res || !q) return;
  if (q.type === 'mcq' && /^[1-9]$/.test(e.key)) { const k = Number(e.key) - 1; const ci = session.order[session.i][k]; if (ci != null) answer(ci === q.answer ? 1 : 0, ci); }
  if (q.type === 'tf') { const k = e.key.toLowerCase(); if (k === 't' || k === '1') answer(q.answer === true ? 1 : 0, true); if (k === 'f' || k === '2') answer(q.answer === false ? 1 : 0, false); }
}

function answer(score, given, raw) {
  const ss = session;
  if (ss.results[ss.i]) return;
  const q = ss.qs[ss.i];
  ss.results[ss.i] = { score, given, raw: raw ?? String(given) };
  update((s) => recordAnswer(s, q, score), { silent: true });
  renderQuestion();
}
function next() { session.i++; session.revealed = false; session.draft = ''; renderQuestion(); }

// ---------- Results ----------
function renderResults() {
  clearInterval(timerHandle);
  document.onkeydown = null;
  const ss = session;
  ss.active = false;
  const answered = ss.results.map((r, i) => ({ r, q: ss.qs[i] })).filter((x) => x.r);
  const total = answered.length;
  const score = answered.reduce((a, x) => a + x.r.score, 0);
  const frac = total ? score / total : 0;
  const topicIds = [...new Set(answered.map((x) => x.q.topic))];
  if (total && !ss.saved) {
    ss.saved = true;
    update((s) => { s.attempts.push({ id: `a_${Date.now()}`, date: new Date().toISOString(), mode: { topic: 'Topic quiz', review: 'Spaced review', weak: 'Weak spots', exam: 'Exam simulation' }[ss.mode], label: ss.label, topicIds, score, total }); }, { silent: true });
  }
  const byTopic = topicIds.map((id) => { const xs = answered.filter((x) => x.q.topic === id); return { id, n: xs.length, s: xs.reduce((a, x) => a + x.r.score, 0), m: mastery(id) }; });
  const missed = answered.filter((x) => x.r.score < 1);
  const msg = frac >= 0.9 ? 'Outstanding! 🏆' : frac >= 0.7 ? 'Solid work! 💪' : frac >= 0.5 ? 'Getting there — review the misses below.' : "This topic needs another pass — that's what quizzes are for.";

  rootEl.innerHTML = `<div class="quiz-wrap stack">
    <div class="card pad-lg" style="text-align:center">
      <div style="margin:0 auto 10px">${ring(frac, { size: 130, stroke: 12, color: frac >= 0.7 ? 'var(--good)' : frac >= 0.5 ? 'var(--warn)' : 'var(--bad)' })}</div>
      <h1>${msg}</h1>
      <p class="muted" style="margin-top:6px">You scored <b>${fmtNum(score, 1)}</b> out of <b>${total}</b> · ${esc(ss.label)}</p>
      <div class="row" style="justify-content:center;margin-top:12px">
        ${missed.length ? `<button class="btn primary" id="retry">${icon('refresh', 15)} Retry ${missed.length} missed</button>` : ''}
        <button class="btn" id="again">${icon('quiz', 15)} New quiz</button>
        <a class="btn" href="#/dashboard">${icon('home', 15)} Dashboard</a>
      </div>
    </div>
    <div class="card"><div class="card-head"><h3>By topic</h3><span class="hint">mastery is updated after every answer</span></div>
      <table class="table"><thead><tr><th>Topic</th><th class="num">This quiz</th><th class="num">Mastery now</th><th></th></tr></thead><tbody>
      ${byTopic.map((b) => `<tr><td><a href="#/topic/${b.id}">${esc(topicTitle(b.id))}</a></td><td class="num">${fmtNum(b.s, 1)}/${b.n}</td><td class="num"><b>${pct(b.m)}</b></td>
        <td style="width:140px"><div class="bar thin"><i style="width:${(b.m || 0) * 100}%;background:${(b.m || 0) >= 0.7 ? 'var(--good)' : (b.m || 0) >= 0.4 ? 'var(--warn)' : 'var(--bad)'}"></i></div></td></tr>`).join('')}
      </tbody></table></div>
    ${missed.length ? `<div class="card"><div class="card-head"><h3>Review your mistakes</h3><span class="hint">they'll come back in your spaced review tomorrow</span></div>
      <div class="stack">${missed.map(({ q, r }) => `<div class="reminder ${r.score > 0 ? 'warn' : 'bad'}"><div class="ico">${icon(r.score > 0 ? 'alert' : 'x', 15)}</div><div class="grow">
        <div class="prose" style="font-size:14.5px">${md(q.prompt)}</div>
        <div class="small" style="margin-top:6px"><span style="font-weight:700">Answer:</span> ${q.type === 'mcq' ? md(q.choices[q.answer]) : q.type === 'tf' ? (q.answer ? 'True' : 'False') : q.type === 'num' ? fmtNum(q.answer, 4) : md(q.answer)}
        ${q.type !== 'open' ? ` <span class="faint">· yours: ${q.type === 'mcq' ? md(q.choices[r.given] ?? '—') : q.type === 'tf' ? (r.given ? 'True' : 'False') : esc(r.raw)}</span>` : ''}</div>
        ${q.explain ? `<div class="small muted" style="margin-top:4px">${md(q.explain)}</div>` : ''}</div></div>`).join('')}</div></div>` : ''}
  </div>`;
  renderMath(rootEl);
  $('#again', rootEl).onclick = () => { session = null; renderSetup(rootEl); };
  $('#retry', rootEl)?.addEventListener('click', () => {
    const qs = shuffle(missed.map((x) => x.q));
    session = { active: true, mode: ss.mode, label: 'Retry missed', qs, i: 0, results: [], order: qs.map((q) => (q.type === 'mcq' ? shuffle(q.choices.map((_, i) => i)) : null)), startedAt: Date.now(), timeLimit: 0 };
    renderQuestion();
  });
  // refresh nav badge (due count) without re-rendering this view
  window.dispatchEvent(new Event('studybuddy-nav'));
}
