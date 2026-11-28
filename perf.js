/* Indicateurs de performance de l'équipe support (SLA) : regroupements par technicien, catégorie, jour, phase.
   + Historique FICTIF de démonstration (mode démo uniquement) : tickets synthétiques générés ici, jamais enregistrés.
   Les durées, l'adoption de l'IA et les écarts entre techniciens sont des HYPOTHÈSES de démonstration. */
import { STEPS } from "./tickets.js?v=2026112803";

const safe = (f, d) => { try { return f(); } catch { return d; } };
export const MODE_KEY = "novalia.mode";
export const isDemo = () => safe(() => localStorage.getItem(MODE_KEY), null) !== "reel";
export const setDemo = on => safe(() => localStorage.setItem(MODE_KEY, on ? "demo" : "reel"));
export const techList = () => safe(() => JSON.parse(localStorage.getItem("novalia.jeu.techniciens")), null) || ["Camille", "Yanis", "Léa"];

/* ----- objectifs SLA (hypothèses modifiables, enregistrées dans ce navigateur) ----- */
const SLA_KEY = "novalia.sla";
export const SLA_DEFAULT = { prise_min: 2, resolution_min: 10 };
export const getSLA = () => ({ ...SLA_DEFAULT, ...(safe(() => JSON.parse(localStorage.getItem(SLA_KEY)), null) || {}) });
export const setSLA = v => safe(() => localStorage.setItem(SLA_KEY, JSON.stringify(v)));

/* ----- technicien d'un ticket réel : le premier technicien qui a écrit ----- */
export function techOf(t) {
  if (t.technicien) return t.technicien;
  const m = (t.events || []).find(e => e.type === "message" && e.auteur === "technicien" && e.valeur);
  return m ? m.valeur : "Non attribué";
}

/* ----- historique fictif ----- */
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const PHASE_W = { lecture: .08, securite: .07, cadrage: .12, causes: .28, question: .17, diagnostic: .2, cloture: .08 };
const PHASE_W_IA = { lecture: .07, securite: .07, cadrage: .12, causes: .2, question: .18, diagnostic: .26, cloture: .1 };
let CACHE = null;
export function demoTickets(rubriques, techs) {
  const key = rubriques.join() + "|" + techs.join();
  if (CACHE && CACHE.key === key) return CACHE.list;
  const r = rng(20261128), pick = a => a[Math.floor(r() * a.length)], norm = () => (r() + r() + r() - 1.5) * 0.8;
  const base = {}; rubriques.forEach((k, i) => { base[k] = 360 + ((i * 97) % 5) * 75; });   // 6 à 11 min sans IA selon la catégorie
  const skill = {}; techs.forEach((n, i) => { skill[n] = [0.85, 1, 1.18, 0.95, 1.1, 1.05, 0.9, 1.25][i % 8]; });
  const now = Date.now(), DAY = 86400000, list = [];
  for (let d = 27; d >= 0; d--) {
    const date = new Date(now - d * DAY), wd = date.getDay(); if (wd === 0) continue;
    const n = wd === 6 ? 3 + Math.floor(r() * 3) : 6 + Math.floor(r() * 5);
    const adoption = 0.2 + (27 - d) / 27 * 0.6;                                              // l'équipe adopte l'IA au fil des semaines
    for (let i = 0; i < n; i++) {
      const rub = pick(rubriques), tech = pick(techs), ia = r() < adoption;
      const iaGain = ia ? 0.42 + r() * 0.2 : 1;                                             // avec IA : 42 à 62 % du temps sans IA
      const learn = ia ? 1 - (27 - d) / 27 * 0.08 : 1;
      const dur = Math.max(90, base[rub] * skill[tech] * iaGain * learn * (1 + norm()));
      const prise = Math.max(8, 35 + r() * 100 + (r() < 0.07 ? 200 : 0));
      const u = r(), status = u < 0.8 ? "resolu" : u < 0.89 ? "qualifie" : "escalade";
      const W = ia ? PHASE_W_IA : PHASE_W, phases = {};
      STEPS.forEach(s => { phases[s.k] = dur * W[s.k] * (0.8 + r() * 0.4); });
      if (status === "escalade") { phases.causes = phases.question = phases.diagnostic = 0; }
      const tokens = ia ? Math.round(1400 + r() * 1800) : 0;
      const rated = r() < 0.55, sat = status === "escalade" ? 3 + (r() < 0.5 ? 1 : 0) : Math.min(5, Math.max(1, Math.round(4.1 + (dur < 480 ? 0.5 : -0.3) + norm())));
      list.push({
        ticket_id: "D-" + String(list.length + 1).padStart(4, "0"), demo: true, canal: "demo", technicien: tech, rubrique: rub,
        mode: ia ? "avec_ia" : "sans_ia", status, closed: true, cycle_n1_clos: true, escalade: status === "escalade", niveau: status === "escalade" ? 2 : 1, duree_s: dur + prise, prise_en_charge_s: prise, phases,
        premier_contact: status === "resolu" && r() < 0.86, tokens, cost: tokens * 0.00000018, csat: rated ? sat : null,
        t_ms: date.setHours(8 + Math.floor(r() * 10), Math.floor(r() * 60), 0, 0)
      });
    }
  }
  CACHE = { key, list };
  return list;
}

