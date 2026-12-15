import { store, update, markActivity } from '../store.js';
import { icon, esc, ring, pct, todayISO, addDays, fmtDate, relDay, daysBetween, $ } from '../ui.js';
import {
  topics, mastery, importanceTable, hasExamData, readiness, dueQuestions, nextExam, upcomingExams,
  streak, minutesThisWeek, minutesOn, tasksOn, overdueTasks, KINDS, topicTitle, lastPracticed, overallMastery, unitColor,
} from '../model.js';
import { plot } from '../plot.js';

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Late night session' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

// Build exam-focused reminders from past-exam importance + mastery + status.
export function buildReminders(limit = 5) {
  const s = store.state;
  const imp = importanceTable();
  const out = [];
  const ne = nextExam();
  const today = todayISO();
  const covered = ne?.topicIds?.length ? new Set(ne.topicIds) : null;
  const list = topics().filter((t) => !covered || covered.has(t.id))
    .map((t) => ({ t, imp: imp[t.id], m: mastery(t.id), last: lastPracticed(t.id) }))
    .filter((x) => x.imp.tier === 'high' || x.imp.tier === 'medium' || x.t.starred)
    .sort((a, b) => (b.imp.score ?? 0) - (a.imp.score ?? 0));
  for (const x of list) {
    const share = x.imp.share ? `${Math.round(x.imp.share * 100)}% of past exam points` : x.t.starred ? 'marked as emphasised by your lecturer' : '';
    const freq = x.imp.exams ? ` · appeared in ${x.imp.appear}/${x.imp.exams} exams` : '';
    if (x.t.status === 'todo') out.push({ level: 'bad', icon: 'alert', topic: x.t, title: `${x.t.title} — not studied yet`, text: `${share}${freq}. Put it in your plan soon.`, action: 'study' });
    else if (x.m == null) out.push({ level: 'warn', icon: 'quiz', topic: x.t, title: `${x.t.title} — never tested`, text: `${share}${freq}. Take a quick quiz to check yourself.`, action: 'quiz' });
    else if (x.m < 0.7) out.push({ level: 'warn', icon: 'target', topic: x.t, title: `${x.t.title} — weak spot (${pct(x.m)} mastery)`, text: `${share}${freq}. Practise until you're above 70%.`, action: 'quiz' });
    else if (x.last && daysBetween(x.last, today) > 7) out.push({ level: 'info', icon: 'refresh', topic: x.t, title: `${x.t.title} — time for a refresh`, text: `Last practised ${daysBetween(x.last, today)} days ago. ${share}.`, action: 'quiz' });
    if (out.length >= limit) break;
  }
  return out;
}

