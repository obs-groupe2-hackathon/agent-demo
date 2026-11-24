/* Indicateurs de performance de l'équipe support (SLA) : regroupements par technicien, catégorie, jour, phase.
   + Historique FICTIF de démonstration (mode démo uniquement) : tickets synthétiques générés ici, jamais enregistrés.
   Les durées, l'adoption de l'IA et les écarts entre techniciens sont des HYPOTHÈSES de démonstration. */
import { STEPS } from "./tickets.js";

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
      // avis client (6 tickets sur 10 répondent) : hypothèse, meilleur quand le ticket est rapide et réglé
      const okv = status === "resolu" ? 1 : status === "qualifie" ? 0.5 : 0.5, fast = dur + prise <= 600;
      const g = Math.max(1, Math.min(5, Math.round(3.6 + (fast ? 0.7 : -0.2) + (okv === 1 ? 0.4 : -0.6) + (skill[tech] < 1 ? 0.2 : skill[tech] > 1.1 ? -0.2 : 0) + norm())));
      const csat = r() < 0.6 ? { g, ok: okv, r: Math.max(1, Math.min(5, Math.round((fast ? 4.5 : 3.3) + norm()))), c: Math.max(1, Math.min(5, Math.round(4.1 + norm()))), comment: "" } : null;
      list.push({
        ticket_id: "D-" + String(list.length + 1).padStart(4, "0"), demo: true, canal: "demo", technicien: tech, rubrique: rub,
        mode: ia ? "avec_ia" : "sans_ia", status, closed: true, duree_s: dur + prise, prise_en_charge_s: prise, phases,
        premier_contact: status === "resolu" && r() < 0.86, tokens, cost: tokens * 0.00000018, csat,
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
    esc: closed.length ? closed.filter(t => t.status === "escalade").length / closed.length : null,
    costPer: A.length ? A.reduce((x, t) => x + (t.cost || 0), 0) / A.length : null,
    tokens: list.reduce((x, t) => x + (t.tokens || 0), 0),
    csat: avg(list.filter(t => t.csat).map(t => t.csat.g)), csatH: avg(H.filter(t => t.csat).map(t => t.csat.g)), csatA: avg(A.filter(t => t.csat).map(t => t.csat.g)),
    csatN: list.filter(t => t.csat).length,
    fcrH: H.length ? H.filter(t => t.premier_contact).length / H.length : null, fcrA: A.length ? A.filter(t => t.premier_contact).length / A.length : null,
    escH: H.length ? H.filter(t => t.status === "escalade").length / H.length : null, escA: A.length ? A.filter(t => t.status === "escalade").length / A.length : null,
    tokPerA: A.length ? A.reduce((x, t) => x + (t.tokens || 0), 0) / A.length : null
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