/* ----- regroupements ----- */
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
export function stats(list, sla = getSLA()) {
  const closed = list.filter(t => t.closed), H = closed.filter(t => t.mode !== "avec_ia"), A = closed.filter(t => t.mode === "avec_ia");
  const inSla = a => a.length ? a.filter(t => t.duree_s <= sla.resolution_min * 60).length / a.length : null;
  const pr = list.filter(t => t.prise_en_charge_s !== null && t.prise_en_charge_s !== undefined);
  const avgH = avg(H.map(t => t.duree_s)), avgA = avg(A.map(t => t.duree_s));
  return {
    n: list.length, closed: closed.length, open: list.length - closed.length, nH: H.length, nA: A.length,
    iaShare: closed.length ? A.length / closed.length : null,
    avg: avg(closed.map(t => t.duree_s)), avgH, avgA, gain: avgH && avgA ? 1 - avgA / avgH : null,
    sla: inSla(closed), slaH: inSla(H), slaA: inSla(A),
    prise: avg(pr.map(t => t.prise_en_charge_s)), slaPrise: pr.length ? pr.filter(t => t.prise_en_charge_s <= sla.prise_min * 60).length / pr.length : null,
    fcr: closed.length ? closed.filter(t => t.premier_contact).length / closed.length : null,
    esc: closed.length ? closed.filter(t => t.escalade || t.status === "escalade").length / closed.length : null,
    costPer: A.length ? A.reduce((x, t) => x + (t.cost || 0), 0) / A.length : null,
    handleH: avg(H.map(t => Math.max(0, t.duree_s - (t.prise_en_charge_s || 0)))), handleA: avg(A.map(t => Math.max(0, t.duree_s - (t.prise_en_charge_s || 0)))),
    csat: avg(list.filter(t => t.csat).map(t => t.csat)), csatH: avg(H.filter(t => t.csat).map(t => t.csat)), csatA: avg(A.filter(t => t.csat).map(t => t.csat)),
    nAvis: list.filter(t => t.csat).length,
    fcrH: H.length ? H.filter(t => t.premier_contact).length / H.length : null, fcrA: A.length ? A.filter(t => t.premier_contact).length / A.length : null,
    escH: H.length ? H.filter(t => t.escalade || t.status === "escalade").length / H.length : null, escA: A.length ? A.filter(t => t.escalade || t.status === "escalade").length / A.length : null,
    tokens: list.reduce((x, t) => x + (t.tokens || 0), 0)
  };
}
export function groupBy(list, keyFn, order) {
  const m = new Map(); (order || []).forEach(k => m.set(k, []));
  list.forEach(t => { const k = keyFn(t); if (!m.has(k)) m.set(k, []); m.get(k).push(t); });
  return [...m.entries()].filter(([, a]) => a.length).map(([k, a]) => ({ key: k, list: a, s: stats(a) }));
}
export function phaseStats(list) {
  const closed = list.filter(t => t.closed);
  const pa = (sub, k) => avg(sub.filter(t => t.phases && t.phases[k] > 0).map(t => t.phases[k]));
  return STEPS.map(s => ({ ...s, h: pa(closed.filter(t => t.mode !== "avec_ia"), s.k), a: pa(closed.filter(t => t.mode === "avec_ia"), s.k) }));
}
export function daily(list, days) {
  const DAY = 86400000, end = new Date(); end.setHours(0, 0, 0, 0);
  const out = [];
  for (let d = days - 1; d >= 0; d--) {
    const t0 = end.getTime() - d * DAY, t1 = t0 + DAY, day = list.filter(t => t.closed && t.t_ms >= t0 && t.t_ms < t1);
    out.push({ t0, n: day.length, h: day.filter(t => t.mode !== "avec_ia").map(t => t.duree_s), a: day.filter(t => t.mode === "avec_ia").map(t => t.duree_s) });
  }
  // moyenne glissante sur 5 jours (lisse le bruit des petits volumes)
  return out.map((p, i) => { const w = out.slice(Math.max(0, i - 4), i + 1); return { ...p, mh: avg(w.flatMap(x => x.h)), ma: avg(w.flatMap(x => x.a)), share: p.n ? p.a.length / p.n : null }; });
}

