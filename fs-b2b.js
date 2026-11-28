/* Novalia · centre de service B2B (philosophie Field Service) : modèle commun au portail client, à la console
   omnicanale, au simulateur et au tableau de l'excellence opérationnelle.
   Compte (client) → contact → site → actif (équipement) → contrat et annexe (droits) → cas (ticket) → ordre de travail.
   Rien de nouveau dans Firestore : le canal, l'actif et la famille sont codés dans « rubrique » (b2b|canal|EQ|famille),
   l'ordre de travail dans des événements « etape » (ot_planifie, sur_site, cloture). Données du cas : fictives. */
import { derive, clock } from "./tickets.js?v=2026112806";
import { createEngine, LIB_ACTION, ACTIONS, norm } from "./agent-b2b.js?v=2026112806";
export { LIB_ACTION, ACTIONS, norm };

const ICON = {
  email: '<svg viewBox="0 0 24 24" width="16" height="16" style="width:16px;height:16px;display:inline-block;vertical-align:-3px;flex:none" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M3 6h18v12H3zM3 7l9 6 9-6"/></svg>',
  telephone: '<svg viewBox="0 0 24 24" width="16" height="16" style="width:16px;height:16px;display:inline-block;vertical-align:-3px;flex:none" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M5 3h4l2 5-3 2a12 12 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A18 18 0 0 1 3 5a2 2 0 0 1 2-2z"/></svg>',
  portail: '<svg viewBox="0 0 24 24" width="16" height="16" style="width:16px;height:16px;display:inline-block;vertical-align:-3px;flex:none" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M3 4h18v12H3zM8 20h8M12 16v4"/></svg>',
  appli: '<svg viewBox="0 0 24 24" width="16" height="16" style="width:16px;height:16px;display:inline-block;vertical-align:-3px;flex:none" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M7 2h10v20H7zM11 18h2"/></svg>',
  alarme: '<svg viewBox="0 0 24 24" width="16" height="16" style="width:16px;height:16px;display:inline-block;vertical-align:-3px;flex:none" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M12 3a6 6 0 0 1 6 6v4l2 3H4l2-3V9a6 6 0 0 1 6-6zM10 19a2 2 0 0 0 4 0"/></svg>'
};
export const CHANNELS = {
  email: { l: "E-mail", i: ICON.email }, telephone: { l: "Téléphone", i: ICON.telephone },
  portail: { l: "Portail client", i: ICON.portail }, appli: { l: "Appli technicien", i: ICON.appli }
};
export const CASE_CANAL = { EMAIL: "email", TELEPHONE: "telephone", PORTAIL_CLIENT: "portail", APPLI_TECHNICIEN: "appli" };
const CANAL_CASE = Object.fromEntries(Object.entries(CASE_CANAL).map(([a, b]) => [b, a]));
export const FAM = { CHD: "Chaudière", CF: "Chambre froide", GE: "Groupe électrogène", CTA: "Centrale de traitement d'air", OND: "Onduleur", CMP: "Compresseur", PA: "Porte automatique", PMP: "Pompe" };
const SPEC = { CF: "Froid", CHD: "CVC / chauffage", CTA: "CVC / chauffage", GE: "Électricité / énergie", OND: "Électricité / énergie", CMP: "Air comprimé / mécanique", PMP: "Air comprimé / mécanique", PA: "Portes / fermetures" };
const REGION = { "85": "Vendée", "16": "Charente", "17": "Charente-Maritime", "79": "Deux-Sèvres / Vienne", "86": "Deux-Sèvres / Vienne" };
// Délai de première réponse : hypothèse de pilotage (non fixée par les conditions générales du cas), modifiable
export const REPONSE_H = { PREMIUM: 0.5, CONFORT: 1, ESSENTIEL: 4 };
export const PLAGE = { PREMIUM: "24 h / 24, 7 j / 7, astreinte", CONFORT: "Lun–sam 7 h–20 h", ESSENTIEL: "Lun–ven 8 h–18 h" };
export const PROCESS = [
  { k: "nouveau", t: "Nouveau" }, { k: "qualification", t: "Qualification" }, { k: "droits", t: "Droits et contrat" },
  { k: "diagnostic", t: "Diagnostic" }, { k: "ot_planifie", t: "Intervention planifiée" }, { k: "sur_site", t: "Sur site" }, { k: "cloture", t: "Clôture" }
];

