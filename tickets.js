/* Canal partagé tickets / messages entre l'espace client, le back-office technicien et le simulateur.
   Firebase Firestore en temps réel (collections « tickets » et « ticket_events », création seule, rien d'effaçable).
   Repli automatique en local (même navigateur : localStorage + BroadcastChannel) si Firestore est indisponible.
   L'état d'un ticket se déduit de ses événements : messages, étapes du processus, statuts, appels IA. */
import { firebaseConfig } from "./firebase-config.js?v=2026112806";
import { isFirebaseConfigured } from "./llm.js?v=2026112806";

export const STEPS = [
  { k: "lecture", t: "Lire la demande" }, { k: "securite", t: "Cas sensible ?" }, { k: "cadrage", t: "Demande claire ?" },
  { k: "causes", t: "Causes probables" }, { k: "question", t: "Question qui tranche" }, { k: "diagnostic", t: "Diagnostic" },
  { k: "cloture", t: "Clôture" }
];
export const STATUS = {
  nouveau: "Nouveau", en_cours: "En cours", attente_client: "Attente client", resolu: "Résolu", escalade: "Escaladé · attente N2", qualifie: "Demande qualifiée"
};
// Horloge : le simulateur injecte window.__simClock (horloge virtuelle) pour des durées justes en lecture accélérée.
export const clock = () => (typeof window !== "undefined" && typeof window.__simClock === "function") ? window.__simClock() : Date.now();
const LS_T = "novalia.bus.tickets", LS_E = "novalia.bus.events", LS_P = "novalia.direction";
const safe = (f, d) => { try { return f(); } catch { return d; } };
const clip = (s, n) => String(s ?? "").slice(0, n);

export function newTicketId() {
  const d = new Date(), p = n => String(n).padStart(2, "0");
  return "T-" + p(d.getDate()) + p(d.getMonth() + 1) + "-" + Math.random().toString(36).slice(2, 6).toUpperCase();
}

