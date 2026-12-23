/* =========================================================================
 * Rendu des feuilles A3 paysage.
 *  - Page 1 : infos à saisie unique (admin, monitorage, installation,
 *             abords, voies aériennes, ALR)
 *  - Pages 2..n : surveillance temporelle (blocs 1 à 6 sur une échelle
 *             de temps commune)
 *  - Dernière page : journal des événements / données écrites
 * Toutes les cotes sont en mm (viewBox SVG = mm).
 * ========================================================================= */
(function () {
  const C = window.FA_CONFIG;
  const { hhmm, dur, fmtNum } = window.FA_MODEL;

  /* ---------- géométrie (mm) ---------- */
  const PAGE_W = 420, PAGE_H = 297, PAD = 8;
  const W = PAGE_W - 2 * PAD;                 // 404
  const H = PAGE_H - 2 * PAD;                 // 281
  const HEAD_H = 9, GAP = 1.6;
  const X_LBL = 5.5, X_TA = 37, X_TOT = 382, W_TA = X_TOT - X_TA;
  const ROW = 3.6, PAIR = 6.0, MODE_H = 3.4, AXIS_H = 6.5, EV_H = 8, DRUG_HEAD = 3.6, DROW = 3.8;
  const GRAPH_MIN = 48, GRAPH_MAX = 78, GRAPH_MAX_SPLIT = 130;

  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tw = (s, size) => String(s).length * size * 0.5;   // largeur approx. d'un texte (police condensée)
  const trunc = (s, size, max) => {
    s = String(s);
    if (tw(s, size) <= max) return s;
    while (s.length > 1 && tw(s + '…', size) > max) s = s.slice(0, -1);
    return s + '…';
  };

  /* =======================================================================
   * Échelle de temps
   * ===================================================================== */
  // Échelle fixe : chaque feuille couvre exactement C.maxWindowMin minutes,
  // la première commence à l'heure pile précédant la première donnée.
  function windows(M) {
    const span = C.maxWindowMin;
    const t0 = Math.floor(M.tMin / 60) * 60;
    const n = Math.max(1, Math.ceil((M.tMax + 1 - t0) / span));
    return Array.from({ length: n }, (_, i) => ({ t0: t0 + i * span, t1: t0 + (i + 1) * span }));
  }
  function scale(w) {
    const k = W_TA / (w.t1 - w.t0);
    return {
      ...w,
      x: (t) => X_TA + (t - w.t0) * k,
      in: (t) => t >= w.t0 && t <= w.t1,
      bins: Array.from({ length: Math.round((w.t1 - w.t0) / C.binMin) }, (_, i) => w.t0 + i * C.binMin),
      colW: C.binMin * k,
    };
  }

  /* =======================================================================
   * Primitives SVG communes aux blocs temporels
   * ===================================================================== */
  function frame(h, title, inner, opts = {}) {
    const strip = title
      ? `<rect x="0" y="0" width="${X_LBL}" height="${h}" class="strip"/>
         <text class="strip-t" transform="translate(${X_LBL / 2 + 0.8} ${h / 2}) rotate(-90)" text-anchor="middle">${esc(title)}</text>`
      : '';
    return {
      h,
      svg: `<svg class="blk ${opts.cls || ''}" viewBox="0 0 ${W} ${h}" style="height:${h}mm">
        ${strip}${inner}
        <rect x="0.15" y="0.15" width="${W - 0.3}" height="${h - 0.3}" class="frame"/>
        <line x1="${X_TA}" y1="0" x2="${X_TA}" y2="${h}" class="sep"/>
        <line x1="${X_TOT}" y1="0" x2="${X_TOT}" y2="${h}" class="sep"/>
      </svg>`,
    };
  }
  function grid(S, y0, y1) {
    let s = '';
    for (let t = S.t0; t <= S.t1; t += C.binMin) {
      const cls = t % 60 === 0 ? 'g60' : t % 15 === 0 ? 'g15' : 'g5';
      s += `<line x1="${S.x(t)}" y1="${y0}" x2="${S.x(t)}" y2="${y1}" class="${cls}"/>`;
    }
    return s;
  }
  function milestoneLines(S, M, y0, y1) {
    return M.journal.filter((i) => i.kind === 'chrono' && S.in(i.t))
      .map((i) => `<line x1="${S.x(i.t)}" y1="${y0}" x2="${S.x(i.t)}" y2="${y1}" class="ms"/>`).join('');
  }
  function binValue(r, S, t) {
    if (!r) return null;
    let v = null;
    for (const p of r.pts) if (p.t >= t && p.t < t + C.binMin && p.n != null) v = p;
    return v;
  }
  const flag = (v, lo, hi) => v != null && ((lo != null && v < lo) || (hi != null && v > hi));

  /* ---------- axe horaire ---------- */
  function axisBlock(S) {
    let s = grid(S, AXIS_H - 1.6, AXIS_H);
    for (let t = S.t0; t <= S.t1; t += 15) {
      const x = S.x(t), hour = t % 60 === 0;
      const anchor = t === S.t0 ? 'start' : t === S.t1 ? 'end' : 'middle';
      s += `<text x="${x + (t === S.t0 ? 0.6 : t === S.t1 ? -0.6 : 0)}" y="4.3" text-anchor="${anchor}" class="${hour ? 'ax-h' : 'ax-m'}">${hour ? hhmm(t).replace(':00', 'h') : ':' + hhmm(t).slice(3)}</text>`;
    }
    s += `<text x="${X_LBL + 1}" y="4.6" class="lbl-s">Heure</text>
          <text x="${X_TOT + 11}" y="4.6" text-anchor="middle" class="lbl-s">Total / dernier</text>`;
    return frame(AXIS_H, '', s, { cls: 'axis' });
  }

  /* ---------- 1. Graphe hémodynamique ---------- */
  function graphBlock(S, M, h) {
    const top = 6.5, bot = h - 2.5;
    const H_ = M.hemo;
    // échelle fixe 30 → 200 : les valeurs hors plage sont bloquées au bord et écrites en clair
    const Y_MIN = 30, Y_MAX = 200;
    const yRaw = (v) => bot - ((v - Y_MIN) / (Y_MAX - Y_MIN)) * (bot - top);
    const y = (v) => yRaw(Math.min(Y_MAX, Math.max(Y_MIN, v)));
    const vis = (r) => (r ? r.pts.filter((p) => S.in(p.t) && p.n != null) : []);
    const outs = [];
    const out = (r, label, cls) => vis(r).forEach((p) => {
      if (p.n > Y_MAX || p.n < Y_MIN) outs.push({ t: p.t, v: p.n, hi: p.n > Y_MAX, label, cls });
    });

    let s = grid(S, top, bot);
    for (let v = Y_MIN; v <= Y_MAX; v += 10) {
      const major = v % 20 === 0;
      s += `<line x1="${X_TA}" y1="${y(v)}" x2="${X_TOT}" y2="${y(v)}" class="${v % 100 === 0 ? 'h100' : major ? 'h20' : 'h10'}"/>`;
      if (major || v === Y_MIN) s += `<text x="${X_TA - 0.8}" y="${y(v) + 0.7}" text-anchor="end" class="yt">${v}</text>`;
    }
    s += `<text x="${X_LBL + 1.2}" y="${top + 1}" class="lbl-s">mmHg</text><text x="${X_LBL + 1.2}" y="${top + 4}" class="lbl-s fc">bpm</text>`;
    // seuil PAM 65
    s += `<line x1="${X_TA}" y1="${y(65)}" x2="${X_TOT}" y2="${y(65)}" class="ref65"/>`;
    s += milestoneLines(S, M, top - 1, bot);

    // libellés des temps opératoires
    let lastX = -99, lvl = 0;
    M.journal.filter((i) => i.kind === 'chrono' && S.in(i.t)).forEach((i) => {
      const x = S.x(i.t);
      lvl = x - lastX < tw(i.label, 2.1) + 2 ? 1 - lvl : 0;
      lastX = x;
      s += `<text x="${x + 0.6}" y="${2.6 + lvl * 2.8}" class="ms-t">${esc(i.label)} <tspan class="ms-n">${i.n}</tspan></text>`;
    });

    // PNI : chevrons PAS ∨ / PAD ∧ reliés, PAM en tiret
    const byT = new Map();
    for (const k of ['S', 'D', 'M']) vis(H_.ni[k]).forEach((p) => {
      const o = byT.get(p.t) || {}; o[k] = p.n; byT.set(p.t, o);
    });
    const c = 0.85;
    for (const [t, o] of byT) {
      const x = S.x(t);
      if (o.S != null && o.D != null) s += `<line x1="${x}" y1="${y(o.S)}" x2="${x}" y2="${y(o.D)}" class="pni-l"/>`;
      if (o.S != null) s += `<path d="M${x - c} ${y(o.S) - 1.2}L${x} ${y(o.S)}L${x + c} ${y(o.S) - 1.2}" class="pni"/>`;
      if (o.D != null) s += `<path d="M${x - c} ${y(o.D) + 1.2}L${x} ${y(o.D)}L${x + c} ${y(o.D) + 1.2}" class="pni"/>`;
      if (o.M != null) s += `<line x1="${x - 0.9}" y1="${y(o.M)}" x2="${x + 0.9}" y2="${y(o.M)}" class="pam"/>`;
    }
    // PI : courbes continues
    const poly = (r, cls) => {
      const pts = vis(r);
      return pts.length ? `<polyline points="${pts.map((p) => `${S.x(p.t)},${y(p.n)}`).join(' ')}" class="${cls}"/>` : '';
    };
    s += poly(H_.inv.S, 'pi') + poly(H_.inv.D, 'pi') + poly(H_.inv.M, 'pi-m');
    // FC
    s += poly(H_.fc, 'fc-l');
    vis(H_.fc).forEach((p) => { s += `<circle cx="${S.x(p.t)}" cy="${y(p.n)}" r="0.6" class="fc-d"/>`; });

    // valeurs hors échelle : libellé texte au bord du graphe
    out(H_.ni.S, 'PAS', 'oor-pa'); out(H_.ni.D, 'PAD', 'oor-pa'); out(H_.ni.M, 'PAM', 'oor-pa');
    out(H_.inv.S, 'PAS', 'oor-pi'); out(H_.inv.D, 'PAD', 'oor-pi'); out(H_.inv.M, 'PAM', 'oor-pi');
    out(H_.fc, 'FC', 'oor-fc');
    const stack = new Map();
    outs.sort((a, b) => a.t - b.t).forEach((o) => {
      const key = `${o.hi}-${Math.round(S.x(o.t) / 4)}`;
      const k = stack.get(key) || 0; stack.set(key, k + 1);
      const x = S.x(o.t);
      const ty = o.hi ? yRaw(Y_MAX) + 2.3 + k * 2.1 : yRaw(Y_MIN) - 0.8 - k * 2.1;
      s += `<text x="${x + 0.9}" y="${ty}" class="oor ${o.cls}">${o.hi ? '↑' : '↓'}${o.label} ${fmtNum(o.v)}</text>`;
    });

    // légende (colonne de droite)
    const lx = X_TOT + 2, ly = top + 2;
    const hasPI = H_.inv.S || H_.inv.M;
    const hasPNI = H_.ni.S || H_.ni.M;
    const leg = [
      [`<path d="M${lx} ${ly - 1.6}L${lx + 0.85} ${ly - 0.4}L${lx + 1.7} ${ly - 1.6}" class="pni"/>`, 'PAS (PNI)', hasPNI],
      [`<line x1="${lx}" y1="${ly + 3.6 - 0.6}" x2="${lx + 1.7}" y2="${ly + 3.6 - 0.6}" class="pam"/>`, 'PAM (PNI)', hasPNI],
      [`<path d="M${lx} ${ly + 7.2 + 0.2}L${lx + 0.85} ${ly + 7.2 - 1}L${lx + 1.7} ${ly + 7.2 + 0.2}" class="pni"/>`, 'PAD (PNI)', hasPNI],
      [`<line x1="${lx - 0.3}" y1="${ly + 10.2}" x2="${lx + 2}" y2="${ly + 10.2}" class="pi"/>`, 'PAS/PAD (PI)', hasPI],
      [`<line x1="${lx - 0.3}" y1="${ly + 13.8}" x2="${lx + 2}" y2="${ly + 13.8}" class="pi-m"/>`, 'PAM (PI)', hasPI],
      [`<circle cx="${lx + 0.85}" cy="${ly + 17.4}" r="0.6" class="fc-d"/>`, 'FC', !!H_.fc],
      [`<line x1="${lx - 0.3}" y1="${ly + 21}" x2="${lx + 2}" y2="${ly + 21}" class="ref65"/>`, 'PAM 65', true],
    ];
    leg.forEach(([g, t, on], i) => {
      s += `<g class="${on ? '' : 'off'}">${g}<text x="${lx + 3.2}" y="${ly + i * 3.6}" class="leg">${t}${on ? '' : ' — absent'}</text></g>`;
    });
    return frame(h, 'HÉMODYNAMIQUE', s);
  }

  /* ---------- 2 & 3. Tableaux de paramètres ---------- */
  function rowLabel(y, h, label, unit) {
    return `<text x="${X_LBL + 1.2}" y="${y + h / 2 + 0.75}" class="lbl">${esc(label)}</text>
            <text x="${X_TA - 0.9}" y="${y + h / 2 + 0.65}" text-anchor="end" class="unit">${esc(unit || '')}</text>`;
  }
  function tableBlock(S, M, defs, title, extra) {
    const rowsH = defs.map((d) => (d.b ? PAIR : ROW));
    const h = rowsH.reduce((a, b) => a + b, 0) + (extra ? extra.h : 0);
    let s = grid(S, 0, h) + milestoneLines(S, M, 0, h);
    let y = 0;
    defs.forEach((d, i) => {
      const rh = rowsH[i];
      const label = d.halo ? `${M.haloShort} Fi / Fe` : d.label;
      const missing = !d.ra && !d.rb;
      s += `<g class="${missing ? 'row-na' : ''}">`;
      if (missing) s += `<rect x="${X_LBL}" y="${y}" width="${X_TA - X_LBL}" height="${rh}" class="na-bg"/>`;
      s += rowLabel(y, rh, label, d.unit);
      S.bins.forEach((t) => {
        const cx = S.x(t) + S.colW / 2;
        const a = binValue(d.ra, S, t), b = d.b ? binValue(d.rb, S, t) : null;
        if (d.b) {
          if (a) s += `<text x="${cx}" y="${y + 2.55}" text-anchor="middle" class="v ${flag(a.n, d.loA, d.hiA) ? 'alarm' : ''}">${fmtNum(a.n)}</text>`;
          if (b) s += `<text x="${cx}" y="${y + 5.25}" text-anchor="middle" class="v2 ${flag(b.n, d.loB, d.hiB) ? 'alarm' : ''}">${fmtNum(b.n)}</text>`;
        } else if (a) {
          s += `<text x="${cx}" y="${y + rh / 2 + 0.78}" text-anchor="middle" class="v ${flag(a.n, d.lo, d.hi) ? 'alarm' : ''}">${fmtNum(a.n)}</text>`;
        }
      });
      if (d.b) s += `<line x1="${X_TA}" y1="${y + rh / 2 + 0.1}" x2="${X_TOT}" y2="${y + rh / 2 + 0.1}" class="pair-sep"/>`;
      s += `</g><line x1="${X_LBL}" y1="${y + rh}" x2="${W}" y2="${y + rh}" class="row-sep"/>`;
      y += rh;
    });
    if (extra) s += extra.draw(y);
    return frame(h, title, s);
  }

  /* ---------- mode ventilatoire (bandeau) ---------- */
  function modeRow(S, M) {
    return {
      h: MODE_H,
      draw: (y) => {
        let s = rowLabel(y, MODE_H, 'Mode ventil.', '');
        const r = M.mode;
        if (!r) return `<rect x="${X_LBL}" y="${y}" width="${X_TA - X_LBL}" height="${MODE_H}" class="na-bg"/>` + s;
        const segs = [];
        r.pts.forEach((p, i) => {
          const t1 = r.pts[i + 1] ? r.pts[i + 1].t : p.t + C.binMin;
          const last = segs[segs.length - 1];
          if (last && last.v === p.raw) last.t1 = t1; else segs.push({ v: p.raw, t0: p.t, t1 });
        });
        segs.forEach((g) => {
          const a = Math.max(g.t0, S.t0), b = Math.min(g.t1, S.t1);
          if (b <= a) return;
          const x0 = S.x(a), x1 = S.x(b);
          const cls = /stand/i.test(g.v) ? 'm-sb' : /man|spont/i.test(g.v) ? 'm-sp' : /ps|cpap|ai/i.test(g.v) ? 'm-ps' : 'm-vc';
          s += `<rect x="${x0 + 0.15}" y="${y + 0.5}" width="${x1 - x0 - 0.3}" height="${MODE_H - 1}" rx="0.5" class="${cls}"/>`;
          const txt = trunc(g.v, 2.1, x1 - x0 - 1);
          if (x1 - x0 > 3) s += `<text x="${(x0 + x1) / 2}" y="${y + MODE_H / 2 + 0.68}" text-anchor="middle" class="mode-t">${esc(txt)}</text>`;
        });
        return s;
      },
    };
  }

  /* ---------- 4. Médicaments ---------- */
  function drugBlock(S, M, drugs, cont) {
    const h = DRUG_HEAD + Math.max(1, drugs.length) * DROW;
    let s = grid(S, DRUG_HEAD, h) + milestoneLines(S, M, DRUG_HEAD, h);
    s += `<rect x="${X_LBL}" y="0" width="${W - X_LBL}" height="${DRUG_HEAD}" class="head-bg"/>
          <text x="${X_LBL + 1.2}" y="2.55" class="lbl-s">Produit · unité${cont ? ' (suite)' : ''}</text>
          <text x="${X_TA + 1}" y="2.55" class="lbl-s">▾ bolus (dose) · ━ perfusion continue (débit)</text>
          <text x="${X_TOT + 11}" y="2.55" text-anchor="middle" class="lbl-s">Dose cumulée</text>`;
    if (drugs.some((d) => d.estimated)) s += `<text x="${X_TOT - 1}" y="2.55" text-anchor="end" class="unit">* arrêt de perfusion non renseigné : total estimé jusqu'à la sortie de salle · ? = fin inconnue</text>`;
    if (!drugs.length) s += `<text x="${X_TA + 2}" y="${DRUG_HEAD + 3.2}" class="unit">Aucun médicament sur cette période</text>`;
    drugs.forEach((d, i) => {
      const y = DRUG_HEAD + i * DROW;
      if (i % 2) s += `<rect x="${X_LBL}" y="${y}" width="${W - X_LBL}" height="${DROW}" class="zebra"/>`;
      const unit = d.infusion ? d.unit : d.unit;
      const name = trunc(d.name, 2.45, X_TA - X_LBL - 2.5 - tw(unit, 2) - 1);
      s += `<text x="${X_LBL + 1.2}" y="${y + 2.65}" class="lbl"><title>${esc(d.full)}</title>${esc(name)}</text>
            <text x="${X_TA - 0.9}" y="${y + 2.55}" text-anchor="end" class="unit">${esc(unit)}</text>`;
      if (d.infusion) {
        d.segs.forEach((g) => {
          const a = Math.max(g.t0, S.t0), b = Math.min(g.t1, S.t1);
          if (b < a) return;
          const x0 = S.x(a), x1 = S.x(b);
          s += `<line x1="${x0}" y1="${y + 2.95}" x2="${x1}" y2="${y + 2.95}" class="inf ${g.open ? 'open' : ''}"/>`;
          if (S.in(g.t0)) {
            s += `<line x1="${x0}" y1="${y + 0.6}" x2="${x0}" y2="${y + 3.5}" class="inf-tick"/>
                  <text x="${x0 + 0.5}" y="${y + 2.15}" class="dose">${fmtNum(g.v)}<title>${esc(g.alt)}</title></text>`;
          }
          if (g.open && S.in(g.t1)) s += `<text x="${x1 - 0.2}" y="${y + 2.4}" text-anchor="end" class="unit">?</text>`;
        });
      } else {
        let lastEnd = -99, alt = 0;
        d.pts.filter((p) => S.in(p.t)).forEach((p) => {
          const x = S.x(p.t);
          const txt = p.n != null ? fmtNum(p.n) : p.raw;
          alt = x < lastEnd ? 1 - alt : 0;
          s += `<path d="M${x - 0.65} ${y + 0.7}L${x + 0.65} ${y + 0.7}L${x} ${y + 1.9}Z" class="bolus"/>
                <text x="${x + 0.8}" y="${y + 2.75 + (alt ? 0.7 : 0)}" class="dose">${esc(txt)}</text>`;
          lastEnd = x + 0.9 + tw(txt, 2.2);
        });
      }
      const tot = d.totalAt(S.t1);
      s += tot.zero
        ? `<text x="${X_TOT + 21}" y="${y + 2.65}" text-anchor="end" class="unit">—</text>`
        : `<text x="${X_TOT + 21}" y="${y + 2.65}" text-anchor="end" class="tot">${esc(tot.txt)}${tot.est ? '*' : ''}</text>`;
      s += `<line x1="${X_LBL}" y1="${y + DROW}" x2="${W}" y2="${y + DROW}" class="row-sep"/>`;
    });
    return frame(h, h > 20 ? 'MÉDICAMENTS' : 'MÉDIC.', s);
  }

  /* ---------- 5. Événements ---------- */
  function eventBlock(S, M) {
    let s = grid(S, 0, EV_H) + milestoneLines(S, M, 0, EV_H);
    s += `<text x="${X_LBL + 1.2}" y="3.4" class="lbl">Événements</text><text x="${X_LBL + 1.2}" y="6.4" class="unit">n° → journal</text>`;
    const lv = [-99, -99];
    M.journal.filter((i) => S.in(i.t)).forEach((i) => {
      const x = S.x(i.t);
      const k = lv[0] <= lv[1] ? 0 : 1;
      const lvl = x - lv[0] > 3.4 ? 0 : x - lv[1] > 3.4 ? 1 : k;
      lv[lvl] = x;
      const cy = 2.1 + lvl * 3.6;
      const cls = 'ev-' + i.kind;
      s += i.kind === 'note'
        ? `<rect x="${x - 1.35}" y="${cy - 1.35}" width="2.7" height="2.7" rx="0.4" class="${cls}"/>`
        : `<circle cx="${x}" cy="${cy}" r="1.4" class="${cls}"/>`;
      s += `<text x="${x}" y="${cy + 0.65}" text-anchor="middle" class="ev-n ${cls}-t">${i.n}<title>${hhmm(i.t)} ${esc(i.label)}</title></text>`;
    });
    s += `<g class="ev-leg"><circle cx="${X_TOT + 2.5}" cy="1.9" r="0.9" class="ev-chrono"/><text x="${X_TOT + 4.1}" y="2.5" class="leg">Temps opératoire</text>
          <circle cx="${X_TOT + 2.5}" cy="4.2" r="0.9" class="ev-event"/><text x="${X_TOT + 4.1}" y="4.8" class="leg">Événement</text>
          <rect x="${X_TOT + 1.6}" y="5.6" width="1.8" height="1.8" rx="0.3" class="ev-note"/><text x="${X_TOT + 4.1}" y="7.1" class="leg">Note écrite</text></g>`;
    return frame(EV_H, '', s);
  }

  /* ---------- 6. Bilan entrées / sorties ---------- */
  function bilanBlock(S, M) {
    const defs = M.bilan;
    const hs = defs.map((d) => (d.textRe ? PAIR : ROW));
    const h = hs.reduce((a, b) => a + b, 0);
    let s = grid(S, 0, h) + milestoneLines(S, M, 0, h);
    let y = 0;
    defs.forEach((d, i) => {
      const rh = hs[i];
      if (i) y += hs[i - 1];
      if (!d.r && !d.rt) s += `<rect x="${X_LBL}" y="${y}" width="${X_TA - X_LBL}" height="${rh}" class="na-bg"/>`;
      s += rowLabel(y, rh, d.label, d.unit);
      if (d.textRe) {
        s += `<text x="${X_TA - 0.9}" y="${y + 5.2}" text-anchor="end" class="unit">commentaire</text>
              <line x1="${X_TA}" y1="${y + rh / 2 + 0.1}" x2="${X_TOT}" y2="${y + rh / 2 + 0.1}" class="pair-sep"/>`;
        const pts = d.rt ? d.rt.pts.filter((p) => p.raw) : [];
        pts.forEach((p, k) => {
          if (!S.in(p.t)) return;
          const x0 = S.x(p.t), x1 = k + 1 < pts.length ? Math.min(S.x(pts[k + 1].t), X_TOT) : X_TOT;
          s += `<line x1="${x0}" y1="${y + 3.3}" x2="${x0}" y2="${y + 5.7}" class="inf-tick"/>
                <text x="${x0 + 0.6}" y="${y + 5.2}" class="v2 txt">${esc(trunc(p.raw, 2.2, x1 - x0 - 1))}<title>${hhmm(p.t)} ${esc(p.raw)}</title></text>`;
        });
      }
      const vy = d.textRe ? y + 2.55 : y + ROW / 2 + 0.78;
      const fmt = (n) => (d.signed && n > 0 ? '+' : '') + fmtNum(n);
      if (d.r) {
        S.bins.forEach((t) => {
          const p = binValue(d.r, S, t);
          if (p) s += `<text x="${S.x(t) + S.colW / 2}" y="${vy}" text-anchor="middle" class="v">${fmt(p.n)}</text>`;
        });
        const upto = d.r.pts.filter((p) => p.n != null && p.t < S.t1);
        if (upto.length) {
          const v = d.agg === 'sum' ? upto.reduce((a, p) => a + p.n, 0) : upto[upto.length - 1].n;
          s += `<text x="${X_TOT + 21}" y="${vy}" text-anchor="end" class="tot">${fmt(v)} ${esc(d.unit)}</text>`;
        }
      }
      s += `<line x1="${X_LBL}" y1="${y + rh}" x2="${W}" y2="${y + rh}" class="row-sep"/>`;
    });
    return frame(h, 'BILAN E/S', s);
  }

  /* =======================================================================
   * Pages
   * ===================================================================== */
  function header(M, title, pageRef) {
    const a = M.admin;
    const ctx = [a.intervention, a.typeAnesth, a.salle && 'Salle ' + a.salle, M.date].filter(Boolean).join(' · ');
    return `<header class="phead">
      <div class="ph-title">Feuille d'anesthésie <b>${esc(title)}</b></div>
      <div class="ph-id">Patient <span class="blank">${esc(a.nom || '')}</span> IPP <span class="blank s">${esc(a.ipp || '')}</span></div>
      <div class="ph-ctx">${esc(ctx)}</div>
      <div class="ph-page">${pageRef}</div>
    </header>`;
  }
  const sheet = (inner, cls = '') => `<section class="sheet ${cls}">${inner}</section>`;

  function timelinePages(M) {
    const pages = [];
    const avail = H - HEAD_H - GAP;
    windows(M).forEach((w, wi, arr) => {
      const S = scale(w);
      const drugs = M.drugs; // tous les médicaments sur toutes les feuilles
      const respi = tableBlock(S, M, M.respi, 'RESPIRATOIRE', modeRow(S, M));
      const autres = tableBlock(S, M, M.autres, 'AUTRES');
      const ev = eventBlock(S, M), ax = axisBlock(S), bil = bilanBlock(S, M);
      const range = `${hhmm(S.t0)} → ${hhmm(S.t1)}${arr.length > 1 ? ` (période ${wi + 1}/${arr.length})` : ''}`;
      const drugsH = DRUG_HEAD + Math.max(1, drugs.length) * DROW;
      const rest = ax.h + respi.h + autres.h + ev.h + drugsH + bil.h + 7 * GAP;
      const g = avail - rest;
      if (g >= GRAPH_MIN) {
        pages.push({ range, blocks: [ax, graphBlock(S, M, Math.min(g, GRAPH_MAX)), respi, autres, ev, drugBlock(S, M, drugs), bil] });
        return;
      }
      // pas assez de place : page A (physiologie) + page(s) B (médicaments, bilan)
      const gA = Math.min(GRAPH_MAX_SPLIT, avail - (ax.h + respi.h + autres.h + ev.h + 5 * GAP));
      pages.push({ range, blocks: [ax, graphBlock(S, M, gA), respi, autres, ev] });
      const roomB = avail - (ax.h + ev.h + DRUG_HEAD + 3 * GAP);
      const per = Math.floor(roomB / DROW);
      const perWithBilan = Math.floor((roomB - bil.h - GAP) / DROW);
      let i = 0, cont = false;
      while (i < drugs.length || !cont) {
        const restN = drugs.length - i;
        if (restN <= perWithBilan) {
          pages.push({ range, blocks: [ax, ev, drugBlock(S, M, drugs.slice(i), cont), bil] });
          break;
        }
        const n = Math.min(per, restN);
        pages.push({ range, blocks: [ax, ev, drugBlock(S, M, drugs.slice(i, i + n), cont)] });
        i += n; cont = true;
        if (i >= drugs.length) { pages.push({ range, blocks: [ax, ev, bil] }); break; }
      }
    });
    return pages;
  }

  /* ---------- Page 1 ---------- */
  const NA = '<span class="na"></span>';
  const val = (v, unit) => (v != null && v !== '' ? `<span class="v">${esc(v)}${unit ? ' ' + esc(unit) : ''}</span>` : NA);
  const field = (k, v, cls = '') => `<div class="f ${cls}"><span class="k">${esc(k)}</span>${v}</div>`;
  const check = (label, state, detail) =>
    `<div class="ck ${state == null ? 'is-na' : ''}"><span class="box">${state ? '✓' : ''}</span><span class="ck-l">${esc(label)}</span>${detail ? `<span class="ck-d">${detail}</span>` : ''}</div>`;
  const sect = (title, body, cls = '') => `<div class="card ${cls}"><h3>${title}</h3>${body}</div>`;

  function page1(M) {
    const a = M.admin, ms = M.milestones, AW = M.airway, P = M.protections;
    const span = (k1, k2) => (ms[k1] != null && ms[k2] != null ? dur(ms[k2] - ms[k1]) : null);
    const t = (k) => (ms[k] != null ? hhmm(ms[k]) : null);
    const has = (r) => !!r;
    const H_ = M.hemo;

    const etiquette = `<div class="etiq">
      <div class="etiq-h">Étiquette patient</div>
      ${field('Nom / prénom', val(a.nom))}
      ${field('Né(e) le', val(a.ddn))}${field('Sexe', val(a.sexe))}
      ${field('IPP', val(a.ipp))}
    </div>`;

    const inter = sect('Intervention', `
      <div class="f big"><span class="k">Intitulé</span>${val(a.intervention)}</div>
      <div class="grid2">
        ${field('Date', val(M.date))}${field('Salle', val(a.salle))}
        ${field('Type d\'anesthésie', val(a.typeAnesth))}${field('Programmé / urgence', val(a.urgence))}
        ${field('ASA', val(a.asa))}${field('Allergies', val(a.allergies))}
        ${field('Poids', val(a.poids))}${field('Taille', val(a.taille))}
        ${field('IMC', val(a.imc))}${field('Jeûne', val(a.jeune))}
      </div>`, 'c-inter');

    const team = sect('Équipe', M.team.map((m) => field(m.label, val(m.value))).join(''), 'c-team');

    const horaires = sect('Horaires', `
      ${C.milestones.map((m) => field(m.label, val(t(m.key)))).join('')}
      <div class="sub">Durées</div>
      ${field('En salle', val(span('entree', 'sortie')))}
      ${field('Anesthésie', val(span('induction', 'sortie')))}
      ${field('Chirurgie', val(span('incision', 'finChir')))}`, 'c-hor');

    const checklists = sect('Check-lists', M.checklists.length
      ? M.checklists.map((c) => check(c.label, true, `<b>${hhmm(c.t)}</b>`)).join('')
      : check('Check-list HAS', null), 'c-ck');

    const monitor = sect('Monitorage', [
      check('ECG / FC', has(H_.fc) || null),
      check('PNI', has(H_.ni.S || H_.ni.M) || null, 'brassard : ' + NA),
      check('PA invasive (KT artériel)', has(H_.inv.S || H_.inv.M) || null, 'site : ' + NA),
      check('SpO₂', has(M.respi.find((d) => /SpO/.test(d.label)).ra) || null),
      check('Capnographie (EtCO₂)', has(M.respi.find((d) => /EtCO/.test(d.label)).ra) || null),
      check('Analyseur gaz / halogénés', has(M.respi.find((d) => d.halo).ra) || null, M.haloAgent ? esc(M.haloAgent) : ''),
      check('Température', has(M.autres[0].ra) || null, 'site : ' + NA),
      check('BIS / profondeur d\'anesthésie', has(M.autres[1].ra) || null),
      check('Curarimètre (TOF)', has(M.autres[2].ra) || null, 'site : ' + NA),
      check('Débit cardiaque (VES / IC)', has(M.autres[3].ra || M.autres[3].rb) || null, 'type : ' + NA),
    ].join(''), 'c-mon');

    const knownDisp = [
      ['VVP', /veineuse p[ée]riph|VVP/i], ['VVP n°2', null], ['KT artériel', /art[ée]ri/i],
      ['Voie veineuse centrale', /central|VVC/i], ['Sonde vésicale', /v[ée]sical/i], ['Sonde gastrique', /gastrique|SNG/i],
    ];
    const used = new Set();
    const disp = knownDisp.map(([lbl, re]) => {
      const d = re && M.dispositifs.find((x, i) => !used.has(i) && re.test(x.label) && used.add(i));
      if (!d) return check(lbl, null, re && /VVP/.test(lbl) ? 'calibre : ' + NA : '');
      const cal = (d.label.match(/\((\d+\s*G|\d+\s*Fr|\d+\s*Ch)\)/i) || [])[1];
      return check(d.label.replace(/\s*\([^)]*\)\s*$/, ''), true,
        [cal && `<b>${esc(cal)}</b>`, d.t != null && hhmm(d.t), d.value && esc(d.value)].filter(Boolean).join(' · '));
    }).join('') + M.dispositifs.filter((_, i) => !used.has(i)).map((d) => check(d.label, true, d.t != null ? hhmm(d.t) : '')).join('');

    const install = sect('Installation · protections', `
      ${field('Position', M.installation.length
        ? `<span class="v">${M.installation.map((p, i) => `${esc(p.label)} <small>${hhmm(p.t)}</small>`).join(' → ')}</span>` : NA)}
      ${field('Bras', NA)}
      ${check('Protection des points d\'appui', P.appuis)}
      ${check('Protection oculaire', P.oculaire)}
      ${check('Réchauffement actif', P.rechauff, 'type : ' + NA)}
      ${check('Bas / compression mollets', P.contention)}
      ${check('Plaque de bistouri', P.plaque, 'site : ' + NA)}
      <div class="sub">Abords &amp; dispositifs</div>
      ${disp}`, 'c-inst');

    const airway = sect('Voies aériennes · ventilation', `
      <div class="grid2">
        <div>
          ${check('Préoxygénation', AW.preox)}
          ${field('Ventilation au masque', val(AW.masque))}
          <div class="f f-col"><span class="k">Dispositif</span>
            <span class="inline">${C.airway.interfaceValues.map((o) => check(o.label, AW.interface.opts[o.key])).join('')}${
              AW.interface.autres.length
                ? check(`Autre (${AW.interface.autres.join(' / ')})`, true)
                : check('Autre', AW.interface.known ? false : null)}</span></div>
          ${field('Laryngoscope', val(AW.technique ? AW.technique + (AW.video ? ' (vidéo)' : '') : null))}
          ${field('Sonde n°', val(AW.sonde))}${field('Type de sonde', val(AW.sondeType))}
          ${check('Ballonnet / pression contrôlée', AW.ballonnet)}
        </div>
        <div>
          ${field('Cormack-Lehane', val(AW.cormack))}
          ${field('POGO', val(AW.pogo))}
          ${field('Intubation difficile', val(AW.difficile))}
          ${field('Nb de tentatives', val(AW.tentatives))}
          ${check('Mandrin / Eschmann', AW.eschmann)}
          ${check('Laryngoscopie atraumatique', AW.atraum)}
          ${field('Dents', val(AW.dents))}
          ${check('Auscultation bilatérale', AW.auscult)}
        </div>
      </div>
      <div class="sub">Ventilation</div>
      <div class="grid2">
        ${field('Respirateur', val(AW.respirateur))}${field('Halogéné', val(M.haloAgent))}
        ${field('Modes utilisés', val(AW.modes.join(', ') || null))}${field('Extubation (heure)', NA)}
      </div>
      ${AW.comments.length ? `<div class="raw"><span class="k">Commentaire saisi</span> ${AW.comments.map(esc).join(' — ')}</div>` : ''}`, 'c-aw');

    const alrRaw = M.alr.length
      ? `<div class="raw">${M.alr.map((r) => `<div><b>${esc(r.label)}</b> ${r.values.map(esc).join(' ; ')}</div>`).join('')}</div>`
      : '<div class="empty-note">Aucune ALR renseignée dans les données</div>';
    const alr = sect('Anesthésie loco-régionale', `
      ${alrRaw}
      ${field('Type de bloc', NA)}${field('Côté', NA)}
      ${field('Heure de réalisation', NA)}${field('Opérateur', NA)}
      <div class="inline">${check('Échoguidage', null)}${check('Neurostimulation', null)}${check('Cathéter', null)}</div>
      ${field('Aiguille', NA)}
      <div class="sub">Produits injectés</div>
      <table class="alr-t"><thead><tr><th>Molécule</th><th>Concentration</th><th>Volume (ml)</th><th>Adjuvant</th></tr></thead>
        <tbody>${'<tr><td></td><td></td><td></td><td></td></tr>'.repeat(3)}</tbody></table>
      ${field('Test / efficacité', NA)}${field('Incident', NA)}`, 'c-alr');

    return sheet(`${header(M, 'Données générales', 'p. 1/__N__')}
      <div class="p1-top">${etiquette}${inter}${team}${horaires}${checklists}</div>
      <div class="p1-main">${monitor}${install}${airway}${alr}</div>
      <div class="p1-bottom">${sect('Observations', '<div class="free"></div>', 'c-obs')}</div>`, 'p1');
  }

  /* ---------- Journal ---------- */
  function journalPage(M) {
    const kind = { chrono: 'Temps op.', event: 'Événement', note: 'Note' };
    const rows = M.journal.map((i) => `<tr class="k-${i.kind}">
      <td class="n"><span class="badge b-${i.kind}">${i.n}</span></td><td class="t">${hhmm(i.t)}</td>
      <td class="kd">${kind[i.kind]}</td><td class="lb">${esc(i.label)}</td><td class="src">${esc(i.src)}</td></tr>`).join('');
    return sheet(`${header(M, 'Journal', 'p. __N__/__N__')}
      <div class="jr">
        <div class="card jr-main"><h3>Journal des événements et données écrites</h3>
          <table class="jt"><thead><tr><th>N°</th><th>Heure</th><th>Type</th><th>Libellé</th><th>Source ORBIS</th></tr></thead>
          <tbody>${rows}</tbody></table>
          ${'<div class="jr-blank"></div>'}
        </div>
        <div class="jr-side">
          <div class="card grow"><h3>Transmissions SSPI</h3><div class="free"></div></div>
          <div class="card sign"><h3>Signatures</h3><div class="grid2"><div class="sig">Anesthésiste</div><div class="sig">IADE</div></div></div>
        </div>
      </div>`, 'pj');
  }

  /* ---------- Assemblage ---------- */
  function render(M) {
    const tl = timelinePages(M);
    const total = tl.length + 2;
    let html = page1(M);
    tl.forEach((p, i) => {
      html += sheet(`${header(M, `Surveillance per-opératoire · ${p.range}`, `p. ${i + 2}/${total}`)}
        <div class="blocks">${p.blocks.map((b) => b.svg).join('')}</div>`, 'pt');
    });
    html += journalPage(M);
    return html.replace(/__N__/g, total);
  }

  window.FA_RENDER = { render };
})();