/* ----- paramètres du directeur de l'excellence opérationnelle (hypothèses modifiables, enregistrées dans ce navigateur) ----- */
const DIR_KEY = "novalia.direction";
export const DIR_DEFAULT = () => ({
  techs: techList().map((n, i, a) => ({ nom: n, niveau: i === a.length - 1 && a.length > 1 ? 2 : 1, h_jour: 7, j_sem: 5, cout_h: n === a[a.length - 1] && a.length > 1 ? 45 : 38 })),
  couts: [
    { lib: "Développement et mise en place de l'agent (MVP)", nature: "ponctuel", montant: 3000, ia: true },
    { lib: "Formation des techniciens à l'outil", nature: "ponctuel", montant: 600, ia: true },
    { lib: "Supervision et maintenance de l'agent IA", nature: "mensuel", montant: 200, ia: true },
    { lib: "Hébergement Firebase (offre gratuite)", nature: "mensuel", montant: 0, ia: true },
    { lib: "Licence de l'outil de ticketing", nature: "mensuel", montant: 150, ia: false },
    { lib: "Téléphonie et postes de travail (par ticket)", nature: "ticket", montant: 0.4, ia: false }
  ],
  tarif_in: 0.075, tarif_out: 0.30, usd_eur: 0.92,
  volume: 800, adoption: 70, gain_prevu: 40, duree_ref_min: 10, csat_cible: 4.2, horizon: 12
});
export function getDir() { const d = DIR_DEFAULT(), v = safe(() => JSON.parse(localStorage.getItem(DIR_KEY)), null); return normDir(v ? { ...d, ...v } : d); }
// Niveaux des techniciens : 1 = support de premier niveau, 2 = experts qui reprennent les tickets escaladés.
// Anciens paramètres sans niveau : le dernier technicien de la liste devient N2 (proposition, modifiable dans les paramètres).
export function normDir(v) {
  const t = (v.techs || []).filter(x => x && x.nom);
  if (t.length && !t.some(x => x.niveau)) t.forEach((x, i) => { x.niveau = i === t.length - 1 && t.length > 1 ? 2 : 1; });
  t.forEach(x => { x.niveau = Number(x.niveau) === 2 ? 2 : 1; });
  v.techs = t; return v;
}
export function setDir(v) {
  safe(() => localStorage.setItem(DIR_KEY, JSON.stringify(v)));
  const names = (v.techs || []).map(t => t.nom).filter(Boolean);
  if (names.length) { safe(() => localStorage.setItem("novalia.jeu.techniciens", JSON.stringify(names))); safe(() => localStorage.setItem(LEVEL_KEY, JSON.stringify(Object.fromEntries(v.techs.filter(t => t.nom).map(t => [t.nom, t.niveau || 1]))))); }
}
export const LEVEL_KEY = "novalia.techniciens.niveaux";
export const techLevels = () => safe(() => JSON.parse(localStorage.getItem(LEVEL_KEY)), null) || {};

