/* =========================================================================
 * Mapping "Ligne ORBIS" -> zones de la feuille.
 * C'est ici qu'on ajoute les variantes de libellés rencontrées dans
 * d'autres jeux de données (les regex sont testées sur la colonne
 * "Ligne ORBIS", sauf mention "rubrique").
 * ========================================================================= */
window.FA_CONFIG = {
  binMin: 5,            // largeur d'une colonne de tableau (minutes)
  maxWindowMin: 240,    // durée FIXE couverte par chaque feuille de surveillance (début à l'heure pile)

  /* ---------- Infos administratives (page 1) ---------- */
  admin: {
    nom:          /^(NOM|PATIENT|IDENTIT)/i,
    ipp:          /^(IPP|NIP)\b/i,
    ddn:          /(NAISSANCE|^DDN)/i,
    sexe:         /^SEXE/i,
    intervention: /^(INTITUL|INTERVENTION$|ACTE)/i,
    typeAnesth:   /^TYPE ANESTH/i,
    salle:        /^SALLE$/i,
    asa:          /^(SCORE )?ASA\b/i,
    poids:        /^POIDS/i,
    taille:       /^TAILLE$/i,
    imc:          /^IMC/i,
    allergies:    /ALLERG/i,
    urgence:      /(URGENCE|PROGRAMM)/i,
    jeune:        /J[EÊ]UNE/i,
  },
  team: [
    { label: 'Opérateur',          re: /^(OP[ÉE]RATEUR|CHIRURGIEN)/i },
    { label: 'Aide opératoire',    re: /^AIDE/i },
    { label: 'Anesthésiste',       re: /^(ANESTH[ÉE]SISTE|MAR$|M[ÉE]DECIN ANESTH)/i },
    { label: 'IADE',               re: /^IADE/i },
    { label: 'IBODE / circulante', re: /(IBODE|CIRCULANT|INFIRMI[EÈ]RE? DE BLOC)/i },
    { label: 'Interne',            re: /INTERNE/i },
  ],
  checklist:    /(CHECKLIST|CHECK-LIST|SECUBLOC|OUVSALLE)/i,
  installation: /^(INSTALLATION|POSITION)/i,

  /* ---------- Chronologie ---------- */
  chrono: { rubrique: /chrono/i, ligne: /^(TEMPS INTERV|CHRONO)/i },
  event:  { rubrique: /[ée]v[ée]nement/i, ligne: /^(EVENT|[ÉE]V[ÉE]NEMENT)/i },
  milestones: [
    { key: 'entree',    label: 'Entrée en salle',  re: /entr[ée]e (en )?salle/i },
    { key: 'induction', label: 'Induction',        re: /induction/i },
    { key: 'incision',  label: 'Incision',         re: /incision/i },
    { key: 'finChir',   label: 'Fin de chirurgie', re: /(fin (de )?(chir|interv)|fermeture|pansement)/i },
    { key: 'sortie',    label: 'Sortie de salle',  re: /(sortie|SSPI|r[ée]veil|transfert)/i },
  ],

  /* ---------- 1. Hémodynamique (graphique) ---------- */
  hemo: {
    fc: /^(FC|HR|FREQ(UENCE)? ?CARD)/i,
    // PAS/PAD/PAM : "(NINV)", "(PNI)", sans parenthèse => non invasive ; sinon invasive
    pa: /^PA\s*([SDM])\b\s*(?:\(([^)]*)\))?/i,
    paInvasiveAlt: /^(ART|ABP|IBP)\s*([SDM])/i,
  },

  /* ---------- 2. Respiratoire (tableau) ---------- */
  respi: [
    { label: 'SpO₂',      unit: '%',      a: /^SPO2$/i, lo: 94 },
    { label: 'EtCO₂',     unit: 'mmHg',   a: /^ETCO2$/i, hi: 45 },
    { label: 'Vt / FR',   unit: 'ml · /min', a: /^(VTE|VT EXP|VTI)$/i, aFallback: /^VT R[ÉE]GL/i, b: /^FR$/i },
    { label: 'Pcrête / PEP', unit: 'cmH₂O', a: /^(P\.? ?CR[ÊE]TE|PPEAK|PMAX)/i, b: /^(PEP|PEEP)$/i, hiA: 35 },
    { label: 'Pplat',     unit: 'cmH₂O',  a: /^(PPLAT|P\.? ?PLAT)/i, hi: 30 },
    { label: 'FiO₂ / FeO₂', unit: '%',    a: /^FIO2$/i, b: /^FEO2$/i },
    { label: 'Débit O₂ / Air', unit: 'L/min', a: /^(D[ÉE]BIT ?O2|DEBITO2|O2)$/i, b: /^(D[ÉE]BIT ?AIR|AIR)$/i },
    { label: 'Halogéné Fi / Fe', unit: '%', a: /^(FI HALO|FI ?(SEVO|DES|ISO))/i, b: /^(FE HALO|(FE|ET) ?(SEVO|DES|ISO))/i, halo: true },
    { label: 'MAC',       unit: '',       a: /^(MAC|CAM)$/i },
  ],
  modeVenti: /^MODE VENTI/i,
  haloAgent: /^HALOG/i,

  /* ---------- 3. Autres paramètres (tableau) ---------- */
  autres: [
    { label: 'Température', unit: '°C', a: /^(TEMP|T°)/i, lo: 36 },
    { label: 'BIS',         unit: '',   a: /^(BIS|ENTROPIE|SE)$/i },
    { label: 'TOF / TOF %', unit: '/4 · %', a: /^TOF$/i, b: /^TOF ?%|^TOF ?RATIO/i },
    { label: 'VES / IC',    unit: 'ml · L/min/m²', a: /^(VES|VS|SV)$/i, b: /^(IC|CI|INDEX CARD)/i },
  ],

  /* ---------- 4. Médicaments ---------- */
  drug: { rubrique: /(m[ée]dicament|solut|perfusion)/i, type: /m[ée]dicament/i },

  /* ---------- 6. Bilan entrées / sorties ---------- */
  bilan: [
    { label: 'Apports IV',  unit: 'ml',   re: /^APPORT(?!.*COM)/i, agg: 'sum', textRe: /^APPORT.*COM/i },
    { label: 'Diurèse',     unit: 'ml',   re: /^DIUR/i,            agg: 'sum' },
    { label: 'Saignements', unit: 'ml',   re: /(SAIGN|PERTES? SANG|ASPIRAT)/i, agg: 'sum' },
    { label: 'Hémocue',     unit: 'g/dl', re: /(H[ÉE]MOCUE|^HB$|H[ÉE]MOGLOB)/i, agg: 'last' },
    { label: 'Glycémie',    unit: 'g/l',  re: /(GLYC|DEXTRO)/i,    agg: 'last' },
    { label: 'Bilan',       unit: 'ml',   re: /^BILAN/i,           agg: 'last', signed: true },
  ],

  /* ---------- Page 1 : dispositifs, voies aériennes, ALR ---------- */
  dispositif: { rubrique: /(dispositif|drain|abord)/i, type: /dispositif/i },
  airway: {
    interface: /^INTERFACE/i,
    // Valeurs possibles de la ligne INTERFACE (testées dans l'ordre).
    // Une valeur qui ne correspond à aucune option est cochée "Autre (valeur brute)".
    interfaceValues: [
      { key: 'iot', label: 'IOT',            re: /intubation|\bIOT\b/i },
      { key: 'ml',  label: 'Masque laryngé', re: /masque laryng|^ML$|i-?gel|fastrach/i },
      { key: 'mf',  label: 'Masque facial',  re: /masque facial|^MF$/i },
      { key: 'vni', label: 'VNI',            re: /\bVNI\b|ventilation non invasive/i },
    ],
    comment:   /^COM.*INTUB/i,
    score:     /(SCORE INTUB|^POGO|^CORMACK)/i,
    technique: /^(INTUBATION|LARYNGO)/i,
    device:    /^(VDEVICE|RESPIRATEUR)/i,
    sonde:     /^SONDE( IOT| INTUB)?$/i,
  },
  alr: {
    rubrique: /(ALR|r[ée]gional)/i,
    ligne: /(ALR|RACHI|P[ÉE]RIDUR|BLOC (NERV|PLEX|F[ÉE]M|SCIA|INTERSC|AXILL|TAP|PEC|ESP))/i,
  },
};