let BUS = null;
export function initBus() {
  if (BUS) return BUS;
  BUS = (async () => {
    const listeners = { tickets: new Set(), events: new Set() };
    const state = { tickets: [], events: [], mode: "local" };
    const emit = () => { listeners.tickets.forEach(f => f(state.tickets)); listeners.events.forEach(f => f(state.events)); };
    // ----- mode local -----
    const ch = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("novalia-bus") : null;
    const loadLocal = () => { state.tickets = safe(() => JSON.parse(localStorage.getItem(LS_T)), null) || []; state.events = safe(() => JSON.parse(localStorage.getItem(LS_E)), null) || []; };
    const local = {
      async createTicket(t) { loadLocal(); state.tickets.push(t); safe(() => localStorage.setItem(LS_T, JSON.stringify(state.tickets))); ch && ch.postMessage("t"); emit(); },
      async addEvent(e) { loadLocal(); state.events.push(e); safe(() => localStorage.setItem(LS_E, JSON.stringify(state.events))); ch && ch.postMessage("e"); emit(); },
      async saveParams(contenu) { safe(() => localStorage.setItem(LS_P, contenu)); },
      async loadParams() { return safe(() => localStorage.getItem(LS_P), null); }
    };
    let api = local;
    // ----- mode Firestore (abandonné au bout de 7 s : réseau filtrant ou règles absentes → repli local) -----
    let abandoned = false;
    const tryFirestore = async () => {
      if (!isFirebaseConfigured(firebaseConfig)) return null;
      try {
        const appMod = await import("https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js");
        const fs = await import("https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js");
        if (abandoned) return null;
        const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(firebaseConfig);
        const db = fs.getFirestore(app);
        const ok = await new Promise(res => {
          let first = true; const timer = setTimeout(() => res(false), 5000);
          fs.onSnapshot(fs.collection(db, "tickets"), snap => {
            if (abandoned) return;
            state.tickets = snap.docs.map(d => d.data()); if (first) { first = false; clearTimeout(timer); res(true); } else emit();
          }, () => { clearTimeout(timer); res(false); });
        });
        if (!ok || abandoned) return null;
        await new Promise(res => {
          let first = true; const timer = setTimeout(res, 5000);
          fs.onSnapshot(fs.collection(db, "ticket_events"), snap => {
            if (abandoned) return;
            state.events = snap.docs.map(d => d.data()); if (first) { first = false; clearTimeout(timer); res(); } emit();
          }, () => { clearTimeout(timer); res(); });
        });
        return {
          async createTicket(t) { state.tickets.push(t); emit(); await fs.addDoc(fs.collection(db, "tickets"), { ...t, cree_le: fs.serverTimestamp() }); },
          async addEvent(e) { state.events.push(e); emit(); await fs.addDoc(fs.collection(db, "ticket_events"), { ...e, cree_le: fs.serverTimestamp() }); },
          async saveParams(contenu) { await fs.addDoc(fs.collection(db, "parametres_direction"), { contenu, t_ms: Date.now(), cree_le: fs.serverTimestamp(), donnee_fictive: true }); },
          async loadParams() { const snap = await fs.getDocs(fs.query(fs.collection(db, "parametres_direction"), fs.orderBy("t_ms", "desc"), fs.limit(1))); return snap.empty ? null : snap.docs[0].data().contenu; }
        };
      } catch (e) { console.warn("Firestore indisponible, repli local :", e.message || e); return null; }
    };
    const fsApi = await Promise.race([tryFirestore(), new Promise(r => setTimeout(() => r(null), 7000))]);
    if (fsApi && !abandoned) { api = fsApi; state.mode = "firestore"; } else { abandoned = true; state.tickets = []; state.events = []; }
    if (state.mode === "local") {
      loadLocal();
      ch && (ch.onmessage = () => { loadLocal(); emit(); });
      window.addEventListener("storage", ev => { if (ev.key === LS_T || ev.key === LS_E) { loadLocal(); emit(); } });
    }
    const dedupe = (list, key) => { const m = new Map(); list.forEach(x => m.set(x[key], x)); return [...m.values()]; };
    return {
      get mode() { return state.mode; },
      tickets: () => dedupe(state.tickets, "ticket_id"),
      events: () => dedupe(state.events, "event_id"),
      // Paramètres du tableau de l'excellence opérationnelle : Firebase si disponible (partagés par l'équipe), sinon ce navigateur
      async saveParams(contenu) { safe(() => localStorage.setItem(LS_P, contenu)); if (api === local) return "local"; try { await api.saveParams(contenu); return "firestore"; } catch (e) { console.warn("Paramètres non enregistrés dans Firebase (règles à publier ?) :", e.message || e); return "local"; } },
      async loadParams() { if (api !== local) { try { const c = await api.loadParams(); if (c) return { contenu: c, source: "firestore" }; } catch (e) { console.warn("Lecture des paramètres Firebase impossible :", e.message || e); } } const c = safe(() => localStorage.getItem(LS_P), null); return c ? { contenu: c, source: "local" } : null; },
      onChange(fn) { const f = () => fn(); listeners.tickets.add(f); listeners.events.add(f); return () => { listeners.tickets.delete(f); listeners.events.delete(f); }; },
      async createTicket(v) {
        const t = {
          ticket_id: clip(v.ticket_id || newTicketId(), 40), client_nom: clip(v.client_nom, 60), client_prenom: clip(v.client_prenom, 60),
          client_numero: clip(v.client_numero, 20), client_email: clip(v.client_email, 100), rubrique: clip(v.rubrique, 40),
          sujet: clip(v.sujet, 600), contexte: clip(v.contexte, 1500), canal: v.canal === "simulateur" ? "simulateur" : "portail",
          cas_id: clip(v.cas_id, 10), vitesse: Number(v.vitesse) > 0 ? Number(v.vitesse) : 1, t_ms: clock(), donnee_fictive: true
        };
        await api.createTicket(t); return t;
      },
      async addEvent(v) {
        const e = {
          event_id: clip(v.event_id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 7)), 40), ticket_id: clip(v.ticket_id, 40),
          type: ["message", "etape", "statut", "ia", "mode", "avis", "verdict"].includes(v.type) ? v.type : "message",
          auteur: ["client", "technicien", "ia", "systeme"].includes(v.auteur) ? v.auteur : "systeme",
          texte: clip(v.texte, 2000), valeur: clip(v.valeur, 200), tokens: Math.max(0, Math.round(Number(v.tokens) || 0)),
          cout_usd: Math.max(0, Number(v.cout_usd) || 0), t_ms: clock(), donnee_fictive: true
        };
        await api.addEvent(e); return e;
      }
    };
  })();
  return BUS;
}

