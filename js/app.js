/* Chargement des données, barre d'outils, panneau de couverture. */
(function () {
  const { parseCSV, build } = window.FA_MODEL;
  const { render } = window.FA_RENDER;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function show(text, name) {
    const rows = parseCSV(text);
    const M = build(rows);
    window.FA_LAST = M; // debug console
    $('#pages').innerHTML = render(M);
    $('#src').textContent = name;
    coverage(M);
    fit();
  }

  function coverage(M) {
    const unused = M.rows.filter((r) => !r.dest.size);
    $('#cov-count').textContent = unused.length ? `${unused.length} ligne(s) non affichée(s)` : 'toutes les lignes sont affichées';
    $('#cov-count').className = unused.length ? 'warn' : 'ok';
    $('#cov-body').innerHTML = M.rows.map((r) => `<tr class="${r.dest.size ? '' : 'unused'}">
      <td>${esc(r.rubrique)}</td><td><b>${esc(r.ligne)}</b></td><td>${esc(r.type)}</td><td class="r">${r.pts.length}</td>
      <td>${r.dest.size ? [...r.dest].map(esc).join('<br>') : '<em>non affichée</em>'}</td></tr>`).join('');
  }

  function fit() {
    const z = $('#zoom').value;
    const pxPerMm = 96 / 25.4;
    const auto = Math.min(1, (window.innerWidth - 48) / (420 * pxPerMm));
    $('#pages').style.zoom = z === 'fit' ? auto : z;
  }

  function loadFile(f) {
    const rd = new FileReader();
    rd.onload = () => show(rd.result, f.name);
    rd.readAsText(f, 'utf-8');
  }

  $('#file').addEventListener('change', (e) => e.target.files[0] && loadFile(e.target.files[0]));
  $('#zoom').addEventListener('change', fit);
  window.addEventListener('resize', fit);
  $('#print').addEventListener('click', () => window.print());
  $('#na').addEventListener('change', (e) => document.body.classList.toggle('show-na', e.target.checked));
  $('#cov-btn').addEventListener('click', () => $('#cov').classList.toggle('open'));
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f) loadFile(f);
  });

  // ?csv=chemin  (par défaut data/data-fa-3h.csv) — nécessite un serveur HTTP local
  const csv = new URLSearchParams(location.search).get('csv') || 'data/data-fa-3h.csv';
  fetch(csv).then((r) => (r.ok ? r.text() : Promise.reject())).then((t) => show(t, csv))
    .catch(() => { $('#pages').innerHTML = '<p class="hint">Glissez un fichier CSV ORBIS ici ou utilisez « Charger un CSV ».<br><small>(chargement auto : lancer <code>python3 -m http.server</code> dans le dossier)</small></p>'; });
})();
