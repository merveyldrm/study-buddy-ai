import { store, update, markActivity } from '../store.js';
import { icon, esc, modal, toast, uid, fileKind, fmtBytes, fmtDate, confirmDialog, $ } from '../ui.js';
import { topics, topicTitle } from '../model.js';

export const live = false; // manages its own re-rendering so the open document isn't reloaded
const ui = { selected: null, q: '', topic: '', kind: '' };
let rootEl = null;

const KIND_LABEL = { slides: 'Lecture slides', notes: 'Notes / handouts', exam: 'Past exam', homework: 'Homework / problems', other: 'Other' };

function suggestTopics(name) {
  const n = ' ' + name.toLowerCase().replace(/\.[a-z0-9]{1,5}$/, '').replace(/[_\-.()]+/g, ' ').replace(/\s+/g, ' ') + ' ';
  const hit = (k) => { const w = k.toLowerCase().replace(/[_\-]+/g, ' '); return w.length <= 4 ? n.includes(` ${w} `) : n.includes(` ${w}`); };
  return store.state.topics.filter((t) => (t.keywords || []).some(hit) || n.includes(t.title.toLowerCase())).map((t) => t.id);
}
function guessKind(name) {
  if (/(exam|midterm|final|sınav|sinav|vize|past.?paper)/i.test(name)) return 'exam';
  if (/hw|homework|problem|exercise|assignment|ödev|odev/i.test(name)) return 'homework';
  if (/note|handout|summary/i.test(name)) return 'notes';
  if (/\.(pdf|pptx?|key|odp)$/i.test(name)) return 'slides';
  return 'other';
}

