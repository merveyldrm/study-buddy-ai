// Derived data: question bank, mastery, exam importance, readiness, spaced repetition, streaks.
import { store, markActivity } from './store.js';
import { TOPICS } from './data/curriculum.js';
import { BUILTIN_QUESTIONS } from './data/questions.js';
import { todayISO, addDays, daysBetween, startOfWeek } from './ui.js';

const S = () => store.state;
const CURR = Object.fromEntries(TOPICS.map((t) => [t.id, t]));

export const topics = () => S().topics.slice().sort((a, b) => a.order - b.order);
export const topicById = (id) => S().topics.find((t) => t.id === id);
export const unitById = (id) => S().units.find((u) => u.id === id);
export const curriculumFor = (id) => CURR[id] || null; // summary, formulas, tools for built-in topics
export const topicTitle = (id) => topicById(id)?.title || 'Unknown topic';
export const unitColor = (id) => unitById(id)?.color || 'var(--s1)';

// ---------- Question bank ----------
export function allQuestions() {
  const s = S();
  const ids = new Set(s.topics.map((t) => t.id));
  const hidden = new Set(s.hiddenQuestions);
  const pack = store.packs.flatMap((p) => (p.questions || []).map((q, i) => ({ source: 'pack', pack: p.name, ...q, id: q.id ? `p:${q.id}` : `p:${p.file}:${i}`, topic: q.topic || q.topicId })));
  const builtin = s.settings.showBuiltin ? BUILTIN_QUESTIONS : [];
  return [...builtin, ...pack, ...s.questions].filter((q) => ids.has(q.topic) && !hidden.has(q.id) && isValidQuestion(q));
}
function isValidQuestion(q) {
  if (!q.prompt || !q.type) return false;
  if (q.type === 'mcq') return Array.isArray(q.choices) && q.choices.length >= 2 && Number.isInteger(q.answer);
  if (q.type === 'num') return typeof q.answer === 'number';
  if (q.type === 'tf') return typeof q.answer === 'boolean';
  return q.type === 'open';
}
export const questionsFor = (topicId) => allQuestions().filter((q) => q.topic === topicId);