export function render(root) {
  const s = store.state;
  const all = topics();
  const done = all.filter((t) => t.status === 'done').length;
  const studying = all.filter((t) => t.status === 'studying');
  const today = todayISO();
  const ne = nextExam();
  const due = dueQuestions();
  const ready = readiness(ne?.topicIds?.length ? ne.topicIds : undefined);
  const om = overallMastery();
  const st = streak();
  const wk = minutesThisWeek();
  const todayTasks = tasksOn(today);
  const overdue = overdueTasks();
  const reminders = buildReminders();
  const name = s.settings.name ? `, ${esc(s.settings.name)}` : '';

  root.innerHTML = `
  <div class="stack">
    <div class="hero">
      <div class="stack s8" style="gap:10px">
        <div>
          <h1>${greeting()}${name} 👋</h1>
          <div class="sub">${todayTasks.filter((t) => !t.done).length ? `You have ${todayTasks.filter((t) => !t.done).length} study task${todayTasks.filter((t) => !t.done).length > 1 ? 's' : ''} planned for today.` : 'Nothing planned for today yet — pick a topic or generate a study plan.'}</div>
        </div>
        <div class="row">
          ${ne ? `<span class="pill">${icon('target', 15)} ${esc(ne.name)} ${relDay(ne.date)} · ${fmtDate(ne.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>` : `<a class="pill" href="#/exams" style="color:#fff">${icon('plus', 15)} Add your exam date</a>`}
          ${st ? `<span class="pill">${icon('flame', 15)} ${st}-day streak</span>` : ''}
        </div>
        <div class="row" style="margin-top:4px">
          ${due.length ? `<a class="btn" href="#/quiz?mode=review">${icon('brain', 16)} Review ${due.length} due question${due.length > 1 ? 's' : ''}</a>` : `<a class="btn" href="#/quiz">${icon('quiz', 16)} Take a quiz</a>`}
          <a class="btn ghost" href="#/planner">${icon('calendar', 16)} Open planner</a>
        </div>
      </div>
      <div class="row" style="gap:18px">
        <div style="text-align:center">${ring(ready, { size: 104, stroke: 10, color: '#fff' }).replace('var(--surface-3)', 'rgba(255,255,255,.22)')}
          <div class="small" style="opacity:.9;margin-top:6px;font-weight:600">Exam readiness</div></div>
      </div>
    </div>

    <div class="grid g4">
      <div class="card tile"><span class="label">${icon('book', 15)} Topics studied</span><span class="value">${done}<small>/ ${all.length}</small></span>
        <div class="bar good thin"><i style="width:${(done / Math.max(1, all.length)) * 100}%"></i></div></div>
      <div class="card tile"><span class="label">${icon('target', 15)} Average mastery</span><span class="value">${pct(om)}</span><span class="foot">${s.answers.length} answers so far</span></div>
      <div class="card tile"><span class="label">${icon('flame', 15)} Study streak</span><span class="value">${st}<small>day${st === 1 ? '' : 's'}</small></span><span class="foot">${s.activity[today] ? 'Active today ✓' : 'Study today to keep it going'}</span></div>
      <div class="card tile"><span class="label">${icon('clock', 15)} Focus time this week</span><span class="value">${Math.floor(wk / 60)}<small>h</small> ${wk % 60}<small>m</small></span><span class="foot">Today: ${minutesOn(today)} min (goal ${s.settings.dailyGoalMin})</span></div>
    </div>

    <div class="grid g-main">
      <div class="stack">
        <div class="card">
          <div class="card-head"><h2>${icon('calendar', 18)} Today</h2><a class="btn sm ghost" href="#/planner">Planner ${icon('right', 14)}</a></div>
          ${overdue.length ? `<div class="callout warn" style="margin-bottom:10px">${icon('alert', 14)} ${overdue.length} unfinished task${overdue.length > 1 ? 's' : ''} from previous days. <a href="#/planner">Reschedule →</a></div>` : ''}
          ${todayTasks.length ? `<div class="list">${todayTasks.map(taskRow).join('')}</div>` : `<div class="empty"><div class="ico">${icon('calendar', 22)}</div>No tasks today.<div style="margin-top:10px"><a class="btn sm primary" href="#/planner?generate=1">${icon('sparkles', 14)} Generate a weekly plan</a></div></div>`}
        </div>

        <div class="card">
          <div class="card-head"><h2>${icon('book', 18)} Continue studying</h2><a class="btn sm ghost" href="#/topics">All topics ${icon('right', 14)}</a></div>
          ${studying.length ? `<div class="list">${studying.map((t) => topicRow(t)).join('')}</div>` : nextUp(all)}
        </div>

        <div class="card">
          <div class="card-head"><h2>${icon('chart', 18)} Quiz scores</h2><span class="hint">last ${Math.min(20, s.attempts.length)} quizzes</span></div>
          ${s.attempts.length ? '<div id="dash-scores"></div>' : `<div class="empty">Your quiz results will be charted here.</div>`}
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-head"><h2>${icon('alert', 18)} Exam focus</h2><a class="btn sm ghost" href="#/exams">Exams ${icon('right', 14)}</a></div>
          ${!hasExamData() && !s.topics.some((t) => t.starred) ? `
            <div class="reminder info"><div class="ico">${icon('info', 16)}</div><div class="grow"><b>Add your previous exams</b>
            <span class="muted small">Enter past exam questions with their topics and points. StudyBuddy will then remind you which topics matter most and track your readiness for them.</span>
            <div style="margin-top:8px"><a class="btn sm primary" href="#/exams">${icon('plus', 14)} Add a past exam</a></div></div></div>`
            : reminders.length ? `<div class="stack s8">${reminders.map(reminderCard).join('')}</div>`
            : `<div class="reminder good"><div class="ico">${icon('trophy', 16)}</div><div class="grow"><b>You're on top of the high-priority topics</b><span class="muted small">Keep reviewing to stay sharp.</span></div></div>`}
        </div>

        <div class="card">
          <div class="card-head"><h2>${icon('layers', 18)} Progress by unit</h2></div>
          <div class="stack s8">${s.units.map((u) => unitProgress(u)).join('')}</div>
        </div>

        <div class="card">
          <div class="card-head"><h2>${icon('clock', 18)} Focus minutes</h2><span class="hint">last 14 days</span></div>
          <div id="dash-minutes"></div>
        </div>

        ${upcomingExams().length > 1 ? `<div class="card"><div class="card-head"><h2>${icon('target', 18)} Upcoming exams</h2></div>
          <div class="list">${upcomingExams().map((e) => `<div class="list-item"><div class="grow"><div class="title">${esc(e.name)}</div><div class="meta">${fmtDate(e.date, { weekday: 'long', day: 'numeric', month: 'long' })}</div></div><span class="badge ${daysBetween(today, e.date) <= 7 ? 'bad' : 'accent'}">${relDay(e.date)}</span></div>`).join('')}</div></div>` : ''}
      </div>
    </div>
  </div>`;

  // Task checkboxes
  root.querySelectorAll('[data-task]').forEach((cb) => {
    cb.onchange = () => update((st) => { const t = st.tasks.find((x) => x.id === cb.dataset.task); if (t) { t.done = cb.checked; if (cb.checked) markActivity(st); } });
  });

  // Charts
  if (s.attempts.length) {
    const recent = s.attempts.slice(-20);
    plot($('#dash-scores', root), {
      height: 200, y: { min: 0, max: 100, format: (v) => v + '%' }, x: { min: 0.5, max: recent.length + 0.5, integer: true, label: 'Quiz #' },
      series: [
        { type: 'line', name: 'Score', color: 'var(--s1)', points: recent.map((a, i) => [i + 1, (a.score / a.total) * 100]) },
        { type: 'dots', color: 'var(--s1)', points: recent.map((a, i) => [i + 1, (a.score / a.total) * 100]) },
        { type: 'hline', y: 70, label: 'target 70%', color: 'var(--text-3)' },
      ],
      tooltip: (x) => { const a = recent[Math.round(x) - 1]; return a ? `<b>${Math.round((a.score / a.total) * 100)}%</b> (${a.score}/${a.total})<br><span class="faint">${fmtDate(a.date)} · ${esc(a.mode)}</span>` : null; },
    });
  }
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  plot($('#dash-minutes', root), {
    height: 170, x: { min: 0, max: 13, integer: true, ticks: [0, 3, 6, 9, 13], format: (v) => fmtDate(days[v] || today) },
    series: [{ type: 'bars', name: 'Minutes', color: 'var(--s1)', barWidth: 1, points: days.map((d, i) => [i, minutesOn(d)]) },
      { type: 'hline', y: s.settings.dailyGoalMin, label: 'goal', color: 'var(--text-3)', noDomain: true }],
    tooltip: (x) => days[x] ? `<b>${minutesOn(days[x])} min</b><br><span class="faint">${fmtDate(days[x], { weekday: 'short', day: 'numeric', month: 'short' })}</span>` : null,
  });
}

function taskRow(t) {
  const k = KINDS[t.kind] || KINDS.custom;
  return `<div class="list-item"><input type="checkbox" data-task="${t.id}" ${t.done ? 'checked' : ''}>
    <span class="dot" style="background:${k.color}"></span>
    <div class="grow"><div class="title" style="${t.done ? 'text-decoration:line-through;opacity:.6' : ''}">${esc(t.title)}</div><div class="meta">${k.label}</div></div>
    ${t.topicId ? `<a class="btn sm" href="#/topic/${t.topicId}">Open</a>${t.kind === 'quiz' || t.kind === 'review' ? ` <a class="btn sm primary" href="#/quiz?topic=${t.topicId}">Quiz</a>` : ''}` : ''}</div>`;
}

function topicRow(t) {
  const m = mastery(t.id);
  return `<a class="list-item clickable" href="#/topic/${t.id}" style="color:inherit;text-decoration:none;padding:10px 8px">
    <span class="dot" style="background:${unitColor(t.unit)}"></span>
    <div class="grow"><div class="title">${esc(t.title)}</div><div class="meta">Started ${t.startedAt ? relDay(t.startedAt.slice(0, 10)) : ''}</div></div>
    ${ring(m, { size: 40, stroke: 4 })}</a>`;
}

function nextUp(all) {
  const next = all.find((t) => t.status === 'todo');
  if (!next) return `<div class="empty">All topics studied — focus on reviews and exam practice! 🎓</div>`;
  return `<div class="reminder info"><div class="ico">${icon('play', 16)}</div><div class="grow"><b>Up next: ${esc(next.title)}</b>
    <span class="muted small">Open the topic, go through your slides, then mark it studied to unlock the quiz.</span>
    <div style="margin-top:8px"><a class="btn sm primary" href="#/topic/${next.id}">Start studying</a></div></div></div>`;
}

function reminderCard(r) {
  const btn = r.action === 'study' ? `<a class="btn sm" href="#/topic/${r.topic.id}">Study</a>` : `<a class="btn sm primary" href="#/quiz?topic=${r.topic.id}">Quiz me</a>`;
  return `<div class="reminder ${r.level}"><div class="ico">${icon(r.icon, 16)}</div><div class="grow"><b>${esc(r.title)}</b><span class="muted small">${esc(r.text)}</span></div>${btn}</div>`;
}

function unitProgress(u) {
  const ts = store.state.topics.filter((t) => t.unit === u.id);
  if (!ts.length) return '';
  const d = ts.filter((t) => t.status === 'done').length;
  const ms = ts.map((t) => mastery(t.id)).filter((v) => v != null);
  const avg = ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : null;
  return `<div><div class="row" style="justify-content:space-between;margin-bottom:5px"><span class="row tight" style="font-weight:600"><span class="dot" style="background:${u.color}"></span>${esc(u.title)}</span>
    <span class="small muted">${d}/${ts.length} studied · mastery ${pct(avg)}</span></div>
    <div class="bar"><i style="width:${(d / ts.length) * 100}%;background:${u.color}"></i></div></div>`;
}