export async function uploadFiles(fileList, topicIds = null) {
  const files = Array.from(fileList || []);
  if (!files.length) return [];
  const added = [];
  for (const f of files) {
    toast(`Uploading ${f.name}…`);
    try {
      const r = await fetch(`/api/files?name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f });
      if (r.status === 401) { location.href = '/login'; return []; }
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
      const { file, size } = await r.json();
      const tags = topicIds || suggestTopics(f.name);
      const m = { id: uid('m'), name: f.name, file, size, kind: guessKind(f.name), topicIds: tags, addedAt: new Date().toISOString(), read: false };
      added.push(m);
    } catch (e) {
      toast(`Upload failed: ${f.name} (${e.message}). Is the server running?`, 'bad');
    }
  }
  if (added.length) {
    update((s) => { s.materials.push(...added); markActivity(s); });
    const tagged = added.filter((m) => m.topicIds.length).length;
    toast(`${added.length} file${added.length > 1 ? 's' : ''} added${!topicIds && tagged ? ` · ${tagged} auto-tagged by filename` : ''}`, 'good');
    if (rootEl && document.body.contains(rootEl)) { ui.selected = added[0].id; render(rootEl); }
  }
  return added;
}

function viewerBody(m) {
  const k = fileKind(m.name);
  const url = `/files/${encodeURIComponent(m.file)}`;
  if (k.viewable === 'pdf') return `<iframe src="${url}#view=FitH" title="${esc(m.name)}"></iframe>`;
  if (k.viewable === 'img') return `<img src="${url}" alt="${esc(m.name)}">`;
  if (k.viewable === 'video') return `<video src="${url}" controls style="width:100%;max-height:100%;margin:auto"></video>`;
  if (k.viewable === 'text') return `<pre data-src="${url}">Loading…</pre>`;
  return `<div class="empty" style="margin:auto;max-width:420px"><div class="ico">${icon('file', 22)}</div>
    <b>${esc(k.label)} files can't be previewed in the browser.</b>
    <p class="small muted" style="margin-top:6px">Open it in PowerPoint/Word, or export it to <b>PDF</b> and upload the PDF to read it right here next to your notes.</p>
    <a class="btn primary" href="${url}?download" style="margin-top:8px">${icon('download', 15)} Open / download</a></div>`;
}
function loadText(el) {
  const pre = el.querySelector('pre[data-src]');
  if (pre) fetch(pre.dataset.src).then((r) => r.text()).then((t) => (pre.textContent = t)).catch(() => (pre.textContent = 'Could not load file.'));
}

export function openViewer(m) {
  if (!m) return;
  const { root } = modal({
    title: esc(m.name), size: 'full',
    body: `<div class="viewer-body" style="height:100%;border-radius:10px;overflow:hidden">${viewerBody(m)}</div>`,
    actions: [
      { label: `${icon('external', 15)} Open in new tab`, onClick: () => { window.open(`/files/${encodeURIComponent(m.file)}`, '_blank'); return false; } },
      { label: m.read ? 'Mark unread' : `${icon('check', 15)} Mark as read`, kind: 'primary', onClick: () => update((s) => { const x = s.materials.find((y) => y.id === m.id); x.read = !x.read; if (x.read) markActivity(s); }) },
    ],
  });
  root.querySelector('.modal-body').style.display = 'flex';
  root.querySelector('.modal-body').style.flexDirection = 'column';
  loadText(root);
}

export function tagEditor(m) {
  const opts = topics();
  modal({
    title: 'Edit material', size: 'wide',
    body: `<label class="field"><span>Name</span><input type="text" name="name" value="${esc(m.name)}"></label>
      <label class="field"><span>Type</span><select name="kind">${Object.entries(KIND_LABEL).map(([k, v]) => `<option value="${k}" ${m.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <div class="field"><span>Topics this file covers</span><div class="row tight" id="chips">${opts.map((t) => `<span class="chip ${m.topicIds.includes(t.id) ? 'on' : ''}" data-id="${t.id}">${esc(t.title)}</span>`).join('')}</div></div>`,
    onMount: (r) => r.querySelectorAll('.chip').forEach((c) => (c.onclick = () => c.classList.toggle('on'))),
    actions: [{ label: 'Cancel' }, {
      label: 'Save', kind: 'primary', onClick: (close, r) => {
        const ids = [...r.querySelectorAll('.chip.on')].map((c) => c.dataset.id);
        update((s) => { const x = s.materials.find((y) => y.id === m.id); x.topicIds = ids; x.kind = r.querySelector('[name=kind]').value; x.name = r.querySelector('[name=name]').value.trim() || x.name; });
        if (rootEl && document.body.contains(rootEl)) render(rootEl);
      },
    }],
  });
}

export function render(root) {
  rootEl = root;
  const s = store.state;
  const list = s.materials
    .filter((m) => (!ui.q || m.name.toLowerCase().includes(ui.q.toLowerCase())) && (!ui.topic || (ui.topic === '__none' ? !m.topicIds.length : m.topicIds.includes(ui.topic))) && (!ui.kind || m.kind === ui.kind))
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  if (ui.selected && !s.materials.some((m) => m.id === ui.selected)) ui.selected = null;
  if (!ui.selected && list.length) ui.selected = list[0].id;
  const sel = s.materials.find((m) => m.id === ui.selected);
  const readCount = s.materials.filter((m) => m.read).length;

  root.innerHTML = `
    <div class="page-head"><div><h1>Materials</h1><div class="sub">${s.materials.length} files · ${readCount} read · stored privately on your StudyBuddy server</div></div></div>
    <label class="dropzone" id="dz" style="margin-bottom:16px"><input type="file" multiple hidden id="file">
      <div class="row" style="justify-content:center">${icon('upload', 22)} <b>Drop your lecture slides, notes and past exams here</b> or click to browse</div>
      <div class="small faint" style="margin-top:4px">Files are auto-tagged to topics by their filename (e.g. "Week5_MLE.pdf" → Maximum Likelihood). PDFs open right inside the app.</div></label>
    ${s.materials.length ? `
    <div class="mat-layout">
      <div class="card" style="padding:12px">
        <div class="stack s8" style="margin-bottom:10px">
          <input type="search" id="q" placeholder="Search files…" value="${esc(ui.q)}">
          <div class="row tight" style="flex-wrap:nowrap">
            <select id="ft" style="flex:1"><option value="">All topics</option><option value="__none" ${ui.topic === '__none' ? 'selected' : ''}>⚠ Untagged</option>${topics().map((t) => `<option value="${t.id}" ${ui.topic === t.id ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}</select>
            <select id="fk" style="flex:1"><option value="">All types</option>${Object.entries(KIND_LABEL).map(([k, v]) => `<option value="${k}" ${ui.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
          </div>
        </div>
        <div class="stack s8" style="gap:2px">${list.map((m) => {
          const k = fileKind(m.name);
          return `<div class="mat-item ${m.id === ui.selected ? 'on' : ''}" data-id="${m.id}"><span class="file-ico ${k.cls}">${k.label}</span>
            <div style="flex:1;min-width:0"><div style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${m.read ? `<span style="color:var(--good)">${icon('check', 13)}</span> ` : ''}${esc(m.name)}</div>
            <div class="small faint">${KIND_LABEL[m.kind] || ''} · ${fmtBytes(m.size)}</div>
            <div class="small muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${m.topicIds.length ? m.topicIds.map(topicTitle).map(esc).join(', ') : '<span style="color:var(--warn)">No topic — click ✎ to tag</span>'}</div></div></div>`;
        }).join('') || '<div class="empty">No files match.</div>'}</div>
      </div>
      <div class="card viewer" id="viewer">${sel ? `
        <div class="viewer-head"><div style="flex:1;min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(sel.name)}</b>
          <span class="small faint">Added ${fmtDate(sel.addedAt)} · ${sel.topicIds.length ? sel.topicIds.map((id) => `<a href="#/topic/${id}">${esc(topicTitle(id))}</a>`).join(', ') : 'untagged'}</span></div>
          <button class="btn sm ${sel.read ? '' : 'primary'}" id="v-read">${sel.read ? 'Read ✓' : `${icon('check', 14)} Mark read`}</button>
          <button class="btn sm icon" id="v-edit" title="Edit topics">${icon('edit', 15)}</button>
          <a class="btn sm icon" href="/files/${encodeURIComponent(sel.file)}" target="_blank" title="Open in new tab">${icon('external', 15)}</a>
          <button class="btn sm icon danger" id="v-del" title="Delete">${icon('trash', 15)}</button></div>
        <div class="viewer-body">${viewerBody(sel)}</div>` : '<div class="empty" style="margin:auto">Select a file</div>'}</div>
    </div>` : `<div class="card"><div class="empty"><div class="ico">${icon('folder', 22)}</div><b>No materials yet</b><p class="small">Upload your lecture slides to read them next to your notes and link them to topics.</p></div></div>`}`;

  const input = $('#file', root), dz = $('#dz', root);
  input.onchange = () => uploadFiles(input.files);
  dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); };
  dz.ondragleave = () => dz.classList.remove('over');
  dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('over'); uploadFiles(e.dataTransfer.files); };
  if (!s.materials.length) return;

  const q = $('#q', root);
  q.oninput = () => { ui.q = q.value; render(root); const n = $('#q', root); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
  $('#ft', root).onchange = (e) => { ui.topic = e.target.value; render(root); };
  $('#fk', root).onchange = (e) => { ui.kind = e.target.value; render(root); };
  root.querySelectorAll('.mat-item').forEach((el) => (el.onclick = () => { ui.selected = el.dataset.id; render(root); }));
  loadText(root);
  if (sel) {
    $('#v-read', root).onclick = () => { update((st) => { const x = st.materials.find((y) => y.id === sel.id); x.read = !x.read; if (x.read) markActivity(st); }); render(root); };
    $('#v-edit', root).onclick = () => tagEditor(sel);
    $('#v-del', root).onclick = async () => {
      if (!(await confirmDialog(`Delete <b>${esc(sel.name)}</b>? The file will be removed from your data folder.`, { ok: 'Delete' }))) return;
      await fetch(`/api/files/${encodeURIComponent(sel.file)}`, { method: 'DELETE' }).catch(() => {});
      update((st) => { st.materials = st.materials.filter((x) => x.id !== sel.id); st.pastExams.forEach((e) => { if (e.materialId === sel.id) e.materialId = null; }); });
      ui.selected = null; render(root);
    };
  }
}