// ---------- Mastery ----------
// Recency-weighted accuracy over the last 15 answers on a topic, scaled by coverage of its question bank.
export function mastery(topicId) {
  const ans = S().answers.filter((a) => a.t === topicId);
  if (!ans.length) return null;
  const recent = ans.slice(-15).reverse();
  let w = 1, sw = 0, sc = 0;
  for (const a of recent) { sc += w * a.ok; sw += w; w *= 0.85; }
  const acc = sc / sw;
  const bank = questionsFor(topicId).length || 4;
  const distinct = new Set(ans.map((a) => a.q)).size;
  const coverage = Math.min(1, distinct / Math.min(4, bank));
  return acc * (0.5 + 0.5 * coverage);
}
export function lastPracticed(topicId) {
  const ans = S().answers.filter((a) => a.t === topicId);
  return ans.length ? ans[ans.length - 1].d.slice(0, 10) : null;
}
export function overallMastery() {
  const vals = S().topics.map((t) => mastery(t.id)).filter((v) => v != null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

// ---------- Exam importance ----------
// share = fraction of past-exam points on the topic; freq = fraction of past exams where it appeared.
export function importanceTable() {
  const s = S();
  const exams = s.pastExams.filter((e) => e.items?.length);
  const total = exams.reduce((acc, e) => acc + e.items.reduce((a, i) => a + (Number(i.points) || 0), 0), 0);
  const res = {};
  for (const t of s.topics) {
    let pts = 0, appear = 0;
    for (const e of exams) {
      const p = e.items.filter((i) => i.topicId === t.id).reduce((a, i) => a + (Number(i.points) || 0), 0);
      const any = e.items.some((i) => i.topicId === t.id);
      pts += p; if (any) appear++;
    }
    res[t.id] = { points: pts, share: total ? pts / total : 0, freq: exams.length ? appear / exams.length : 0, appear, exams: exams.length };
  }
  const maxShare = Math.max(0, ...Object.values(res).map((r) => r.share));
  for (const t of s.topics) {
    const r = res[t.id];
    let score = exams.length ? 100 * (0.65 * (maxShare ? r.share / maxShare : 0) + 0.35 * r.freq) : null;
    if (t.starred) score = Math.min(100, (score ?? 40) + 25);
    r.score = score == null ? null : Math.round(score);
    r.tier = score == null ? 'none' : score >= 60 ? 'high' : score >= 30 ? 'medium' : 'low';
  }
  return res;
}
export const hasExamData = () => S().pastExams.some((e) => e.items?.length);

export function importanceBadge(imp) {
  if (!imp || imp.tier === 'none') return '';
  const map = { high: ['bad', 'High priority'], medium: ['warn', 'Medium'], low: ['', 'Low'] };
  const [cls, label] = map[imp.tier];
  return `<span class="badge ${cls}" title="Exam importance score ${imp.score}/100">${label}</span>`;
}

// Weighted readiness: mastery weighted by exam importance (or equal weights without exam data).
export function readiness(topicIds) {
  const imp = importanceTable();
  const ids = topicIds || S().topics.map((t) => t.id);
  let sw = 0, sm = 0;
  for (const id of ids) {
    const w = 1 + (imp[id]?.score ?? 0) / 25;
    sw += w; sm += w * (mastery(id) ?? 0);
  }
  return sw ? sm / sw : 0;
}

// ---------- Spaced repetition (Leitner boxes) ----------
const INTERVALS = [0, 1, 3, 7, 14, 30];
export function recordAnswer(s, q, score) {
  const d = new Date().toISOString();
  s.answers.push({ q: q.id, t: q.topic, ok: score, d });
  const cur = s.srs[q.id] || { box: 0 };
  const box = score >= 1 ? Math.min(5, cur.box + 1) : score > 0 ? Math.max(1, cur.box) : 1;
  s.srs[q.id] = { box, due: addDays(todayISO(), INTERVALS[box]) };
  markActivity(s);
}
export function dueQuestions() {
  const s = S();
  const today = todayISO();
  const studied = new Set(s.topics.filter((t) => t.status !== 'todo').map((t) => t.id));
  return allQuestions().filter((q) => {
    const r = s.srs[q.id];
    if (r) return r.due <= today;
    return studied.has(q.topic) && s.topics.find((t) => t.id === q.topic)?.status === 'done';
  });
}

// ---------- Exams, streaks, time ----------
export function upcomingExams() {
  const t = todayISO();
  return S().exams.filter((e) => e.date >= t).sort((a, b) => a.date.localeCompare(b.date));
}
export const nextExam = () => upcomingExams()[0] || null;

export function streak() {
  const act = S().activity;
  let n = 0, d = todayISO();
  if (!act[d]) d = addDays(d, -1); // today not yet active doesn't break the streak
  while (act[d]) { n++; d = addDays(d, -1); }
  return n;
}
export function minutesOn(date) { return S().studyLog.filter((l) => l.date === date).reduce((a, l) => a + l.minutes, 0); }
export function minutesThisWeek() {
  const start = startOfWeek(todayISO());
  return S().studyLog.filter((l) => l.date >= start).reduce((a, l) => a + l.minutes, 0);
}

// ---------- Tasks ----------
export const tasksOn = (date) => S().tasks.filter((t) => t.date === date);
export function overdueTasks() { const t = todayISO(); return S().tasks.filter((x) => x.date < t && !x.done); }

export const KINDS = {
  study: { label: 'Study', color: 'var(--s1)' },
  quiz: { label: 'Quiz', color: 'var(--s3)' },
  review: { label: 'Review', color: 'var(--s7)' },
  practice: { label: 'Practice', color: 'var(--s2)' },
  exam: { label: 'Exam prep', color: 'var(--s8)' },
  custom: { label: 'Other', color: 'var(--text-3)' },
};

// When a topic is marked studied: schedule spaced reviews (+2 and +7 days) if not already planned.
export function scheduleReviews(s, topicId) {
  const today = todayISO();
  for (const off of [2, 7]) {
    const date = addDays(today, off);
    const exists = s.tasks.some((t) => t.topicId === topicId && t.kind === 'review' && !t.done && Math.abs(daysBetween(t.date, date)) <= 1);
    if (!exists) s.tasks.push({ id: `t_${Date.now().toString(36)}${off}`, date, topicId, kind: 'review', title: `Review: ${topicById(topicId)?.title}`, done: false, auto: true });
  }
}
