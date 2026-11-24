/* Modèle de création de valeur (tableau du directeur de l'Excellence opérationnelle).
   Paramètres modifiables (équipe, horaires, coûts horaires, lignes de coût, tarif des tokens, leviers, estimation initiale),
   enregistrés dans ce navigateur. Toutes les valeurs par défaut sont des HYPOTHÈSES de démonstration. */
const safe = (f, d) => { try { return f(); } catch { return d; } };
const KEY = "novalia.params";

export const COST_TYPES = { mensuel: "par mois", par_tech: "par technicien / mois", par_ticket: "par ticket", unique: "unique (investissement)" };

export function defaults(techs) {
  return {
    equipe: techs.map(n => ({ nom: n, debut: "09:00", fin: "17:30", pause: 60, jours: 5, cout_h: 38 })),
    couts: [
      { lib: "Licence outil de ticketing", type: "par_tech", montant: 25, ia: false },
      { lib: "Licence assistant IA", type: "par_tech", montant: 20, ia: true },
      { lib: "Hébergement Firebase (offre gratuite)", type: "mensuel", montant: 0, ia: true },
      { lib: "Maintenance et amélioration des prompts", type: "mensuel", montant: 150, ia: true },
      { lib: "Développement et intégration du MVP", type: "unique", montant: 4000, ia: true },
      { lib: "Formation des techniciens", type: "unique", montant: 600, ia: true }
    ],
    tokens: { prix_in: 0.075, prix_out: 0.30, part_in: 80, usd_eur: 0.92 },
    leviers: { volume: 1500, adoption: 80, gain_mode: "mesure", gain: 45, temps_tech: 100 },
    prevu: { gain: 30, volume: 1500, adoption: 70, cout_ia_mois: 400, sla: 85, csat: 4.2, invest: 5000 },
    a3: { ref: "NOV-IA-001", titre: "Agent IA d'assistance aux techniciens Novalia", pilote: "À confirmer avec l'équipe", sponsor: "À confirmer avec l'équipe",
      site: "Support technique Novalia Services (cas fictif)", equipe: "OBS Groupe 2", g0: "2026-11-17", g7: "2026-11-28", gate: "G3 · Démonstration" }
  };
}
export function load(techs) {
  const d = defaults(techs), s = safe(() => JSON.parse(localStorage.getItem(KEY)), null);
  if (!s) return d;
  return { ...d, ...s, tokens: { ...d.tokens, ...(s.tokens || {}) }, leviers: { ...d.leviers, ...(s.leviers || {}) }, prevu: { ...d.prevu, ...(s.prevu || {}) }, a3: { ...d.a3, ...(s.a3 || {}) },
    equipe: Array.isArray(s.equipe) && s.equipe.length ? s.equipe : d.equipe, couts: Array.isArray(s.couts) ? s.couts : d.couts };
}
export const save = p => safe(() => localStorage.setItem(KEY, JSON.stringify(p)));
export const reset = () => safe(() => localStorage.removeItem(KEY));

const hm = t => { const [h, m] = String(t || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
export const hoursPerDay = e => Math.max(0, (hm(e.fin) - hm(e.debut) - (Number(e.pause) || 0)) / 60);
export const hoursPerMonth = e => hoursPerDay(e) * (Number(e.jours) || 0) * 52 / 12;
export const tokenEur = (tokens, p) => tokens / 1e6 * ((p.part_in / 100) * p.prix_in + (1 - p.part_in / 100) * p.prix_out) * p.usd_eur;

/* S : statistiques mesurées (perf.js stats) ; tokMonth : tokens consommés ce mois-ci */
export function compute(P, S, tokMonth) {
  const team = P.equipe.filter(e => e.nom), nT = Math.max(1, team.length);
  const capH = team.reduce((x, e) => x + hoursPerMonth(e), 0), hT = capH / nT;
  const rate = capH ? team.reduce((x, e) => x + hoursPerMonth(e) * (Number(e.cout_h) || 0), 0) / capH : (team.reduce((x, e) => x + (Number(e.cout_h) || 0), 0) / nT);
  const L = P.leviers, f = (Number(L.temps_tech) || 100) / 100, V = Number(L.volume) || 0, a = (Number(L.adoption) || 0) / 100;
  const durH = S.avgH || 600, gainMes = S.avgH && S.avgA ? 1 - S.avgA / S.avgH : null;
  const gain = L.gain_mode === "mesure" && gainMes !== null ? gainMes : (Number(L.gain) || 0) / 100;
  const durA = durH * (1 - gain);
  const tokTicket = S.tokPerA || 2500, tokCostTicket = tokenEur(tokTicket, P.tokens);
  const sum = (ia, type) => P.couts.filter(c => !!c.ia === ia && c.type === type).reduce((x, c) => x + (Number(c.montant) || 0), 0);
  const ptH = sum(false, "par_ticket"), ptA = sum(true, "par_ticket");
  const fixedNon = sum(false, "mensuel") + sum(false, "par_tech") * nT, fixedIA = sum(true, "mensuel") + sum(true, "par_tech") * nT;
  const invest = sum(true, "unique") + sum(false, "unique");
  const cH = durH / 3600 * f * rate + ptH, cA = durA / 3600 * f * rate + ptH + ptA + tokCostTicket;
  const costWithout = V * cH + fixedNon;
  const timeSaved = V * a * (durH - durA) / 3600 * f * rate;
  const tokensMonthProj = V * a * tokCostTicket, perTicketIA = V * a * ptA;
  const iaCosts = tokensMonthProj + perTicketIA + fixedIA;
  const costWith = costWithout - timeSaved + iaCosts;
  const net = costWithout - costWith;
  const hoursFreed = V * a * (durH - durA) / 3600 * f;
  const loadH = V * durH / 3600 * f, loadA = V * ((1 - a) * durH + a * durA) / 3600 * f;
  const roi = invest + 12 * iaCosts > 0 ? (12 * net - invest) / (invest + 12 * iaCosts) : null;
  const payback = net > 0 ? invest / net : null;
  const perDay = (d, e) => d ? hoursPerDay(e) * 3600 / (d * f) : null;
  const avgDay = team.length ? team.reduce((x, e) => x + hoursPerDay(e), 0) / team.length : 7.5;
  // estimation initiale (business case)
  const pv = P.prevu, Vp = Number(pv.volume) || 0, ap = (Number(pv.adoption) || 0) / 100;
  const netPrevu = Vp * ap * durH * (Number(pv.gain) || 0) / 100 / 3600 * f * rate - (Number(pv.cout_ia_mois) || 0);
  return {
    nT, capH, hT, rate, f, V, a, durH, durA, gain, gainMes, tokTicket, tokCostTicket, cH, cA, fixedNon, fixedIA, invest,
    costWithout, costWith, timeSaved, tokensMonthProj, perTicketIA, iaCosts, net, hoursFreed, fte: hT ? hoursFreed / hT : null,
    loadH, loadA, occH: capH ? loadH / capH : null, occA: capH ? loadA / capH : null, roi, payback,
    capDayH: avgDay * 3600 / (durH * f), capDayA: avgDay * 3600 / (durA * f), perDay,
    tokMonth, tokMonthEur: tokenEur(tokMonth || 0, P.tokens), netPrevu
  };
}
