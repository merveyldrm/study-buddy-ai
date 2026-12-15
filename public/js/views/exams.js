import { store, update } from '../store.js';
import { icon, esc, modal, toast, uid, todayISO, fmtDate, relDay, daysBetween, pct, confirmDialog, $ } from '../ui.js';
import { topics, topicTitle, importanceTable, hasExamData, mastery, readiness, unitColor, questionsFor } from '../model.js';
import { plot } from '../plot.js';
import { uploadFiles, openViewer } from './materials.js';
import { questionEditor } from './qeditor.js';

export function render(root) {
  const s = store.state;
  const today = todayISO();
  const upcoming = s.exams.slice().sort((a, b) => a.date.localeCompare(b.date));
  const imp = importanceTable();
  const ranked = topics().map((t) => ({ t, ...imp[t.id], m: mastery(t.id) })).filter((x) => x.points > 0 || x.t.starred).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const maxShare = Math.max(0.0001, ...ranked.map((x) => x.share));

  root.innerHTML = `
    <div class="page-head"><div><h1>Exams</h1><div class="sub">Plan for upcoming exams and learn from previous ones — topics that carried more points get flagged as high priority everywhere in the app.</div></div></div>
    <div class="grid g2" style="margin-bottom:16px">
      <div class="card">
        <div class="card-head"><h2>${icon('target', 18)} Upcoming exams</h2><button class="btn sm primary" id="add-up">${icon('plus', 14)} Add exam</button></div>
        ${upcoming.length ? `<div class="list">${upcoming.map((e) => {
          const past = e.date < today;
          const n = daysBetween(today, e.date);
          const ids = e.topicIds?.length ? e.topicIds : s.topics.map((t) => t.id);
          const r = readiness(ids);
          return `<div class="list-item" style="${past ? 'opacity:.55' : ''}">
            <div style="text-align:center;min-width:54px"><div style="font-size:22px;font-weight:800;line-height:1">${past ? '✓' : n}</div><div class="small faint">${past ? 'done' : n === 1 ? 'day' : 'days'}</div></div>
            <div class="grow"><div class="title">${esc(e.name)}</div><div class="meta">${fmtDate(e.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${e.topicIds?.length ? `${e.topicIds.length} topics` : 'all topics'}</div>
              ${past ? '' : `<div class="row tight" style="margin-top:6px"><div class="bar thin" style="width:140px"><i style="width:${r * 100}%"></i></div><span class="small muted">readiness ${pct(r)}</span></div>`}</div>
            <button class="btn sm ghost icon" data-edit-up="${e.id}" title="Edit">${icon('edit', 15)}</button>
            <button class="btn sm ghost icon" data-del-up="${e.id}" title="Delete">${icon('trash', 15)}</button></div>`;
        }).join('')}</div>` : `<div class="empty"><div class="ico">${icon('calendar', 22)}</div>Add your midterm/final dates to get a countdown, readiness score and a study plan that fits.</div>`}
      </div>

      <div class="card">
        <div class="card-head"><h2>${icon('file', 18)} Previous exams</h2><button class="btn sm primary" id="add-past">${icon('plus', 14)} Add past exam</button></div>
        ${s.pastExams.length ? `<div class="list">${s.pastExams.map((e) => {
          const pts = e.items.reduce((a, i) => a + (Number(i.points) || 0), 0);
          const mat = s.materials.find((m) => m.id === e.materialId);
          return `<div class="list-item"><span class="file-ico ft-pdf" style="width:34px;height:40px">${icon('file', 16)}</span>
            <div class="grow"><div class="title">${esc(e.name)}</div><div class="meta">${e.items.length} questions · ${pts} points · ${new Set(e.items.map((i) => i.topicId)).size} topics${mat ? ' · <a href="#" data-open="' + mat.id + '">open file</a>' : ''}</div></div>
            <button class="btn sm ghost icon" data-edit-past="${e.id}" title="Edit">${icon('edit', 15)}</button>
            <button class="btn sm ghost icon" data-del-past="${e.id}" title="Delete">${icon('trash', 15)}</button></div>`;
        }).join('')}</div>` : `<div class="empty"><div class="ico">${icon('file', 22)}</div>Enter past exam papers: for each question, pick its topic and points. That's all StudyBuddy needs to tell you what's important.</div>`}
      </div>
    </div>

    ${ranked.length ? `
    <div class="grid g-main">
      <div class="card">
        <div class="card-head"><h2>${icon('chart', 18)} What the exams focus on</h2><span class="hint">share of all past-exam points</span></div>
        <div class="table-wrap"><table class="table"><thead><tr><th>Topic</th><th style="width:34%">Share of points</th><th class="num">Exams</th><th class="num">Your mastery</th><th></th></tr></thead><tbody>
        ${ranked.map((x) => `<tr>
          <td><a href="#/topic/${x.t.id}" class="row tight" style="flex-wrap:nowrap"><span class="dot" style="background:${unitColor(x.t.unit)}"></span>${esc(x.t.title)}${x.t.starred ? ` <span title="Emphasised by lecturer" style="color:#e9a400">${icon('star', 12)}</span>` : ''}</a></td>
          <td><div class="row tight" style="flex-wrap:nowrap"><div class="bar" style="flex:1"><i style="width:${(x.share / maxShare) * 100}%;background:${x.tier === 'high' ? 'var(--bad)' : x.tier === 'medium' ? 'var(--warn)' : 'var(--s1)'}"></i></div><span class="small mono" style="width:38px;text-align:right">${Math.round(x.share * 100)}%</span></div></td>
          <td class="num">${x.appear}/${x.exams}</td>
          <td class="num"><b style="color:${x.m == null ? 'var(--text-3)' : x.m >= 0.7 ? 'var(--good)' : x.m >= 0.4 ? 'var(--warn)' : 'var(--bad)'}">${pct(x.m)}</b></td>
          <td><a class="btn sm" href="#/quiz?topic=${x.t.id}">Quiz</a></td></tr>`).join('')}
        </tbody></table></div>
      </div>
      <div class="card">
        <div class="card-head"><h2>${icon('target', 18)} Priority map</h2></div>
        <p class="small muted" style="margin-top:-6px">Each dot is a topic. Top-left = <b style="color:var(--bad)">important but weak</b> → study these first.</p>
        <div id="pmap"></div>
      </div>
    </div>` : hasExamData() ? '' : `<div class="callout">${icon('info', 14)} Tip: you can also mark topics your lecturer emphasised with the ★ on each topic page — they'll be treated as high priority too.</div>`}`;

  // bindings
  $('#add-up', root).onclick = () => upcomingDialog();
  $('#add-past', root).onclick = () => pastDialog();
  root.querySelectorAll('[data-edit-up]').forEach((b) => (b.onclick = () => upcomingDialog(s.exams.find((e) => e.id === b.dataset.editUp))));
  root.querySelectorAll('[data-del-up]').forEach((b) => (b.onclick = async () => { if (await confirmDialog('Delete this exam?', { ok: 'Delete' })) update((st) => { st.exams = st.exams.filter((e) => e.id !== b.dataset.delUp); }); }));
  root.querySelectorAll('[data-edit-past]').forEach((b) => (b.onclick = () => pastDialog(s.pastExams.find((e) => e.id === b.dataset.editPast))));
  root.querySelectorAll('[data-del-past]').forEach((b) => (b.onclick = async () => { if (await confirmDialog('Delete this past exam and its topic analysis?', { ok: 'Delete' })) update((st) => { st.pastExams = st.pastExams.filter((e) => e.id !== b.dataset.delPast); }); }));
  root.querySelectorAll('[data-open]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); openViewer(s.materials.find((m) => m.id === a.dataset.open)); }));

  if (ranked.length) {
    const pts = ranked.map((x) => ({ x: x.m ?? 0, y: x.score ?? 0, t: x.t, tested: x.m != null }));
    plot($('#pmap', root), {
      height: 300, x: { min: -0.04, max: 1.04, ticks: [0, 0.2, 0.4, 0.6, 0.8, 1], label: 'Your mastery', format: (v) => Math.round(v * 100) + '%' }, y: { min: 0, max: 105, ticks: [0, 20, 40, 60, 80, 100], label: 'Exam importance' },
      series: [
        { type: 'area', points: [[0, 50], [0.7, 50]], base: 100, color: 'var(--bad)', opacity: 0.07 },
        { type: 'vline', x: 0.7, label: 'target', color: 'var(--text-3)' },
        { type: 'hline', y: 50, color: 'var(--text-3)' },
        { type: 'dots', r: 7, color: 'var(--s1)', points: pts.map((p) => [p.x, p.y, p.y >= 50 && p.x < 0.7 ? 'var(--s8)' : p.tested ? 'var(--s1)' : 'var(--text-3)']) },
      ],
      annotations: [{ x: 0.3, y: 92, text: 'Focus here' }],
      crosshair: false,
      tooltip: (x, y) => {
        let best = null, bd = Infinity;
        for (const p of pts) { const d = ((p.x - x) * 100) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = p; } }
        return best && bd < 120 ? `<b>${esc(best.t.title)}</b><br>Importance ${Math.round(best.y)} · mastery ${best.tested ? pct(best.x) : 'not tested'}` : null;
      },
    });
  }
}