/* ----- État d'un ticket déduit de ses événements ----- */
export function derive(ticket, allEvents) {
  const ev = allEvents.filter(e => e.ticket_id === ticket.ticket_id).sort((a, b) => a.t_ms - b.t_ms);
  const v = ticket.vitesse || 1, sim = ms => ms * v / 1000;
  // Niveaux : un ticket escaladé passe au niveau 2 (file N2). Le cycle du niveau 1 s'arrête à l'escalade (durée N1) ;
  // le ticket reste ouvert jusqu'à ce qu'un technicien N2 le résolve, le qualifie ou le transmette.
  let status = "nouveau", step = null, mode = "sans_ia", firstTech = null, end = null, escT = null, n2Start = null, techN1 = null, techN2 = null;
  const phases = {}, stepsSeen = [];
  let tokens = 0, cost = 0, iaCalls = 0, csat = null, avis = "", verdict = null, joueur = null;
  ev.forEach(e => {
    if (e.type === "message" && e.auteur === "technicien") {
      if (firstTech === null) { firstTech = e.t_ms; if (status === "nouveau") status = "en_cours"; }
      if (escT === null) techN1 = techN1 || e.valeur || null; else if (!techN2) techN2 = e.valeur || null;
    }
    if (e.type === "statut") {
      status = e.valeur;
      if (e.valeur === "escalade" && escT === null) escT = e.t_ms;
      if (e.valeur === "en_cours" && escT !== null && n2Start === null) n2Start = e.t_ms;
      if (["resolu", "qualifie"].includes(e.valeur)) end = e.t_ms;
      if (e.valeur === "escalade" && end !== null) end = null;
    }
    if (e.type === "mode") mode = e.valeur === "avec_ia" ? "avec_ia" : "sans_ia";
    if (e.type === "ia") { tokens += e.tokens; cost += e.cout_usd; iaCalls++; }
    if (e.type === "verdict") { verdict = e.valeur; joueur = e.texte; }
    if (e.type === "avis") { const n = Number(e.valeur); if (n >= 1 && n <= 5) { csat = n; avis = e.texte; } }
    if (e.type === "etape") { stepsSeen.push({ k: e.valeur, t: e.t_ms }); step = e.valeur; if (status === "nouveau") status = "en_cours"; }
  });
  // phases du niveau 1 uniquement (jusqu'à l'escalade) : comparables d'un ticket à l'autre
  const endN1 = escT || end;
  const n1Steps = stepsSeen.filter(s => escT === null || s.t < escT);
  n1Steps.forEach((s, i) => { const nx = n1Steps[i + 1] ? n1Steps[i + 1].t : (endN1 || (s.k === "cloture" ? s.t : clock())); phases[s.k] = (phases[s.k] || 0) + sim(nx - s.t); });
  if (escT !== null && n2Start === null && status === "escalade") step = null;
  const closed = end !== null, escalade = escT !== null;
  return {
    ...ticket, events: ev, status, step, mode, phases, tokens, cost, iaCalls, closed, csat, avis, verdict, joueur,
    escalade, niveau: escalade ? 2 : 1, n2_pris: n2Start !== null, cycle_n1_clos: escalade || closed, technicien_n1: techN1, technicien_n2: techN2,
    attente_n2_s: escalade ? sim((n2Start || end || clock()) - escT) : null, duree_totale_s: sim((end || clock()) - ticket.t_ms),
    messages: ev.filter(e => e.type === "message" || (e.type === "statut" && e.texte)),
    prise_en_charge_s: firstTech ? sim(firstTech - ticket.t_ms) : null,
    duree_s: sim((endN1 || clock()) - ticket.t_ms),
    premier_contact: closed && status === "resolu" && !escalade
  };
}

/* ----- Indicateurs opérationnels ----- */
export function kpis(list) {
  const n = list.length, by = s => list.filter(t => t.status === s).length;
  const closed = list.filter(t => t.cycle_n1_clos), avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const phaseAvg = (sub, k) => avg(sub.filter(t => t.phases[k] > 0).map(t => t.phases[k]));
  const H = list.filter(t => t.mode === "sans_ia"), A = list.filter(t => t.mode === "avec_ia");
  return {
    n, nouveau: by("nouveau"), en_cours: by("en_cours"), attente: by("attente_client"), resolu: by("resolu"), escalade: by("escalade"), qualifie: by("qualifie"),
    prise_en_charge: avg(list.filter(t => t.prise_en_charge_s !== null).map(t => t.prise_en_charge_s)),
    resolution: avg(closed.map(t => t.duree_s)),
    premier_contact: closed.length ? closed.filter(t => t.premier_contact).length / closed.length : null,
    phases: STEPS.map(s => ({ ...s, h: phaseAvg(H, s.k), a: phaseAvg(A, s.k) })),
    resH: avg(H.filter(t => t.cycle_n1_clos).map(t => t.duree_s)), resA: avg(A.filter(t => t.cycle_n1_clos).map(t => t.duree_s)),
    attenteN2: list.filter(t => t.status === "escalade").length, n2EnCours: list.filter(t => t.niveau === 2 && t.n2_pris && !t.closed).length,
    tokens: list.reduce((x, t) => x + t.tokens, 0), cost: list.reduce((x, t) => x + t.cost, 0)
  };
}
export const fmtS = s => s === null || s === undefined ? "–" : s < 60 ? s.toFixed(s < 10 ? 1 : 0) + " s" : s < 3600 ? Math.floor(s / 60) + " min " + String(Math.round(s % 60)).padStart(2, "0") : Math.floor(s / 3600) + " h " + String(Math.round((s % 3600) / 60)).padStart(2, "0");