/* ----- création de valeur : coûts avec et sans IA, gains, retour sur investissement ----- */
export function finance(S, D, tokEurMonth) {
  const techs = D.techs.filter(t => t.nom), hMonth = t => (Number(t.h_jour) || 0) * (Number(t.j_sem) || 0) * 52 / 12;
  const teamH = techs.reduce((x, t) => x + hMonth(t), 0);
  const rate = teamH ? techs.reduce((x, t) => x + hMonth(t) * (Number(t.cout_h) || 0), 0) / teamH : 0;
  const sum = (nat, ia) => D.couts.filter(c => c.nature === nat && !!c.ia === ia).reduce((x, c) => x + (Number(c.montant) || 0), 0);
  const FIA = sum("mensuel", true), FN = sum("mensuel", false), PIA = sum("ticket", true), PN = sum("ticket", false), INV = sum("ponctuel", true) + sum("ponctuel", false);
  const V = Number(D.volume) || 0, a = (Number(D.adoption) || 0) / 100, g0 = (Number(D.gain_prevu) || 0) / 100;
  // durée de traitement du technicien (hors attente de prise en charge) : mesurée si possible, sinon hypothèse
  const dH = S.handleH || (Number(D.duree_ref_min) || 10) * 60, srcH = S.handleH ? "mesuré" : "hypothèse";
  const dAprev = dH * (1 - g0), dA = S.handleA || dAprev, srcA = S.handleA ? "mesuré" : "hypothèse (gain prévu)";
  const tok = S.costPer !== null && S.costPer !== undefined ? S.costPer * D.usd_eur : 2500 * (0.7 * D.tarif_in + 0.3 * D.tarif_out) / 1e6 * D.usd_eur;
  const pers = d => d / 3600 * rate;
  const nIA = V * a, nH = V - nIA;
  const parTicketH = pers(dH) + PN, parTicketA = pers(dA) + tok + PIA + PN + (nIA ? FIA / nIA : 0);
  const sans = V * (pers(dH) + PN) + FN;
  const avecOf = d => nIA * (pers(d) + tok + PIA + PN) + nH * (pers(dH) + PN) + FN + FIA;
  const avec = avecOf(dA), avecPrev = avecOf(dAprev);
  const gain = sans - avec, gainPrev = sans - avecPrev;
  const hLib = nIA * Math.max(0, dH - dA) / 3600, etp = hLib / (7 * 52 * 5 / 12);
  const capH = dH ? teamH * 3600 / dH : 0, capA = teamH * 3600 / (a * dA + (1 - a) * dH || 1);
  const H = Number(D.horizon) || 12, roi = INV ? (gain * H - INV) / INV : null, payback = gain > 0 ? INV / gain : null;
  const comp = {
    sans: { pers: pers(dH), ia: 0, autres: PN },
    avec: { pers: pers(dA), ia: tok + PIA + (nIA ? FIA / nIA : 0), autres: PN }
  };
  return { teamH, rate, FIA, FN, PIA, PN, INV, V, a, g0, dH, dA, dAprev, srcH, srcA, tok, tokEurMonth, parTicketH, parTicketA, sans, avec, avecPrev, gain, gainPrev, hLib, etp, capH, capA, H, roi, payback, comp,
    cumul: Array.from({ length: H + 1 }, (_, m) => m * gain - INV) };
}
