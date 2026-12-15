import { store } from '../store.js';
import { icon, esc, renderMath, $ } from '../ui.js';
import { topics, curriculumFor } from '../model.js';
import { DIST_TABLE } from '../data/curriculum.js';

const ui = { q: '', unit: '' };

export function render(root) {
  const s = store.state;
  root.innerHTML = `
    <div class="page-head no-print-head"><div><h1>Formula Sheet</h1><div class="sub">Every key result in one place — search, filter, or print it as a revision sheet.</div></div>
      <div class="row no-print"><input type="search" id="q" placeholder="Search formulas…" value="${esc(ui.q)}" style="width:220px">
        <select id="unit"><option value="">All units</option>${s.units.map((u) => `<option value="${u.id}" ${ui.unit === u.id ? 'selected' : ''}>${esc(u.title)}</option>`).join('')}</select>
        <button class="btn" onclick="window.print()">${icon('print', 15)} Print</button></div></div>
    <div id="body"></div>`;
  const draw = () => {
    const q = ui.q.toLowerCase();
    const blocks = s.units.filter((u) => !ui.unit || u.id === ui.unit).map((u) => {
      const items = topics().filter((t) => t.unit === u.id).map((t) => {
        const fs = (curriculumFor(t.id)?.formulas || []).filter((f) => !q || f.name.toLowerCase().includes(q) || t.title.toLowerCase().includes(q) || f.tex.toLowerCase().includes(q));
        if (!fs.length) return '';
        return `<div class="card flat" style="padding:14px"><div class="row" style="justify-content:space-between;margin-bottom:8px"><a href="#/topic/${t.id}"><h3>${esc(t.title)}</h3></a></div>
          <div class="stack s8">${fs.map((f) => `<div class="formula"><div class="f-name">${esc(f.name)}</div>$$${f.tex}$$</div>`).join('')}</div></div>`;
      }).join('');
      return items ? `<div class="unit-block"><div class="unit-head"><span class="dot" style="background:${u.color};width:10px;height:10px"></span><h2>${esc(u.title)}</h2></div><div class="grid g2">${items}</div></div>` : '';
    }).join('');
    const table = !q || 'distribution table mean variance mgf'.includes(q) || DIST_TABLE.some((d) => d.name.toLowerCase().includes(q)) ? `
      <div class="card" style="margin-bottom:22px"><div class="card-head"><h2>${icon('chart', 18)} Common distributions</h2><a class="btn sm ghost no-print" href="#/lab/dist">Explore interactively ${icon('right', 13)}</a></div>
      <div class="table-wrap"><table class="table"><thead><tr><th>Distribution</th><th>PMF / PDF</th><th>Mean</th><th>Variance</th><th>MGF</th></tr></thead><tbody>
      ${DIST_TABLE.filter((d) => !q || d.name.toLowerCase().includes(q) || 'distribution table mean variance mgf'.includes(q)).map((d) => `<tr><td><b>${esc(d.name)}</b></td><td>$${d.pmf}$</td><td>$${d.mean}$</td><td>$${d.var}$</td><td>$${d.mgf}$</td></tr>`).join('')}
      </tbody></table></div></div>` : '';
    $('#body', root).innerHTML = table + (blocks || '<div class="empty">No formulas match.</div>');
    renderMath($('#body', root));
  };
  draw();
  const qi = $('#q', root);
  qi.oninput = () => { ui.q = qi.value; draw(); };
  $('#unit', root).onchange = (e) => { ui.unit = e.target.value; draw(); };
}
