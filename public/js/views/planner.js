import { store, update, markActivity } from '../store.js';
import { icon, esc, modal, toast, uid, todayISO, addDays, startOfWeek, weekday, daysBetween, fmtDate, DAY_SHORT, relDay, $ } from '../ui.js';
import { topics, topicById, importanceTable, mastery, upcomingExams, nextExam, KINDS, questionsFor } from '../model.js';

const ui = { week: null };
let rootEl = null;

export function render(root, { query }) {
  rootEl = root;
  const s = store.state;
  const today = todayISO();
  if (!ui.week) ui.week = startOfWeek(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(ui.week, i));
  const ne = nextExam();
  const weekTasks = s.tasks.filter((t) => t.date >= days[0] && t.date <= days[6]);
  const doneW = weekTasks.filter((t) => t.done).length;
  const overdue = s.tasks.filter((t) => t.date < today && !t.done);

  root.innerHTML = `
    <div class="page-head">
      <div><h1>Study Planner</h1><div class="sub">${ne ? `${daysBetween(today, ne.date)} days until <b>${esc(ne.name)}</b> (${fmtDate(ne.date, { weekday: 'short', day: 'numeric', month: 'short' })})` : 'Add an exam date and generate a plan that fits your weeks.'}</div></div>
      <div class="row">
        <button class="btn" id="ics" title="Download a calendar file with reminders for Google/Outlook/Apple Calendar">${icon('download', 15)} Export to calendar</button>
        <button class="btn primary" id="gen">${icon('sparkles', 15)} ${s.tasks.some((t) => t.auto) ? 'Regenerate plan' : 'Generate study plan'}</button>
      </div>
    </div>
    ${weeksStrip(ne)}
    ${overdue.length ? `<div class="callout warn row" style="margin-bottom:14px">${icon('alert', 15)} <span>${overdue.length} unfinished task${overdue.length > 1 ? 's' : ''} from earlier days.</span><span class="spacer"></span>
      <button class="btn sm" id="move-overdue">Move them to today</button></div>` : ''}
    <div class="row" style="margin-bottom:12px">
      <button class="btn icon" id="prev" title="Previous week">${icon('left')}</button>
      <button class="btn" id="this">This week</button>
      <button class="btn icon" id="next" title="Next week">${icon('right')}</button>
      <h2 style="margin-left:6px">${fmtDate(days[0], { day: 'numeric', month: 'short' })} – ${fmtDate(days[6], { day: 'numeric', month: 'short', year: 'numeric' })}</h2>
      <span class="spacer"></span>
      ${weekTasks.length ? `<span class="small muted">${doneW}/${weekTasks.length} done</span><div class="bar good" style="width:120px"><i style="width:${(doneW / weekTasks.length) * 100}%"></i></div>` : ''}
    </div>
    <div class="week">${days.map((d) => dayCol(d, today)).join('')}</div>
    <div class="row" style="margin-top:14px;justify-content:space-between">
      <div class="legend">${Object.entries(KINDS).map(([k, v]) => `<span><span class="dot" style="background:${v.color}"></span>${v.label}</span>`).join('')}</div>
      <span class="small faint">Drag tasks between days · click a task to open its topic</span>
    </div>`;

  $('#prev', root).onclick = () => { ui.week = addDays(ui.week, -7); render(root, { query }); };
  $('#next', root).onclick = () => { ui.week = addDays(ui.week, 7); render(root, { query }); };
  $('#this', root).onclick = () => { ui.week = startOfWeek(today); render(root, { query }); };
  $('#gen', root).onclick = generateDialog;
  $('#ics', root).onclick = exportICS;
  $('#move-overdue', root)?.addEventListener('click', () => update((st) => st.tasks.forEach((t) => { if (t.date < today && !t.done) t.date = today; })));
  root.querySelectorAll('.wk').forEach((w) => (w.onclick = () => { ui.week = w.dataset.week; render(root, { query }); }));
  bindDay(root);
  if (query?.get('generate') === '1') { history.replaceState(null, '', '#/planner'); generateDialog(); }
}

