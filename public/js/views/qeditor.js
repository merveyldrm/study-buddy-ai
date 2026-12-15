// Add / edit custom questions (your own, or from past exams).
import { update } from '../store.js';
import { esc, md, modal, uid, renderMath, toast, evalNumber } from '../ui.js';
import { topics } from '../model.js';

export function questionPreview(q) {
  return `<div class="prose" style="font-size:14px">${md(q.prompt)}</div>`;
}

export function questionEditor({ topicId, question, source = 'custom', onSaved } = {}) {
  const q = question || { type: 'mcq', topic: topicId || topics()[0]?.id, prompt: '', choices: ['', '', '', ''], answer: 0, explain: '', source };
  const topicOpts = topics().map((t) => `<option value="${t.id}" ${t.id === q.topic ? 'selected' : ''}>${esc(t.title)}</option>`).join('');
  const body = `
    <div class="grid g2" style="gap:12px">
      <label class="field"><span>Topic</span><select name="topic">${topicOpts}</select></label>
      <label class="field"><span>Type</span><select name="type">
        <option value="mcq" ${q.type === 'mcq' ? 'selected' : ''}>Multiple choice</option>
        <option value="tf" ${q.type === 'tf' ? 'selected' : ''}>True / False</option>
        <option value="num" ${q.type === 'num' ? 'selected' : ''}>Numeric answer</option>
        <option value="open" ${q.type === 'open' ? 'selected' : ''}>Open / proof (self-graded)</option></select></label>
    </div>
    <label class="field"><span>Question <span class="faint">— use $…$ for math, e.g. $\\hat\\theta=\\bar X$</span></span><textarea name="prompt" rows="4">${esc(q.prompt)}</textarea></label>
    <div class="formula small" id="pv" style="margin:-4px 0 12px;min-height:38px"></div>
    <div id="ans"></div>
    <label class="field"><span>Explanation / solution (shown after answering)</span><textarea name="explain" rows="3">${esc(q.explain || '')}</textarea></label>
    <label class="row small"><input type="checkbox" name="exam" ${q.source === 'exam' ? 'checked' : ''}> This question is from a past exam (prioritised in exam simulations)</label>`;

  const { root } = modal({
    title: question ? 'Edit question' : 'New question', size: 'wide', body,
    actions: [{ label: 'Cancel' }, { label: 'Save question', kind: 'primary', onClick: (close, r) => save(r) }],
  });
  const f = (n) => root.querySelector(`[name="${n}"]`);
  const ansEl = root.querySelector('#ans');

  const drawAnswer = () => {
    const type = f('type').value;
    if (type === 'mcq') {
      const ch = q.choices?.length ? q.choices : ['', '', '', ''];
      ansEl.innerHTML = `<div class="field"><span>Choices — select the correct one</span>${ch.map((c, i) => `
        <div class="row" style="flex-wrap:nowrap;margin-bottom:6px"><input type="radio" name="correct" value="${i}" ${q.answer === i ? 'checked' : ''}><input type="text" data-choice="${i}" value="${esc(c)}" placeholder="Choice ${String.fromCharCode(65 + i)}" style="flex:1"></div>`).join('')}
        <button class="btn sm ghost" id="more" style="align-self:flex-start">+ add choice</button></div>`;
      ansEl.querySelector('#more').onclick = () => { q.choices = [...readChoices(), '']; drawAnswer(); };
    } else if (type === 'tf') {
      ansEl.innerHTML = `<div class="field"><span>Correct answer</span><div class="row"><label class="row tight"><input type="radio" name="tf" value="true" ${q.answer === true ? 'checked' : ''}> True</label><label class="row tight"><input type="radio" name="tf" value="false" ${q.answer === false ? 'checked' : ''}> False</label></div></div>`;
    } else if (type === 'num') {
      ansEl.innerHTML = `<div class="grid g2" style="gap:12px"><label class="field"><span>Correct value (fractions OK, e.g. 9/14)</span><input type="text" name="num" value="${typeof q.answer === 'number' ? q.answer : ''}"></label>
        <label class="field"><span>Tolerance (±)</span><input type="text" name="tol" value="${q.tol ?? ''}" placeholder="auto (1%)"></label></div>`;
    } else {
      ansEl.innerHTML = `<label class="field"><span>Model answer (you'll compare yours with it)</span><textarea name="model" rows="4">${esc(typeof q.answer === 'string' ? q.answer : '')}</textarea></label>`;
    }
  };
  const readChoices = () => [...root.querySelectorAll('[data-choice]')].map((i) => i.value);
  const preview = () => { const pv = root.querySelector('#pv'); pv.innerHTML = md(f('prompt').value) || '<span class="faint">Preview</span>'; renderMath(pv); };
  f('type').onchange = () => { q.type = f('type').value; if (q.type === 'tf' && typeof q.answer !== 'boolean') q.answer = true; drawAnswer(); };
  f('prompt').oninput = preview;
  drawAnswer(); preview();

  function save(r) {
    const type = f('type').value;
    const out = { id: question?.id || uid('q'), topic: f('topic').value, type, prompt: f('prompt').value.trim(), explain: f('explain').value.trim(), source: f('exam').checked ? 'exam' : 'custom', createdAt: question?.createdAt || new Date().toISOString() };
    if (!out.prompt) { toast('Write the question first', 'bad'); return false; }
    if (type === 'mcq') {
      const choices = readChoices().map((c) => c.trim());
      const correct = r.querySelector('[name="correct"]:checked');
      if (!correct) { toast('Select the correct choice', 'bad'); return false; }
      const idx = Number(correct.value);
      if (!choices[idx]) { toast('The correct choice is empty', 'bad'); return false; }
      // drop empty choices while keeping the answer index right
      const kept = choices.map((c, i) => ({ c, i })).filter((x) => x.c);
      if (kept.length < 2) { toast('Add at least two choices', 'bad'); return false; }
      out.choices = kept.map((x) => x.c); out.answer = kept.findIndex((x) => x.i === idx);
    } else if (type === 'tf') {
      const v = r.querySelector('[name="tf"]:checked');
      if (!v) { toast('Choose True or False', 'bad'); return false; }
      out.answer = v.value === 'true';
    } else if (type === 'num') {
      const v = evalNumber(f('num').value);
      if (!isFinite(v)) { toast('Enter a valid number', 'bad'); return false; }
      out.answer = v;
      const tol = evalNumber(f('tol').value);
      if (isFinite(tol)) out.tol = Math.abs(tol);
    } else {
      out.answer = f('model').value.trim();
    }
    update((s) => {
      const i = s.questions.findIndex((x) => x.id === out.id);
      if (i >= 0) s.questions[i] = out; else s.questions.push(out);
    });
    toast(question ? 'Question updated' : 'Question added', 'good');
    onSaved && onSaved(out);
  }
}