// ---------- Upcoming exam dialog ----------
function upcomingDialog(exam) {
  const e = exam || { id: uid('ex'), name: '', date: '', topicIds: [] };
  const s = store.state;
  modal({
    title: exam ? 'Edit exam' : 'Add upcoming exam', size: 'wide',
    body: `<div class="grid g2" style="gap:12px"><label class="field"><span>Name</span><input type="text" name="name" value="${esc(e.name)}" placeholder="e.g. Midterm"></label>
      <label class="field"><span>Date</span><input type="date" name="date" value="${e.date}"></label></div>
      <div class="field"><span>Topics covered <span class="faint">(none selected = all topics)</span></span>
      ${s.units.map((u) => `<div style="margin-bottom:8px"><div class="row tight small" style="margin-bottom:4px"><b>${esc(u.title)}</b><button class="btn sm ghost" data-unit="${u.id}">toggle all</button></div>
        <div class="row tight">${topics().filter((t) => t.unit === u.id).map((t) => `<span class="chip ${e.topicIds.includes(t.id) ? 'on' : ''}" data-id="${t.id}" data-u="${u.id}">${esc(t.title)}</span>`).join('')}</div></div>`).join('')}</div>`,
    onMount: (r) => {
      r.querySelectorAll('.chip').forEach((c) => (c.onclick = () => c.classList.toggle('on')));
      r.querySelectorAll('[data-unit]').forEach((b) => (b.onclick = () => { const cs = [...r.querySelectorAll(`.chip[data-u="${b.dataset.unit}"]`)]; const on = !cs.every((c) => c.classList.contains('on')); cs.forEach((c) => c.classList.toggle('on', on)); }));
    },
    actions: [{ label: 'Cancel' }, {
      label: 'Save', kind: 'primary', onClick: (c, r) => {
        const name = r.querySelector('[name=name]').value.trim(), date = r.querySelector('[name=date]').value;
        if (!name || !date) { toast('Name and date are required', 'bad'); return false; }
        const topicIds = [...r.querySelectorAll('.chip.on')].map((x) => x.dataset.id);
        update((st) => { const i = st.exams.findIndex((x) => x.id === e.id); const v = { ...e, name, date, topicIds }; if (i >= 0) st.exams[i] = v; else st.exams.push(v); });
        toast('Exam saved', 'good');
      },
    }],
  });
}