function weeksStrip(ne) {
  const s = store.state;
  if (!ne && !s.tasks.length) return '';
  const today = todayISO();
  const first = startOfWeek(s.tasks.length ? s.tasks.reduce((a, t) => (t.date < a ? t.date : a), today) : today);
  const lastDate = ne ? ne.date : s.tasks.reduce((a, t) => (t.date > a ? t.date : a), today);
  const weeks = [];
  for (let w = first; w <= lastDate && weeks.length < 30; w = addDays(w, 7)) weeks.push(w);
  if (weeks.length < 2) return '';
  return `<div class="card" style="margin-bottom:16px;padding:14px 16px"><div class="row" style="justify-content:space-between;margin-bottom:8px"><b class="small">Plan overview</b><span class="small faint">each bar = one week · click to jump</span></div>
    <div class="weeks-strip">${weeks.map((w) => {
      const ts = s.tasks.filter((t) => t.date >= w && t.date <= addDays(w, 6));
      const d = ts.filter((t) => t.done).length;
      const hasExam = s.exams.some((e) => e.date >= w && e.date <= addDays(w, 6));
      return `<div class="wk ${w === ui.week ? 'cur' : ''}" data-week="${w}" title="${fmtDate(w)}: ${d}/${ts.length} tasks done"><div class="bar ${d === ts.length && ts.length ? 'good' : ''}"><i style="width:${ts.length ? (d / ts.length) * 100 : 0}%;${hasExam ? 'background:var(--bad)' : ''}"></i></div>
        <div class="lbl">${hasExam ? '🎯' : ''}${fmtDate(w, { day: 'numeric', month: 'numeric' })}</div></div>`;
    }).join('')}</div></div>`;
}

function dayCol(d, today) {
  const s = store.state;
  const tasks = s.tasks.filter((t) => t.date === d);
  const exams = s.exams.filter((e) => e.date === d);
  return `<div class="day ${d === today ? 'today' : ''} ${d < today ? 'past' : ''}" data-date="${d}">
    <div class="day-head"><b>${DAY_SHORT[weekday(d)]}</b><span class="num">${Number(d.slice(8))}</span></div>
    <div class="day-body">
      ${exams.map((e) => `<div class="exam-flag">${icon('target', 14)} ${esc(e.name)}</div>`).join('')}
      ${tasks.map((t) => {
        const k = KINDS[t.kind] || KINDS.custom;
        return `<div class="task ${t.done ? 'done' : ''}" draggable="true" data-id="${t.id}" style="--k:${k.color}">
          <input type="checkbox" ${t.done ? 'checked' : ''} data-check="${t.id}">
          <span class="t-text"><span class="t-kind">${k.label}</span>${esc(t.title.replace(/^(Study|Review|Quiz|Practice problems|Exam prep): /, ''))}</span>
          <button class="x" data-del="${t.id}" title="Remove">${icon('x', 13)}</button></div>`;
      }).join('')}
      <button class="add-task" data-add="${d}">+ Add</button>
    </div></div>`;
}

function bindDay(root) {
  root.querySelectorAll('[data-check]').forEach((cb) => {
    cb.onclick = (e) => e.stopPropagation();
    cb.onchange = () => update((s) => { const t = s.tasks.find((x) => x.id === cb.dataset.check); t.done = cb.checked; if (cb.checked) markActivity(s); });
  });
  root.querySelectorAll('[data-del]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); update((s) => { s.tasks = s.tasks.filter((t) => t.id !== b.dataset.del); }); }));
  root.querySelectorAll('.task').forEach((el) => {
    el.onclick = () => {
      const t = store.state.tasks.find((x) => x.id === el.dataset.id);
      if (!t?.topicId) return;
      location.hash = t.kind === 'quiz' || t.kind === 'review' ? `#/quiz?topic=${t.topicId}` : `#/topic/${t.topicId}`;
    };
    el.ondragstart = (e) => { e.dataTransfer.setData('text/plain', el.dataset.id); e.dataTransfer.effectAllowed = 'move'; };
  });
  root.querySelectorAll('.day').forEach((d) => {
    d.ondragover = (e) => { e.preventDefault(); d.classList.add('drop'); };
    d.ondragleave = () => d.classList.remove('drop');
    d.ondrop = (e) => { e.preventDefault(); d.classList.remove('drop'); const id = e.dataTransfer.getData('text/plain'); update((s) => { const t = s.tasks.find((x) => x.id === id); if (t) t.date = d.dataset.date; }); };
  });
  root.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => addTaskDialog(b.dataset.add)));
}