export const rubOf = (ch, eqId, fam) => `b2b|${ch}|${eqId || "-"}|${fam || "-"}`;
export function parseRub(r) { const p = String(r || "").split("|"); return p[0] === "b2b" ? { ch: p[1], eq: p[2] === "-" ? null : p[2], fam: p[3] === "-" ? null : p[3] } : null; }
export const isB2B = t => !!parseRub(t.rubrique);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmtH = h => h === null || h === undefined || !isFinite(h) ? "–" : h < 1 ? Math.round(h * 60) + " min" : h < 48 ? (Math.round(h * 10) / 10).toString().replace(".", ",") + " h" : Math.round(h / 24 * 10) / 10 + " j";
export const isoLocal = ms => { const d = new Date(ms), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

let CASE = null;
export function loadCase() {
  if (!CASE) CASE = fetch("data/orange/orange.json?v=2026112806").then(r => r.json()).then(D => {
    const E = createEngine(D);
    const contact = Object.fromEntries(D.contacts.map(c => [c.contact_id, c]));
    const interne = Object.fromEntries(D.internes.map(u => [u.user_id, u]));
    const eqByClient = {}; D.equipements.forEach(e => (eqByClient[e.client_id] = eqByClient[e.client_id] || []).push(e));
    const sitesByClient = {}; D.sites.forEach(s => (sitesByClient[s.client_id] = sitesByClient[s.client_id] || []).push(s));
    return { D, E, contact, interne, eqByClient, sitesByClient };
  });
  return CASE;
}

/* Droits d'un actif à une date : contrat actif et date d'entrée dans l'annexe */
export function droits(C, eqId, ms = Date.now()) {
  const k = C.E.contratActif(eqId, ms), any = C.E.contratQuelconque(eqId);
  const k2 = k || any, a = k2 ? (C.D.annexes[k2.contrat_id] || []).find(([e]) => e === eqId) : null;
  return { contrat: k, contratConnu: any, depuis: a ? a[1] : null, couvert: !!k };
}

/* Entrée de l'agent (format d'un ticket du cas) à partir d'un cas de la console */
export function caseInput(C, t) {
  if (t.cas_id) { const ct = C.D.tickets.find(x => x.ticket_id === t.cas_id); if (ct) return ct; }
  const r = parseRub(t.rubrique) || {}, eq = r.eq && C.E.eqs[r.eq];
  // tous les messages du demandeur (un appel en ligne se précise au fil de la conversation)
  const said = (t.events || []).filter(e => e.type === "message" && e.auteur === "client").map(e => e.texte).join("\n");
  return { ticket_id: t.ticket_id, date_creation: isoLocal(t.t_ms), usage: String(t.client_numero).startsWith("CLI") ? "CLIENT" : "INTERNE", canal: CANAL_CASE[r.ch] || "PORTAIL_CLIENT",
    emetteur: t.client_email, objet: t.sujet, champs_formulaire: eq ? { site_selectionne: eq.site_id, equipement_selectionne: eq.equipement_id } : {}, message: said || t.sujet };
}

/* Décisions de l'agent pour une liste de cas (ordre chronologique : doublons) */
export async function decideAll(C, list, opts = {}) {
  const out = {}, prior = [];
  for (const t of [...list].sort((a, b) => a.t_ms - b.t_ms)) {
    const inp = caseInput(C, t);
    // une copie du même ticket du jeu (autre démonstration, autre simulation) n'est pas un doublon
    const r = await C.E.decide(inp, { prior: t.cas_id ? prior.filter(p => p._cas !== t.cas_id) : prior, llm: opts.llm || null, budgetAppels: opts.llm ? 1 : 0 });
    // criticité fixée avant le calcul du délai (ex. sécurité §2) : délai contractuel de la formule
    if (r.criticite && !r.sla_h) { const k = r.contrat ? C.D.contrats.find(x => x.contrat_id === r.contrat) : C.E.contexte(inp).contrat; if (k) { r.sla_h = C.E.SLA[k.formule][r.criticite]; r.contrat = r.contrat || k.contrat_id; } }
        prior.push({ ...r, _t: new Date(inp.date_creation).getTime(), _cas: t.cas_id || null }); out[t.ticket_id] = r;
  }
  return out;
}

/* Technicien proposé : spécialité de la famille et région du site, puis charge (OT ouverts) */
export function proposeTech(C, eq, charge = {}) {
  const site = eq && C.E.sites[eq.site_id], reg = site ? REGION[String(site.code_postal).slice(0, 2)] : null, sp = eq ? SPEC[eq.famille] : null;
  const techs = C.D.internes.filter(u => u.profil === "TECHNICIEN");
  const score = u => (u.specialite === sp ? 0 : u.specialite === "Polyvalent" ? 2 : 4) + (u.region === reg ? 0 : 3) + (charge[u.user_id] || 0) * 0.6;
  return techs.slice().sort((a, b) => score(a) - score(b))[0];
}
export const expertFor = (C, eq, charge = {}) => { const f = eq && eq.famille; return f === "CF" ? C.interne["EXP-FROID"] : ["GE", "OND"].includes(f) ? C.interne["EXP-ELEC"] : ["CMP", "PMP", "PA"].includes(f) ? C.interne["EXP-MECA"] : proposeTech(C, eq, charge); };

/* État Field Service d'un cas : canal, actif, ordre de travail, SLA */
export function fsState(t, dec, C) {
  const r = parseRub(t.rubrique) || {}, v = t.vitesse || 1, simS = ms => ms * v / 1000;
  const ev = t.events || [];
  let wo = null, onsite = null, woEnd = null, n2 = false, live = null, aff = null, enRoute = null;
  ev.forEach(e => {
    if (e.type === "etape" && e.valeur === "ot_planifie") { try { wo = { ...JSON.parse(e.texte), t: e.t_ms }; } catch { wo = { t: e.t_ms }; } }
    if (e.type === "etape" && e.valeur === "ot_planifie") { onsite = null; enRoute = null; woEnd = null; }
    if (e.type === "etape" && e.valeur === "en_route") enRoute = e.t_ms;
    if (e.type === "etape" && e.valeur === "sur_site") onsite = e.t_ms;
    if (e.type === "etape" && e.valeur === "cloture") woEnd = e.t_ms;
    if (e.type === "statut" && e.valeur === "escalade") n2 = true;
    if (e.type === "etape" && e.valeur === "appel_en_cours") live = e.t_ms;
    if (e.type === "etape" && e.valeur === "appel_termine") live = null;
    if (e.type === "etape" && e.valeur === "affectation") { try { aff = { ...JSON.parse(e.texte), t: e.t_ms }; } catch {} }
  });
  const eqId = r.eq || (dec && dec.equipement) || null, eq = eqId && C ? C.E.eqs[eqId] : null;
  const formule = dec && dec.contrat ? (C ? (C.D.contrats.find(k => k.contrat_id === dec.contrat) || {}).formule : null) : null;
  const needsWO = !!dec && ["DIAGNOSTIC", "ESCALADE_EXPERT"].includes(dec.action) && !!dec.sla_h && dec.couverture !== "CAUSE_HORS_CONTRAT";
  const now = clock(), age = Math.max(0, simS(((t.closed ? (t.events.filter(e => e.type === "statut").slice(-1)[0] || {}).t_ms : null) || now) - t.t_ms));
  let kind, target, measure, done;
  if (needsWO) {
    kind = "intervention"; target = dec.sla_h * 3600;
    if (wo && wo.debut_min !== undefined) { measure = wo.debut_min * 60; done = true; } else { measure = Math.max(0, simS(now - t.t_ms)); done = false; }
  } else {
    kind = "reponse"; target = (REPONSE_H[formule] || 1) * 3600;
    if (t.prise_en_charge_s !== null && t.prise_en_charge_s !== undefined) { measure = t.prise_en_charge_s; done = true; } else { measure = Math.max(0, simS(now - t.t_ms)); done = false; }
  }
  const ratio = measure / target;
  const state = done ? (ratio <= 1 ? "respecte" : "non_respecte") : (ratio > 1 ? "depasse" : ratio > 0.75 ? "risque" : "ok");
  let phase = "nouveau";
  if (t.step || t.status !== "nouveau") phase = "qualification";
  if (ev.some(e => e.type === "etape" && e.valeur === "droits")) phase = "droits";
  if (ev.some(e => e.type === "etape" && e.valeur === "diagnostic")) phase = "diagnostic";
  if (wo) phase = "ot_planifie"; if (onsite) phase = "sur_site"; if (t.closed) phase = "cloture";
  const label = t.closed ? (t.status === "resolu" ? "Résolu" : "Clos sans intervention") : t.status === "escalade" ? "Attente niveau 2" : t.status === "attente_client" ? "Attente client" : onsite ? "Technicien sur site" : enRoute ? "Technicien en route" : wo ? "Intervention planifiée" : t.status === "nouveau" ? "Nouveau" : "En qualification";
  const owner = aff && aff.agent ? aff.agent : (() => { const m = ev.find(e => e.type === "message" && e.auteur === "technicien"); return m ? String(m.valeur).split("|")[0] : null; })();
  const base = { closed: t.closed, status: t.status, live, needsWO, wo, dec, eq, diag: ev.some(e => e.type === "etape" && e.valeur === "diagnostic") };
  const file = fileOf(base, aff);
  return { enRoute, live, liveS: live ? simS(now - live) : null, aff, owner, file, ch: r.ch, eqId, fam: r.fam || (eq && eq.famille), eq, wo, onsite, woEnd, n2, needsWO, kind, target, measure, done, ratio, state, remaining: target - measure, phase, label, age,
    ftf: t.closed && t.status === "resolu" && !n2 && ev.filter(e => e.type === "etape" && e.valeur === "ot_planifie").length <= 1, sim: t.canal === "simulateur" };
}
export const SLA_LBL = { ok: "Dans les délais", risque: "À risque", depasse: "Dépassé", respecte: "Respecté", non_respecte: "Non respecté" };

/* Cas B2B dérivés du bus */
export function b2bList(bus, { sim = "tous" } = {}) {
  const ev = bus.events();
  return bus.tickets().filter(isB2B).filter(t => sim === "tous" || (sim === "reel" ? t.canal !== "simulateur" : t.canal === "simulateur")).map(t => derive(t, ev));
}

/* Création d'un cas depuis un ticket du jeu Orange (appel, e-mail, portail, appli technicien) */
export async function injectCase(bus, C, ct, opts = {}) {
  const ch = opts.ch || CASE_CANAL[ct.canal] || "email";
  const cx = C.E.contexte(ct), c = cx.contact, u = cx.interne;
  const who = c ? { p: c.prenom, n: c.nom, num: c.client_id, mail: c.email } : u ? { p: u.prenom, n: u.nom, num: u.user_id, mail: u.user_id.toLowerCase() + "@novalia.example" } : { p: "", n: "Demandeur non identifié", num: "–", mail: String(ct.emetteur).slice(0, 100) };
  const eq = cx.eq;
  const t = await bus.createTicket({ client_nom: who.n, client_prenom: who.p, client_numero: who.num, client_email: who.mail, rubrique: rubOf(ch, eq && eq.equipement_id, eq && eq.famille),
    sujet: ct.objet || "Demande", contexte: `${cx.client ? cx.client.raison_sociale : "Compte à identifier"} · ${CHANNELS[ch].l}${ct.ticket_id ? " · cas " + ct.ticket_id + " du jeu Orange" : ""}`, cas_id: ct.ticket_id, canal: opts.sim ? "simulateur" : "portail", vitesse: 1 });
  await bus.addEvent({ ticket_id: t.ticket_id, type: "message", auteur: "client", valeur: ch, texte: (ch === "telephone" ? "Appel transcrit : " : "") + ct.message });
  return t;
}

/* ----- Files d'attente : routage automatique (ordre des règles), transfert manuel possible avant diagnostic ----- */
export const QUEUES = [
  { k: "en_ligne", t: "Appels en ligne", d: "Conversation téléphonique en cours", lv: 1 },
  { k: "accueil", t: "Accueil · à qualifier", d: "Actif non identifié ou demande à préciser", lv: 1 },
  { k: "froid", t: "Froid", d: "Chambres froides", lv: 1, fam: ["CF"] },
  { k: "cvc", t: "CVC · chauffage", d: "Chaudières, centrales de traitement d'air", lv: 1, fam: ["CHD", "CTA"] },
  { k: "energie", t: "Énergie", d: "Groupes électrogènes, onduleurs", lv: 1, fam: ["GE", "OND"] },
  { k: "meca", t: "Mécanique · fermetures", d: "Compresseurs, pompes, portes", lv: 1, fam: ["CMP", "PMP", "PA"] },
  { k: "n2", t: "Niveau 2 · experts", d: "Escalades, cas critiques à valider", lv: 2 },
  { k: "planif", t: "Planification", d: "Diagnostic posé, intervention à planifier", lv: 1 },
  { k: "terrain", t: "Interventions en cours", d: "Ordre de travail planifié ou technicien sur site", lv: 1 },
  { k: "attente", t: "Attente client", d: "Précision demandée au client", lv: 1 },
  { k: "devis", t: "Devis · commercial", d: "Hors contrat ou cause exclue", lv: 1 }
];
export const QLBL = Object.fromEntries(QUEUES.map(q => [q.k, q.t]));
export function fileOf(b, aff) {
  if (b.closed) return null;
  if (b.live) return "en_ligne";
  if (b.status === "escalade") return "n2";
  if (b.status === "attente_client") return "attente";
  if (b.wo) return "terrain";
  if (b.dec && (b.dec.action === "HORS_CONTRAT" || b.dec.couverture === "CAUSE_HORS_CONTRAT") && !b.diag) return aff && aff.file ? aff.file : "devis";
  if (b.diag && b.needsWO) return "planif";
  if (aff && aff.file) return aff.file;
  if (!b.eq) return "accueil";
  const q = QUEUES.find(x => x.fam && x.fam.includes(b.eq.famille)); return q ? q.k : "accueil";
}

/* ----- Base de connaissance : articles des procédures (section par code défaut) ----- */
export function kbArticles(C, fam, code) {
  const list = C.D.codes.filter(c => c.famille === fam).map(c => {
    const [pid, k] = c.procedure.split("§"), sec = (C.D.procedures[pid] || {}).sections ? C.D.procedures[pid].sections[k] : null; if (!sec) return null;
    const ver = /\*\*Vérifications\*\*\s*\n\n([\s\S]*?)\n\n/.exec(sec.texte || "");
    return { id: c.procedure, code: c.code, titre: sec.titre, crit: c.criticite_base, critAct: c.criticite_activite_critique, symptomes: sec.symptomes, question: sec.question,
      verifs: ver ? ver[1].split("\n").map(l => l.replace(/^\d+\.\s*/, "").trim()).filter(Boolean) : [], regles: sec.regles || [] };
  }).filter(Boolean);
  return list.sort((a, b) => (b.code === code) - (a.code === code));
}
export const piecesFam = (C, fam) => C.D.pieces.filter(p => String(p.familles).split(/[,; ]+/).includes(fam));
export const pieceRefs = s => String(s || "").split(/[+,;]| et /).map(x => x.trim()).filter(x => /^[A-Z0-9][A-Z0-9-]+$/.test(x));

/* ----- Processus métier (barre d'étapes) : où en est le cas, où en est l'ordre de travail ----- */
const done = (t, k) => (t.events || []).some(e => e.type === "etape" && e.valeur === k);
const firstT = (t, f) => { const e = (t.events || []).find(f); return e ? e.t_ms : null; };
export function bpfCase(t, f, d = {}) {
  const ev = t.events || [], techMsg = ev.some(e => e.type === "message" && (e.auteur === "technicien" || e.auteur === "ia"));
  // décision acquise : cas qualifié ou résolu, ou diagnostic posé hors attente du client et hors validation N2
  const decided = ["qualifie", "resolu"].includes(t.status) || (done(t, "diagnostic") && !["escalade", "attente_client"].includes(t.status));
  const interv = f.needsWO || !!f.wo;
  const S = [
    { k: "reception", t: "Réception", items: [{ t: "Canal identifié : " + ({ email: "e-mail", telephone: "téléphone", portail: "portail", appli: "appli technicien" }[f.ch] || "?"), ok: !!f.ch }, { t: "Rangé dans une file d'attente", ok: !!f.file || t.closed }, { t: "Pris en charge, 1re réponse au client", ok: techMsg }], ok: techMsg || t.status !== "nouveau" },
    { k: "qualif", t: "Qualification", items: [{ t: "Sécurité des personnes vérifiée", ok: done(t, "droits") }, { t: "Droits du demandeur contrôlés", ok: done(t, "droits") }, { t: "Doublon recherché", ok: done(t, "droits") }, { t: "Actif identifié", ok: !!f.eq }, { t: "Contrat et couverture vérifiés", ok: done(t, "droits") }], ok: done(t, "droits") || decided },
    { k: "decision", t: "Décision", items: [{ t: "Action retenue" + (d.action ? " : " + ({ DIAGNOSTIC: "diagnostic", DEMANDE_PRECISION: "demande de précision", ESCALADE_EXPERT: "escalade expert", HORS_CONTRAT: "hors contrat", DOUBLON: "doublon", REFUS_DROITS: "refus (droits)" }[d.action]) : ""), ok: decided }, { t: "Priorité et délai contractuel" + (d.criticite ? ` : ${d.criticite}${d.sla_h ? ", " + d.sla_h + " h" : ""}` : ""), ok: decided && !!d.criticite }, { t: "Client informé de la décision", ok: decided && techMsg }], ok: decided },
    { k: "interv", t: "Intervention", skip: decided && !interv, items: [{ t: "Ordre de travail planifié", ok: !!f.wo }, { t: "Technicien en route", ok: !!f.enRoute || !!f.onsite || !!f.woEnd }, { t: "Technicien sur site", ok: !!f.onsite || !!f.woEnd }, { t: "Intervention terminée, compte rendu", ok: !!f.woEnd }], ok: !!f.woEnd },
    { k: "cloture", t: "Clôture", items: [{ t: "Cas clos", ok: t.closed }, { t: "Satisfaction du client", ok: !!t.csat }], ok: t.closed }
  ];
  let cur = S.findIndex(x => !x.ok && !x.skip); if (cur < 0) cur = S.length - 1;
  const stamps = { reception: t.t_ms, qualif: firstT(t, e => e.type === "etape" && e.valeur === "qualification") || firstT(t, e => e.type === "message" && e.auteur === "technicien"), decision: firstT(t, e => e.type === "etape" && e.valeur === "droits"), interv: firstT(t, e => e.type === "etape" && e.valeur === "ot_planifie") || firstT(t, e => e.type === "etape" && e.valeur === "diagnostic"), cloture: firstT(t, e => e.type === "etape" && e.valeur === "cloture") };
  S.forEach((x, i) => { x.state = x.skip ? "skip" : x.ok && i !== cur ? "done" : i === cur ? (t.closed ? "done" : "cur") : "todo"; x.since = stamps[x.k] || null; });
  const next = t.closed ? (t.csat ? "Terminé" : "En attente de la note du client") : ({ reception: "Prendre en charge et répondre au client", qualif: "Vérifier sécurité, droits, doublon et contrat", decision: t.status === "attente_client" ? "Attendre la réponse du client" : t.status === "escalade" ? "Validation par le niveau 2" : "Appliquer la décision (copilote ou manuelle)", interv: !f.wo ? "Planifier l'intervention" : !f.enRoute && !f.onsite ? "Technicien : partir en intervention" : !f.onsite ? "Technicien : arrivée sur site" : "Technicien : terminer et rédiger le compte rendu", cloture: "Clore le cas" })[S[cur].k];
  return { stages: S, cur, next, pct: Math.round(S.filter(x => x.state === "done" || x.state === "skip").length / S.length * 100) };
}
export function bpfWO(t, f) {
  const S = [["nonplan", "Non planifié", !!f.wo], ["plan", "Planifié", !!f.enRoute || !!f.onsite || !!f.woEnd], ["route", "En route", !!f.onsite || !!f.woEnd], ["site", "Sur site", !!f.woEnd], ["fin", "Terminé", !!f.woEnd]].map(([k, l, ok]) => ({ k, t: l, ok }));
  let cur = S.findIndex(x => !x.ok); if (cur < 0) cur = S.length - 1;
  S.forEach((x, i) => x.state = i < cur ? "done" : i === cur ? (f.woEnd ? "done" : "cur") : "todo");
  return { stages: S, cur, label: f.woEnd ? "Terminé" : S[cur].t };
}
export function bpfMini(b) { return `<span class="bpfm" title="${b.stages.map(s => s.t + (s.state === "done" ? " ✓" : s.state === "cur" ? " (en cours)" : s.state === "skip" ? " (sans objet)" : "")).join(" → ")}">${b.stages.map(s => `<i class="${s.state}"></i>`).join("")}</span>`; }
export const parseDuree = s => { const m = /([\d.,]+)\s*h/.exec(String(s || "")); return m ? Number(m[1].replace(",", ".")) : 2; };

/* ----- Cas similaires, fusion et incident de masse ----- */
const STOP = new Set("bonjour merci notre votre nous vous avec pour dans depuis cette sont plus est une des les sur pas que qui code site".split(" "));
const words = s => new Set(norm(s).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 3 && !STOP.has(w)));
const firstMsg = t => ((t.events || []).find(e => e.type === "message" && e.auteur === "client") || {}).texte || t.sujet || "";
export function mergedInto(t) { const e = (t.events || []).filter(x => x.type === "etape" && x.valeur === "fusion").slice(-1)[0]; if (!e) return null; try { return JSON.parse(e.texte).parent; } catch { return null; } }
/* Score de similarité entre deux cas (0 à 1) et raisons : même actif, même site, même famille, même code, même contact, mots communs, proximité dans le temps */
export function similarity(C, a, b, da = {}, db = {}) {
  const fa = fsState(a, da, C), fb = fsState(b, db, C), why = []; let s = 0;
  const dt = Math.abs(a.t_ms - b.t_ms) * Math.max(a.vitesse || 1, b.vitesse || 1) / 3600000;
  if (dt > 168) return { s: 0, why };
  if (fa.eq && fb.eq && fa.eq.equipement_id === fb.eq.equipement_id) { s += 0.55; why.push("même équipement"); }
  else if (fa.eq && fb.eq && fa.eq.site_id === fb.eq.site_id) { s += 0.3; why.push("même site"); if (fa.eq.famille === fb.eq.famille) { s += 0.1; why.push("même famille"); } }
  if (da.code && da.code === db.code) { s += 0.2; why.push("même code " + da.code); }
  if (a.client_email && a.client_email === b.client_email) { s += 0.1; why.push("même contact"); }
  const wa = words(firstMsg(a)), wb = words(firstMsg(b)), inter = [...wa].filter(w => wb.has(w)).length, j = inter / Math.max(1, Math.min(wa.size, wb.size));
  if (j > 0.25) { s += Math.min(0.25, j * 0.4); why.push(`${inter} mots communs`); }
  if (dt <= 4) { s += 0.1; why.push("à moins de 4 h"); } else if (dt > 72) s -= 0.2;
  return { s: Math.max(0, Math.min(1, s)), why, dt };
}
export function similarCases(C, t, list, DEC, min = 0.45) {
  return list.filter(x => x.ticket_id !== t.ticket_id && !x.closed && !mergedInto(x)).map(x => ({ t: x, ...similarity(C, t, x, DEC[t.ticket_id] || {}, DEC[x.ticket_id] || {}) })).filter(x => x.s >= min).sort((a, b) => b.s - a.s).slice(0, 5);
}
/* Incident de masse : au moins 3 cas ouverts sur un même site en moins de 4 h */
export function massIncidents(C, list, DEC, n = 3, hours = 4) {
  const open = list.filter(t => !t.closed && !mergedInto(t)).map(t => ({ t, f: fsState(t, DEC[t.ticket_id] || {}, C) })).filter(x => x.f.eq);
  const by = {}; open.forEach(x => (by[x.f.eq.site_id] = by[x.f.eq.site_id] || []).push(x));
  return Object.entries(by).map(([site, L]) => { L.sort((a, b) => a.t.t_ms - b.t.t_ms); const span = (L[L.length - 1].t.t_ms - L[0].t.t_ms) * (L[0].t.vitesse || 1) / 3600000;
    return { site, siteObj: C.E.sites[site], client: C.E.clients[L[0].f.eq.client_id], cases: L.map(x => x.t), fams: [...new Set(L.map(x => x.f.eq.famille))], span }; })
    .filter(g => g.cases.length >= n && g.span <= hours);
}