// ---------- Past exam dialog ----------
function pastDialog(exam) {
  const s = store.state;
  const e = exam ? JSON.parse(JSON.stringify(exam)) : { id: uid('pe'), name: '', materialId: null, items: [{ id: uid('i'), label: 'Q1', topicId: '', points: 10 }] };
  const topicOpts = (sel) => `<option value="">— topic —</option>` + s.units.map((u) => `<optgroup label="${esc(u.title)}">${topics().filter((t) => t.unit === u.id).map((t) => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}</optgroup>`).join('');
  const itemsHTML = () => e.items.map((it, i) => `<tr data-i="${i}">
      <td><input type="text" data-f="label" value="${esc(it.label)}" style="width:70px"></td>
      <td><select data-f="topicId" style="width:100%">${topicOpts(it.topicId)}</select></td>
      <td><input type="number" data-f="points" value="${it.points}" min="0" step="0.5" style="width:80px"></td>
      <td class="nowrap"><button class="btn sm ghost icon" data-q="${i}" title="Also add this question's text to your question bank">${icon('plus', 14)}</button><button class="btn sm ghost icon" data-rm="${i}" title="Remove row">${icon('x', 14)}</button></td></tr>`).join('');
  const exMats = s.materials.slice().sort((a, b) => (b.kind === 'exam') - (a.kind === 'exam'));

  const { root } = modal({
    title: exam ? 'Edit past exam' : 'Add a past exam', size: 'wide',
    body: `<div class="grid g2" style="gap:12px">
        <label class="field"><span>Exam name</span><input type="text" name="name" value="${esc(e.name)}" placeholder="e.g. Midterm 2024"></label>
        <label class="field"><span>Exam paper (optional)</span><div class="row tight" style="flex-wrap:nowrap"><select name="mat" style="flex:1"><option value="">— none —</option>${exMats.map((m) => `<option value="${m.id}" ${m.id === e.materialId ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
          <label class="btn sm" title="Upload exam file">${icon('upload', 14)}<input type="file" hidden name="up"></label></div></label></div>
      <p class="small muted" style="margin:0 0 8px">For each question on the paper: which topic does it test and how many points was it worth? Split multi-topic questions into several rows.</p>
      <table class="table"><thead><tr><th>Q</th><th>Topic</th><th>Points</th><th></th></tr></thead><tbody id="items">${itemsHTML()}</tbody></table>
      <div class="row" style="margin-top:8px"><button class="btn sm" id="add-row">${icon('plus', 14)} Add question</button><span class="spacer"></span><span class="small muted" id="total"></span></div>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Save exam', kind: 'primary', onClick: (c, r) => {
        sync(r);
        e.name = r.querySelector('[name=name]').value.trim();
        e.materialId = r.querySelector('[name=mat]').value || null;
        if (!e.name) { toast('Give the exam a name', 'bad'); return false; }
        const items = e.items.filter((i) => i.topicId);
        if (!items.length) { toast('Assign a topic to at least one question', 'bad'); return false; }
        update((st) => { const v = { ...e, items }; const i = st.pastExams.findIndex((x) => x.id === e.id); if (i >= 0) st.pastExams[i] = v; else st.pastExams.push(v); });
        toast('Past exam saved — topic priorities updated', 'good');
      },
    }],
  });

  function sync(r) {
    r.querySelectorAll('#items tr').forEach((tr) => {
      const it = e.items[Number(tr.dataset.i)];
      tr.querySelectorAll('[data-f]').forEach((inp) => { it[inp.dataset.f] = inp.dataset.f === 'points' ? Number(inp.value) || 0 : inp.value; });
    });
  }
  function redraw() {
    root.querySelector('#items').innerHTML = itemsHTML();
    bindRows();
  }
  function bindRows() {
    const tot = () => { sync(root); root.querySelector('#total').textContent = `Total: ${e.items.reduce((a, i) => a + (Number(i.points) || 0), 0)} points`; };
    root.querySelectorAll('#items input, #items select').forEach((i) => i.addEventListener('change', tot));
    root.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { sync(root); e.items.splice(Number(b.dataset.rm), 1); redraw(); }));
    root.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => { sync(root); const it = e.items[Number(b.dataset.q)]; if (!it.topicId) { toast('Pick the topic first', 'bad'); return; } questionEditor({ topicId: it.topicId, source: 'exam', question: undefined }); }));
    tot();
  }
  root.querySelector('#add-row').onclick = () => { sync(root); const last = e.items[e.items.length - 1]; e.items.push({ id: uid('i'), label: `Q${e.items.length + 1}`, topicId: '', points: last?.points ?? 10 }); redraw(); };
  root.querySelector('[name=up]').onchange = async (ev) => {
    const added = await uploadFiles(ev.target.files, []);
    if (added[0]) {
      update((st) => { const m = st.materials.find((x) => x.id === added[0].id); if (m) m.kind = 'exam'; }, { silent: true });
      const sel = root.querySelector('[name=mat]');
      sel.insertAdjacentHTML('beforeend', `<option value="${added[0].id}" selected>${esc(added[0].name)}</option>`);
    }
  };
  bindRows();
}