function addTaskDialog(date) {
  modal({
    title: `Add task — ${fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}`,
    body: `<label class="field"><span>Type</span><select name="kind">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></label>
      <label class="field"><span>Topic (optional)</span><select name="topic"><option value="">— none —</option>${topics().map((t) => `<option value="${t.id}">${esc(t.title)}</option>`).join('')}</select></label>
      <label class="field"><span>Title (optional)</span><input type="text" name="title" placeholder="e.g. Solve problem set 3"></label>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Add', kind: 'primary', onClick: (c, r) => {
        const kind = r.querySelector('[name=kind]').value, topicId = r.querySelector('[name=topic]').value || null;
        let title = r.querySelector('[name=title]').value.trim();
        if (!title) title = topicId ? `${KINDS[kind].label}: ${topicById(topicId).title}` : KINDS[kind].label;
        update((s) => s.tasks.push({ id: uid('t'), date, topicId, kind, title, done: false, auto: false }));
      },
    }],
  });
}

// ---------- Plan generator ----------
function generateDialog() {
  const s = store.state;
  const ps = s.planSettings;
  const exams = upcomingExams();
  const today = todayISO();
  modal({
    title: `${icon('sparkles', 18)} Generate a study plan`, size: 'wide',
    body: `<p class="muted small" style="margin-top:0">Spreads the topics you haven't studied yet over your available days in syllabus order, gives high-priority exam topics an extra practice session, adds spaced reviews, and reserves the last days before the exam for exam prep and a mock exam. Your own tasks and completed tasks are kept.</p>
      <div class="grid g2" style="gap:12px">
        <label class="field"><span>Plan towards</span><select name="exam">${exams.map((e) => `<option value="${e.id}">${esc(e.name)} — ${fmtDate(e.date)}</option>`).join('')}<option value="__custom">A custom end date…</option></select></label>
        <label class="field"><span>End date</span><input type="date" name="end" value="${exams[0]?.date || addDays(today, 42)}"></label>
        <label class="field"><span>Start date</span><input type="date" name="start" value="${today}"></label>
        <label class="field"><span>Study sessions per day</span><select name="perDay">${[1, 2, 3, 4].map((n) => `<option ${ps.perDay === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      </div>
      <div class="field"><span>Study days</span><div class="row tight" id="days">${DAY_SHORT.map((d, i) => `<span class="chip ${ps.days.includes(i) ? 'on' : ''}" data-d="${i}">${d}</span>`).join('')}</div></div>
      <label class="row small"><input type="checkbox" name="reviews" ${ps.reviews ? 'checked' : ''}> Add spaced review sessions</label>
      ${!exams.length ? `<div class="callout" style="margin-top:12px">${icon('info', 14)} Tip: add your exam on the <a href="#/exams">Exams page</a> so the plan only covers that exam's topics and shows a countdown.</div>` : ''}
      <div id="gen-preview" class="small muted" style="margin-top:12px"></div>`,
    onMount: (r) => {
      r.querySelectorAll('#days .chip').forEach((c) => (c.onclick = () => { c.classList.toggle('on'); preview(r); }));
      const ex = r.querySelector('[name=exam]');
      ex.onchange = () => { const e = exams.find((x) => x.id === ex.value); if (e) r.querySelector('[name=end]').value = e.date; preview(r); };
      r.querySelectorAll('input,select').forEach((i) => i.addEventListener('change', () => preview(r)));
      preview(r);
    },
    actions: [{ label: 'Cancel' }, {
      label: 'Create plan', kind: 'primary', onClick: (c, r) => {
        const opts = readOpts(r);
        if (!opts.days.length) { toast('Pick at least one study day', 'bad'); return false; }
        if (opts.end <= opts.start) { toast('End date must be after the start date', 'bad'); return false; }
        const res = buildPlan(opts);
        update((s) => {
          s.planSettings = { days: opts.days, perDay: opts.perDay, reviews: opts.reviews };
          s.tasks = s.tasks.filter((t) => !(t.auto && !t.done && t.date >= opts.start)).concat(res.tasks);
        });
        ui.week = startOfWeek(opts.start);
        toast(`Plan created: ${res.tasks.length} sessions${res.warning ? ' — ' + res.warning : ''}`, res.warning ? '' : 'good');
      },
    }],
  });
}

function readOpts(r) {
  const examId = r.querySelector('[name=exam]').value;
  return {
    exam: store.state.exams.find((e) => e.id === examId) || null,
    start: r.querySelector('[name=start]').value, end: r.querySelector('[name=end]').value,
    perDay: Number(r.querySelector('[name=perDay]').value),
    days: [...r.querySelectorAll('#days .chip.on')].map((c) => Number(c.dataset.d)),
    reviews: r.querySelector('[name=reviews]').checked,
  };
}
function preview(r) {
  const o = readOpts(r);
  const el = r.querySelector('#gen-preview');
  if (!o.days.length || !o.start || !o.end || o.end <= o.start) { el.textContent = ''; return; }
  const res = buildPlan(o);
  const study = res.tasks.filter((t) => t.kind === 'study').length;
  el.innerHTML = `${icon('info', 13)} ${res.slots} sessions available → <b>${study}</b> topics to study, ${res.tasks.filter((t) => t.kind === 'practice').length} practice, ${res.tasks.filter((t) => t.kind === 'review' || t.kind === 'quiz').length} review/quiz, ${res.tasks.filter((t) => t.kind === 'exam').length} exam-prep sessions.${res.warning ? ` <span style="color:var(--warn)">⚠ ${res.warning}</span>` : ''}`;
}

export function buildPlan({ exam, start, end, perDay, days, reviews }) {
  const imp = importanceTable();
  const cover = exam?.topicIds?.length ? new Set(exam.topicIds) : null;
  const inScope = topics().filter((t) => !cover || cover.has(t.id));
  const remaining = inScope.filter((t) => t.status !== 'done');
  const slots = [];
  for (let d = start; d < end; d = addDays(d, 1)) if (days.includes(weekday(d))) for (let k = 0; k < perDay; k++) slots.push(d);
  const out = [];
  let warning = '';
  if (!slots.length) return { tasks: out, slots: 0, warning: 'no study days in range' };
  const mk = (date, kind, topicId, title) => ({ id: uid('t'), date, kind, topicId, title, done: false, auto: true });

  const nFinal = slots.length >= 8 ? Math.max(2, Math.round(slots.length * 0.15)) : slots.length >= 4 ? 1 : 0;
  const main = slots.slice(0, slots.length - nFinal), fin = slots.slice(slots.length - nFinal);
  const M = main.length;

  let core = [];
  for (const t of remaining) {
    core.push({ kind: 'study', t });
    if (imp[t.id].tier === 'high' || t.starred) core.push({ kind: 'practice', t });
  }
  if (core.length > M) core = core.filter((c) => c.kind === 'study');
  if (core.length > M) warning = `${core.length} topics for ${M} sessions — consider more sessions per day`;

  const occupied = new Array(M).fill(false);
  const placeIdx = [];
  core.forEach((c, j) => {
    const i = core.length <= M ? Math.floor((j * M) / core.length) : Math.min(M - 1, Math.floor((j * M) / core.length));
    occupied[i] = true; placeIdx.push(i);
    const title = c.kind === 'study' ? `Study: ${c.t.title}` : `Practice problems: ${c.t.title}`;
    out.push(mk(main[i] || slots[0], c.kind, c.t.id, title));
  });

  // spaced reviews ~2-3 study days after each study session
  if (reviews && core.length < M) {
    core.forEach((c, j) => {
      if (c.kind !== 'study') return;
      const target = placeIdx[j] + perDay * 2 + 1;
      for (let i = target; i < M; i++) if (!occupied[i]) { occupied[i] = true; out.push(mk(main[i], 'review', c.t.id, `Review: ${c.t.title}`)); break; }
    });
  }
  // fill remaining free sessions with quizzes on already-studied or weak topics
  const quizPool = inScope.filter((t) => questionsFor(t.id).length)
    .map((t) => ({ t, w: (1 + (imp[t.id].score ?? 0) / 25) * (1.2 - (mastery(t.id) ?? 0.2)) }))
    .sort((a, b) => b.w - a.w);
  let qi = 0;
  for (let i = 0; i < M; i++) {
    if (occupied[i]) continue;
    const studiedBefore = new Set(out.filter((t) => t.kind === 'study' && t.date < main[i]).map((t) => t.topicId));
    const pool = quizPool.filter((x) => x.t.status === 'done' || studiedBefore.has(x.t.id));
    if (!pool.length) continue;
    const x = pool[qi++ % pool.length];
    out.push(mk(main[i], 'quiz', x.t.id, `Quiz: ${x.t.title}`));
  }
  // final exam-prep block
  if (fin.length) {
    const hot = inScope.slice().sort((a, b) => (imp[b.id].score ?? 0) - (imp[a.id].score ?? 0) || (mastery(a.id) ?? 0) - (mastery(b.id) ?? 0));
    fin.forEach((d, i) => {
      if (i === fin.length - 1) out.push(mk(d, 'exam', null, `Exam prep: Mock exam (exam simulation quiz)`));
      else { const t = hot[i % Math.max(1, hot.length)]; if (t) out.push(mk(d, 'exam', t.id, `Exam prep: ${t.title}`)); }
    });
  }
  return { tasks: out, slots: slots.length, warning };
}

// ---------- Calendar export (.ics) ----------
function exportICS() {
  const s = store.state;
  const today = todayISO();
  const fut = s.tasks.filter((t) => t.date >= today && !t.done);
  if (!fut.length && !s.exams.length) { toast('Nothing to export yet — generate a plan first', 'bad'); return; }
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const icsDate = (d) => d.replace(/-/g, '');
  const escI = (t) => String(t).replace(/[\\;,]/g, (m) => '\\' + m).replace(/\n/g, '\\n');
  // group tasks per day into one event with a 9:00 reminder
  const byDay = {};
  for (const t of fut) (byDay[t.date] ||= []).push(t);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//StudyBuddy//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${escI(s.settings.course || 'StudyBuddy')}`];
  for (const [d, ts] of Object.entries(byDay)) {
    lines.push('BEGIN:VEVENT', `UID:studybuddy-${d}@local`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${icsDate(d)}`, `DTEND;VALUE=DATE:${icsDate(addDays(d, 1))}`,
      `SUMMARY:${escI(`📚 Study: ${ts.length} session${ts.length > 1 ? 's' : ''}`)}`, `DESCRIPTION:${escI(ts.map((t) => `• ${t.title}`).join('\n'))}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Study reminder', 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT');
  }
  for (const e of s.exams.filter((x) => x.date >= today)) {
    lines.push('BEGIN:VEVENT', `UID:studybuddy-exam-${e.id}@local`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${icsDate(e.date)}`, `DTEND;VALUE=DATE:${icsDate(addDays(e.date, 1))}`,
      `SUMMARY:${escI(`🎯 ${e.name}`)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Exam in 3 days', 'TRIGGER:-P3D', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'studybuddy-plan.ics'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Calendar file downloaded — open it to add reminders to your calendar', 'good');
}
