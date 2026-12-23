/* =========================================================================
 * Parsing du CSV ORBIS (format "large" : 4 colonnes fixes puis groupes
 * Heure / Valeur / Unité / Statut) et construction du modèle de la feuille.
 * ========================================================================= */
(function () {
  const C = window.FA_CONFIG;

  /* ---------------- utilitaires ---------------- */
  const num = (v) => {
    if (v == null || v === '') return null;
    const s = String(v).replace(/\s/g, '').replace(',', '.');
    if (!/^[-+]?\d*\.?\d+$/.test(s)) return null;
    return Number(s);
  };
  const fmtNum = (n, dec = 1) => {
    if (n == null || !Number.isFinite(n)) return '';
    const p = Math.pow(10, dec);
    return String(Math.round(n * p) / p).replace('.', ',');
  };
  const hhmm = (m) => {
    m = ((Math.round(m) % 1440) + 1440) % 1440;
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  };
  const dur = (m) => {
    if (m == null || m < 0) return '';
    const h = Math.floor(m / 60), mi = Math.round(m % 60);
    return h ? `${h} h ${String(mi).padStart(2, '0')}` : `${mi} min`;
  };

  function splitLine(line) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === ';') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  function dayNumber(s) {
    const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (!m) return 0;
    return Math.round(Date.UTC(+m[3], +m[2] - 1, +m[1]) / 86400000);
  }

  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const lines = text.split(/\r?\n/).filter((l) => l.replace(/;/g, '').trim());
    const rows = [];
    for (const line of lines.slice(1)) {
      const c = splitLine(line);
      const r = {
        rubrique: (c[0] || '').trim(), ligne: (c[1] || '').trim(),
        type: (c[2] || '').trim(), date: (c[3] || '').trim(),
        pts: [], dest: new Set(),
      };
      const day = dayNumber(r.date);
      for (let i = 4; i < c.length; i += 4) {
        const h = (c[i] || '').trim();
        const hm = h.match(/^(\d{1,2})[:hH](\d{2})/);
        if (!hm) continue;
        const raw = (c[i + 1] || '').trim();
        r.pts.push({
          t: day * 1440 + (+hm[1]) * 60 + (+hm[2]),
          raw, n: num(raw), unit: (c[i + 2] || '').trim(), status: (c[i + 3] || '').trim(),
        });
      }
      r.pts.sort((a, b) => a.t - b.t);
      if (r.ligne) rows.push(r);
    }
    // on recale les temps sur minuit du premier jour
    const all = rows.flatMap((r) => r.pts.map((p) => p.t));
    const base = all.length ? Math.floor(Math.min(...all) / 1440) * 1440 : 0;
    rows.forEach((r) => r.pts.forEach((p) => { p.t -= base; }));
    return rows;
  }

  /* ---------------- construction du modèle ---------------- */
  function build(rows) {
    const M = { rows };
    const use = (r, dest) => { if (r) r.dest.add(dest); return r; };
    const find = (re, pred) => rows.find((r) => re.test(r.ligne) && (!pred || pred(r)));
    const findAll = (re, pred) => rows.filter((r) => re.test(r.ligne) && (!pred || pred(r)));
    const numeric = (r) => r.pts.some((p) => p.n != null);
    const firstVal = (r) => (r && r.pts.length ? r.pts[0] : null);

    const allT = rows.flatMap((r) => r.pts.map((p) => p.t));
    M.tMin = Math.min(...allT);
    M.tMax = Math.max(...allT);
    M.date = (rows.find((r) => r.date) || {}).date || '';

    /* ---- admin ---- */
    M.admin = {};
    for (const [k, re] of Object.entries(C.admin)) {
      const r = find(re, (r) => !C.checklist.test(r.ligne));
      if (r && r.pts.length) {
        use(r, 'Page 1 · admin');
        const vals = [...new Set(r.pts.map((p) => p.raw).filter(Boolean))];
        M.admin[k] = vals.join(' / ') + (r.pts[0].unit ? ' ' + r.pts[0].unit : '');
      }
    }
    M.team = C.team.map((t) => {
      const r = find(t.re);
      if (!r) return { label: t.label, value: null };
      use(r, 'Page 1 · équipe');
      // dédoublonnage insensible à la casse / espaces ("le blanc" vs "LEBLANC")
      const seen = new Map();
      r.pts.forEach((p) => {
        const key = p.raw.toLowerCase().replace(/[\s'-]/g, '');
        if (p.raw && !seen.has(key)) seen.set(key, p.raw);
      });
      return { label: t.label, value: [...seen.values()].join(' / ') || null };
    });
    M.checklists = findAll(C.checklist).flatMap((r) => {
      use(r, 'Page 1 · checklists');
      return r.pts.map((p) => ({ t: p.t, label: p.raw }));
    });
    const inst = find(C.installation);
    M.installation = inst ? (use(inst, 'Page 1 + journal'), inst.pts.map((p) => ({ t: p.t, label: p.raw }))) : [];

    /* ---- hémodynamique ---- */
    M.hemo = { ni: {}, inv: {}, fc: null };
    for (const r of rows) {
      let m = r.ligne.match(C.hemo.pa), kind, comp;
      if (m) {
        comp = m[1].toUpperCase();
        const paren = (m[2] || '').toUpperCase();
        kind = !paren || /(^|[^I])NI|PNI|NIBP|NINV/.test(paren) ? 'ni' : 'inv';
      } else if ((m = r.ligne.match(C.hemo.paInvasiveAlt))) {
        comp = m[2].toUpperCase(); kind = 'inv';
      } else continue;
      if (!M.hemo[kind][comp] && numeric(r)) M.hemo[kind][comp] = use(r, '1 · graphe hémodynamique');
    }
    M.hemo.fc = use(find(C.hemo.fc, numeric), '1 · graphe hémodynamique');

    /* ---- tableaux respi / autres ---- */
    const tableRows = (defs, dest) => defs.map((d) => ({
      ...d,
      ra: use(find(d.a, numeric) || (d.aFallback && find(d.aFallback, numeric)), dest),
      rb: d.b ? use(find(d.b, numeric), dest) : null,
    }));
    M.respi = tableRows(C.respi, '2 · respiratoire');
    M.autres = tableRows(C.autres, '3 · autres paramètres');
    M.mode = use(find(C.modeVenti), '2 · respiratoire (mode)');
    const halo = use(find(C.haloAgent), '2 · respiratoire (agent)');
    const agentRaw = halo ? (halo.pts.find((p) => p.raw) || {}).raw || '' : '';
    M.haloAgent = /sev/i.test(agentRaw) ? 'Sévoflurane' : /des/i.test(agentRaw) ? 'Desflurane'
      : /iso/i.test(agentRaw) ? 'Isoflurane' : agentRaw || null;
    M.haloShort = M.haloAgent ? M.haloAgent.slice(0, 4) : 'Halo';

    /* ---- chronologie / journal ---- */
    const items = [];
    for (const r of rows) {
      if (C.chrono.rubrique.test(r.rubrique) || C.chrono.ligne.test(r.ligne)) {
        use(r, '5 · événements (chrono)');
        r.pts.forEach((p) => p.raw && items.push({ t: p.t, label: p.raw, kind: 'chrono', src: r.ligne }));
      } else if (C.event.rubrique.test(r.rubrique) || C.event.ligne.test(r.ligne)) {
        use(r, '5 · événements');
        r.pts.forEach((p) => p.raw && items.push({ t: p.t, label: p.raw, kind: 'event', src: r.ligne }));
      }
    }
    M.installation.forEach((p, i) => items.push({
      t: p.t, label: (i ? 'Installation → ' : 'Installation : ') + p.label, kind: 'event', src: inst.ligne,
    }));
    const iface = find(C.airway.interface);
    if (iface) iface.pts.forEach((p) => items.push({ t: p.t, label: p.raw, kind: 'event', src: iface.ligne }));

    M.milestones = {};
    for (const ms of C.milestones) {
      const it = items.find((i) => ms.re.test(i.label));
      if (it) { M.milestones[ms.key] = it.t; it.milestone = ms.label; }
    }
    M.caseEnd = M.milestones.sortie ?? M.tMax;

    /* ---- médicaments ---- */
    M.drugs = rows.filter((r) => C.drug.rubrique.test(r.rubrique) || C.drug.type.test(r.type))
      .map((r) => drugFrom(use(r, '4 · médicaments'), M.caseEnd))
      .filter((d) => d.pts.length)
      .sort((a, b) => a.t0 - b.t0);

    /* ---- bilan ---- */
    M.bilan = C.bilan.map((d) => ({
      ...d,
      r: use(find(d.re, numeric), '6 · bilan E/S'),
      rt: d.textRe ? use(find(d.textRe), '6 · bilan E/S (commentaire)') : null,
    }));

    /* ---- dispositifs ---- */
    M.dispositifs = rows.filter((r) => C.dispositif.rubrique.test(r.rubrique) || C.dispositif.type.test(r.type))
      .map((r) => {
        use(r, 'Page 1 · abords & dispositifs');
        const p = r.pts[0] || {};
        return { label: r.ligne, t: p.t, value: p.raw ? `${p.raw} ${p.unit || ''}`.trim() : '', status: p.status };
      });

    /* ---- voies aériennes ---- */
    const A = C.airway;
    const comment = use(find(A.comment), 'Page 1 · voies aériennes');
    const score = use(find(A.score), 'Page 1 · voies aériennes');
    const tech = use(find(A.technique), 'Page 1 · voies aériennes');
    const device = use(find(A.device), 'Page 1 · ventilation');
    const sonde = use(find(A.sonde), 'Page 1 · voies aériennes');
    use(iface, 'Page 1 · voies aériennes + journal');
    const texts = (r) => (r ? r.pts.map((p) => p.raw).filter(Boolean) : []);
    const blob = [comment, score, tech, iface].flatMap(texts).join(' / ');
    const has = (re) => re.test(blob);
    const pick = (re) => { const m = blob.match(re); return m ? m[1] : null; };
    // Interface = liste fermée : chaque valeur saisie coche une option,
    // sinon elle est rangée dans "Autre" avec sa valeur brute.
    // Sans ligne INTERFACE, IOT / ML sont déduits des commentaires (repli).
    const ifaceVals = texts(iface).map((v) => v.trim()).filter(Boolean);
    const ifaceList = { known: ifaceVals.length > 0, opts: {}, autres: [] };
    A.interfaceValues.forEach((o) => { ifaceList.opts[o.key] = ifaceList.known ? false : null; });
    if (ifaceList.known) {
      ifaceVals.forEach((v) => {
        const o = A.interfaceValues.find((x) => x.re.test(v));
        if (o) ifaceList.opts[o.key] = true;
        else if (!ifaceList.autres.some((a) => a.toLowerCase() === v.toLowerCase())) ifaceList.autres.push(v);
      });
    } else {
      ifaceList.opts.iot = has(/intubation|\bIOT\b/i) || null;
      ifaceList.opts.ml = has(/masque laryng|\bML\b|i-?gel|fastrach/i) || null;
    }
    M.airway = {
      blob,
      interface: ifaceList,
      comments: texts(comment),
      preox: has(/pr[ée] ?o2|pr[ée]oxyg/i) || null,
      masque: pick(/ventilation au masque\s+([a-zéèàù ]+?)(?:\s*[\/;,.]|$)/i),
      technique: texts(tech).join(', ') || null,
      video: has(/mac ?gr[ae]th|airtraq|glidescope|vid[ée]o/i),
      sonde: sonde ? (firstVal(sonde) || {}).raw : null,
      sondeType: pick(/sonde\s+(arm[ée]e|double lumi[eè]re|RAE|simple)/i),
      cormack: pick(/cormack\s*:?\s*(I{1,3}V?|[1-4][ab]?)/i),
      pogo: pick(/pogo\s*:?\s*(\d+\s*%?)/i),
      difficile: has(/(intubation|IOT) difficile/i) ? 'Oui' : null,
      eschmann: has(/esch?mann|eischmann|bougie|mandrin|frova/i) || null,
      tentatives: pick(/(\d)\s*(?:tentatives?|essais?)/i),
      atraum: has(/atraum/i) || null,
      dents: has(/(ø|pas de|sans|aucun)\s*bris/i) ? 'Aucun bris dentaire' : has(/bris dent/i) ? 'Bris dentaire' : null,
      ballonnet: has(/p\.? ?ball|ballonnet/i) || null,
      auscult: has(/auscul/i) || null,
      respirateur: device ? (firstVal(device) || {}).raw : null,
      modes: M.mode ? [...new Set(M.mode.pts.map((p) => p.raw).filter((m) => m && !/stand ?by/i.test(m)))] : [],
    };
    const protBlob = rows.filter((r) => /texte/i.test(r.type)).flatMap(texts).join(' / ');
    M.protections = {
      oculaire: /prot\w*\.? ?ocul/i.test(protBlob) || null,
      appuis: /appui/i.test(protBlob) || null,
      rechauff: /(r[ée]chauff|bair|warm|couverture chauff)/i.test(protBlob) || null,
      contention: /(contention|compression)/i.test(protBlob) || null,
      plaque: /plaque/i.test(protBlob) || null,
    };

    /* ---- ALR ---- */
    M.alr = rows.filter((r) => C.alr.rubrique.test(r.rubrique) || C.alr.ligne.test(r.ligne))
      .map((r) => (use(r, 'Page 1 · ALR'), { label: r.ligne, values: r.pts.map((p) => `${hhmm(p.t)} ${p.raw} ${p.unit}`.trim()) }));

    /* ---- notes écrites non rattachées -> journal ---- */
    for (const r of rows) {
      if (r.dest.size || numeric(r)) continue;
      if (!/texte/i.test(r.type) && !r.pts.some((p) => p.raw)) continue;
      use(r, 'Journal (note écrite)');
      r.pts.forEach((p) => p.raw && items.push({ t: p.t, label: p.raw, kind: 'note', src: r.ligne }));
    }
    items.sort((a, b) => a.t - b.t || (a.kind === 'chrono' ? -1 : 1));
    items.forEach((it, i) => { it.n = i + 1; });
    M.journal = items;

    return M;
  }

  /* ---------------- médicaments ---------------- */
  function drugName(full) {
    let n = full.split(/\*|\s\d|\s-\s|\s\(|\ssol\s/i)[0].trim();
    n = n.toLowerCase();
    return n.charAt(0).toUpperCase() + n.slice(1);
  }
  function rateOf(p) {
    const m = (p.unit || '').match(/\(\s*([\d.,]+)\s*([^)]+)\)/);
    if (m) return { v: num(m[1]), u: m[2].trim(), alt: `${p.raw} ${p.unit.split('(')[0].trim()}` };
    return { v: p.n, u: p.unit, alt: '' };
  }
  function drugFrom(r, caseEnd) {
    const pts = r.pts.filter((p) => p.raw !== '' || p.status);
    const infusion = pts.some((p) => /\/\s*(h|min)\b/i.test(p.unit));
    const d = { name: drugName(r.ligne), full: r.ligne, pts, infusion, t0: pts.length ? pts[0].t : 0 };
    if (infusion) {
      d.segs = [];
      pts.forEach((p, i) => {
        const rt = rateOf(p);
        const stop = /arr[êe]t|stop|termin/i.test(p.status) || rt.v === 0;
        if (stop) return;
        const next = pts[i + 1];
        d.segs.push({ t0: p.t, t1: next ? next.t : caseEnd, open: !next, v: rt.v, u: rt.u, alt: rt.alt });
      });
      d.unit = (d.segs[0] || {}).u || '';
      const base = ((d.unit.match(/^(.*)\/\s*(h|min)$/i) || [])[1] || '').trim();
      d.totalAt = (te) => {
        let total = 0, ok = true, est = false, any = false;
        d.segs.forEach((s) => {
          if (s.t0 >= te) return;
          const m = s.u.match(/^(.*)\/\s*(h|min)$/i);
          if (!m || s.v == null) { ok = false; return; }
          any = true;
          if (s.open) est = true;
          total += s.v * (Math.min(s.t1, te) - s.t0) / (m[2].toLowerCase() === 'h' ? 60 : 1);
        });
        if (!any) return { txt: ok ? '' : 'n.c.', est: false, zero: ok };
        return { txt: ok ? `${est ? '≈ ' : ''}${fmtNum(total, total < 10 ? 1 : 0)} ${base}` : 'n.c.', est, zero: false };
      };
      d.t1 = d.segs.length ? Math.max(...d.segs.map((s) => s.t1)) : d.t0;
    } else {
      d.unit = (pts.find((p) => p.unit) || {}).unit || '';
      d.totalAt = (te) => {
        const byUnit = new Map();
        pts.forEach((p) => { if (p.n != null && p.t <= te) byUnit.set(p.unit, (byUnit.get(p.unit) || 0) + p.n); });
        return { txt: [...byUnit].map(([u, v]) => `${fmtNum(v)} ${u}`).join(' + '), est: false, zero: !byUnit.size };
      };
      d.t1 = pts.length ? pts[pts.length - 1].t : d.t0;
    }
    const fin = d.totalAt(Infinity);
    d.total = fin.txt; d.estimated = fin.est;
    return d;
  }

  window.FA_MODEL = { parseCSV, build, hhmm, dur, fmtNum, num };
})();