/* ----- Scorecard de l'actif et alertes issues de l'historique (GMAO, télésurveillance, cas) ----- */
export function assetScore(C, eqId, nowMs = Date.now(), cases = []) {
  const eq = C.E.eqs[eqId]; if (!eq) return null;
  const I = (C.E.interBy[eqId] || []).filter(r => Date.parse(r[2]) <= nowMs), corr = I.filter(r => r[3] === "CORRECTIF"), prev = I.filter(r => r[3] === "PREVENTIF");
  const A = (C.E.alarmBy[eqId] || []).filter(a => Date.parse(a[1]) <= nowMs && a[5] === "APPARITION");
  const m30 = nowMs - 30 * 864e5, m90 = nowMs - 90 * 864e5;
  const live = cases.filter(t => { const r = parseRub(t.rubrique) || {}; return r.eq === eqId; });
  const live30 = live.filter(t => t.t_ms >= m30);
  const codes = {}; corr.filter(r => Date.parse(r[2]) >= nowMs - 365 * 864e5).forEach(r => { if (r[5]) codes[r[5]] = (codes[r[5]] || 0) + 1; });
  const age = (nowMs - Date.parse(eq.date_mise_en_service)) / 31557600000, span = Math.min(age, (nowMs - Date.parse("2022-01-01")) / 31557600000);
  const last = arr => arr.length ? arr[arr.length - 1] : null;
  return { eq, total: corr.length + live.length, corr: corr.length, live: live.length, m30: corr.filter(r => Date.parse(r[2]) >= m30).length + live30.length, m90: corr.filter(r => Date.parse(r[2]) >= m90).length,
    alarms30: A.filter(a => Date.parse(a[1]) >= m30).length, alarmsTotal: A.length, lastFail: last(corr), lastPrev: last(prev), codes, age, mtbf: corr.length ? span * 365.25 / corr.length : null,
    causes: corr.filter(r => r[6]).slice(-3).reverse().map(r => ({ date: r[2], code: r[5], cause: r[6] })), activeAlarm: (() => { const all = (C.E.alarmBy[eqId] || []).filter(a => Date.parse(a[1]) <= nowMs); const l = last(all); return l && l[5] === "APPARITION" ? l : null; })() };
}
export function assetAlerts(C, sc, dec = {}) {
  if (!sc) return [];
  const out = [], now = Date.now();
  if (sc.m30 >= 2) out.push({ lvl: "r", t: `${sc.m30} incidents sur cet équipement au cours des 30 derniers jours` });
  if (sc.lastFail) { const d = (now - Date.parse(sc.lastFail[2])) / 864e5; if (d <= 30) out.push({ lvl: "r", t: `Dernier dépannage il y a ${Math.round(d)} jours (${sc.lastFail[4]}) : vérifier la qualité de la réparation précédente` }); }
  Object.entries(sc.codes).filter(([, n]) => n >= 2).forEach(([c, n]) => out.push({ lvl: "r", t: `Code ${c} répété : ${n} dépannages en 12 mois, panne récurrente à analyser` }));
  if (sc.activeAlarm) out.push({ lvl: dec.code && sc.activeAlarm[3] === dec.code ? "o" : "w", t: `Alarme de télésurveillance en cours : ${sc.activeAlarm[3]} ${sc.activeAlarm[4]} depuis le ${sc.activeAlarm[1].replace("T", " ")}${dec.code && sc.activeAlarm[3] === dec.code ? " (confirme le code déclaré)" : ""}` });
  if (sc.lastPrev) { const d = (now - Date.parse(sc.lastPrev[2])) / 864e5; if (d > 365) out.push({ lvl: "w", t: `Pas de maintenance préventive depuis ${Math.round(d / 30)} mois` }); } else out.push({ lvl: "w", t: "Aucune maintenance préventive enregistrée" });
  if (sc.age >= 10) out.push({ lvl: "w", t: `Équipement de ${Math.round(sc.age)} ans : vieillissement, pièces à vérifier` });
  sc.causes.slice(0, 2).forEach(c => out.push({ lvl: "i", t: `Piste : déjà rencontré le ${c.date}${c.code ? " (" + c.code + ")" : ""} : ${c.cause}` }));
  return out;
}
/* Pré-diagnostic d'un regroupement d'incidents (cause commune probable) */
export function groupDiag(C, g, events = []) {
  const fams = new Set(g.fams), txt = norm(g.cases.map(t => ((t.events || []).find(e => e.type === "message" && e.auteur === "client") || {}).texte || "").join(" "));
  const power = /coupure|courant|electri|alimentation|disjonct/.test(txt) || (fams.has("GE") && fams.has("OND"));
  const alm = g.cases.length ? (C.D.alarmes.filter(a => C.E.eqs[a[2]] && C.E.eqs[a[2]].site_id === g.site && a[5] === "APPARITION").slice(-3)) : [];
  if (power) return { cause: "Coupure d'alimentation électrique du site (réseau amont)", actions: ["Traiter d'abord le groupe électrogène : il doit reprendre la charge", "Vérifier l'autonomie des onduleurs et délester si besoin", "Chambres froides : consignes de conservation, pas d'ouverture", "Réseau amont exclu du contrat (art. 6.2) : le distributeur est responsable de la coupure"], conf: fams.has("GE") ? "élevée" : "moyenne", alm };
  if (fams.size === 1) return { cause: `Défaut commun sur plusieurs ${FAM[[...fams][0]]} du site`, actions: ["Rechercher une cause d'environnement (température, alimentation, réseau)", "Dépêcher un seul technicien pour l'ensemble des équipements"], conf: "moyenne", alm };
  return { cause: "Corrélation de site sans cause évidente", actions: ["Regrouper pour une seule intervention", "Vérifier les alarmes de télésurveillance du site"], conf: "faible", alm };
}
