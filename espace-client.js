/* Espace client du portail : identification (bouton D = client fictif), suivi des demandes, ticket et chat en direct avec le technicien.
   Démonstration : identités fictives uniquement. Le ticket et les messages passent par tickets.js (Firestore ou repli local). */
import { initBus, derive, STATUS } from "./tickets.js";

const LS_ID = "novalia.client";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safe = (f, d) => { try { return f(); } catch { return d; } };
const TREES = () => window.TREES || {};
const FAKE = [["Martin", "Claire"], ["Dubois", "Karim"], ["Bernard", "Sophie"], ["Petit", "Lucas"], ["Robert", "Amina"], ["Garcia", "Julien"], ["Leroy", "Nadia"], ["Moreau", "Hugo"], ["Fournier", "Inès"], ["Lambert", "Thomas"]];
const deaccent = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export function fakeIdent() {
  const [nom, prenom] = FAKE[Math.floor(Math.random() * FAKE.length)];
  return { nom, prenom, client: "NV-" + String(Math.floor(100000 + Math.random() * 899999)), email: deaccent(prenom) + "." + deaccent(nom) + "@exemple.fr" };
}
const ident = () => safe(() => JSON.parse(localStorage.getItem(LS_ID)), null);
function setIdent(v) { safe(() => localStorage.setItem(LS_ID, JSON.stringify(v))); renderMe(); }
function logout() { safe(() => localStorage.removeItem(LS_ID)); renderMe(); closeSpace(); }

/* ---------- styles ---------- */
const css = `
.ec-me{background:var(--acc);border:0;color:#111;border-radius:999px;padding:8px 16px;font:inherit;font-weight:700;min-height:44px;cursor:pointer;margin-left:10px}
.ec-me.out{background:transparent;color:#fff;border:1.5px solid rgba(255,255,255,.7)}
.ec-ov{position:fixed;inset:0;background:rgba(0,0,0,.5);display:none;z-index:60;align-items:flex-start;justify-content:center;padding:4vh 12px;overflow:auto}
.ec-ov.open{display:flex}
.ec-box{background:#fff;border-radius:18px;width:min(980px,100%);border-top:6px solid var(--acc);box-shadow:0 20px 50px rgba(0,0,0,.3);display:flex;flex-direction:column;max-height:92vh}
.ec-box.sm{width:min(560px,100%)}
.ec-hd{display:flex;align-items:center;gap:12px;padding:18px 22px;border-bottom:1px solid var(--line)}
.ec-hd h2{margin:0;font-size:1.3rem;flex:1}.ec-hd h2:focus{outline:none}.ec-hd .rb{font-size:.8rem;font-weight:700;color:var(--acc-d);text-transform:uppercase;letter-spacing:.4px}
.ec-x{border:0;background:transparent;font-size:28px;line-height:1;cursor:pointer;color:var(--mut);min-width:44px;min-height:44px}
.ec-bd{padding:18px 22px;overflow:auto}
.ec-f{margin-bottom:12px}.ec-f label{display:block;font-weight:600;margin-bottom:4px}
.ec-f input,.ec-f textarea,.ec-f select{width:100%;font:inherit;padding:10px 12px;border:1.5px solid var(--line);border-radius:10px;min-height:46px;background:#fff}
.ec-f textarea{min-height:90px;resize:vertical}
.ec-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.ec-acts{display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;margin-top:12px}
.ec-d{display:inline-flex;align-items:center;gap:8px;border:2px dashed var(--acc);background:var(--acc-l);color:var(--acc-d);font:inherit;font-weight:700;border-radius:12px;padding:8px 14px;cursor:pointer;min-height:44px;margin-bottom:12px}
.ec-d b{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--acc);color:#111}
.ec-note{background:var(--warn-bg,#FFF4E0);border-radius:10px;padding:8px 12px;font-size:.9rem;color:var(--warn,#8A4B00);margin:0 0 12px}
.ec-grid{display:grid;grid-template-columns:300px minmax(0,1fr);gap:16px;min-height:420px}
.ec-list{border-right:1px solid var(--line);padding-right:12px;overflow:auto}
.ec-tk{display:block;width:100%;text-align:left;border:1.5px solid var(--line);background:#fff;border-radius:12px;padding:10px 12px;margin-bottom:8px;cursor:pointer;font:inherit}
.ec-tk[aria-current]{border-color:var(--acc);background:var(--acc-l)}
.ec-tk b{display:block}.ec-tk small{display:block;color:var(--mut);font-size:.82rem}
.ec-st{display:inline-block;font-size:.75rem;font-weight:700;border-radius:999px;padding:1px 8px;margin-top:3px;border:1px solid currentColor}
.ec-st.nouveau{color:#8A4B00}.ec-st.en_cours,.ec-st.attente_client{color:#2F5D8A}.ec-st.resolu,.ec-st.qualifie{color:var(--ok)}.ec-st.escalade{color:#B42318}
.ec-chat{display:flex;flex-direction:column;min-height:420px}
.ec-chathd{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;justify-content:space-between;padding-bottom:8px;border-bottom:1px solid var(--line)}
.ec-msgs{flex:1;overflow:auto;padding:12px 4px;display:flex;flex-direction:column;gap:8px;max-height:52vh;min-height:260px}
.ec-m{max-width:80%;border-radius:14px;padding:8px 12px;line-height:1.45}
.ec-m .w{display:block;font-size:.75rem;font-weight:700;margin-bottom:2px}
.ec-m.me{align-self:flex-end;background:var(--acc-l);border:1px solid #F0C9A6;border-bottom-right-radius:4px}.ec-m.me .w{color:var(--acc-d)}
.ec-m.tech{align-self:flex-start;background:#EEF6FF;border:1px solid #CFE2F7;border-bottom-left-radius:4px}.ec-m.tech .w{color:#2F5D8A}
.ec-m.sys{align-self:center;background:transparent;color:var(--mut);font-size:.88rem;font-style:italic;text-align:center}
.ec-typing{font-size:.85rem;color:var(--mut);font-style:italic;min-height:1.2em}
.ec-comp{display:flex;gap:8px;padding-top:8px;border-top:1px solid var(--line)}
.ec-comp textarea{flex:1;font:inherit;padding:10px 12px;border:1.5px solid var(--line);border-radius:12px;min-height:48px;max-height:120px;resize:vertical}
.ec-conf{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0}
.ec-empty{color:var(--mut);padding:30px 10px;text-align:center}
@media(max-width:760px){.ec-grid{grid-template-columns:minmax(0,1fr)}.ec-list{border-right:0;border-bottom:1px solid var(--line);padding:0 0 10px;max-height:180px}.ec-row{grid-template-columns:minmax(0,1fr)}}
`;
const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

/* ---------- en-tête : bouton de connexion / espace ---------- */
const me = document.createElement("button"); me.type = "button"; me.className = "ec-me";
const help = document.querySelector("header.top .help");
if (help) help.parentNode.insertBefore(me, help.nextSibling);
function renderMe() { const v = ident(); me.className = "ec-me" + (v ? "" : " out"); me.textContent = v ? `${v.prenom} ${v.nom} · Mon espace` : "Se connecter"; }
me.onclick = () => ident() ? openSpace() : openLogin();
renderMe();

/* ---------- fenêtres ---------- */
const ov = document.createElement("div"); ov.className = "ec-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-labelledby", "ec-t");
document.body.appendChild(ov);
ov.addEventListener("mousedown", e => { if (e.target === ov) closeSpace(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && ov.classList.contains("open")) closeSpace(); });
function openOv(html, small) { ov.innerHTML = `<div class="ec-box${small ? " sm" : ""}">${html}</div>`; ov.classList.add("open"); document.body.style.overflow = "hidden"; const t = $("ec-t"); t && t.focus(); }
function closeSpace() { ov.classList.remove("open"); document.body.style.overflow = ""; view.ticket = null; }
const head = (rb, title) => `<div class="ec-hd"><div style="flex:1"><div class="rb">${esc(rb)}</div><h2 id="ec-t" tabindex="-1">${esc(title)}</h2></div><button type="button" class="ec-x" data-ec="close" aria-label="Fermer">&times;</button></div>`;
export const dButton = `<button type="button" class="ec-d" data-ec="fake"><b>D</b> Démo : remplir avec un client fictif</button>`;

function openLogin(after) {
  openOv(head("Espace client", "Connexion") + `<div class="ec-bd"><p class="ec-note">Démonstration fictive : n'utilisez pas de vraies informations personnelles.</p>${dButton}
    <form id="ec-login" novalidate><div class="ec-row"><div class="ec-f"><label for="ec-nom">Nom</label><input id="ec-nom" required autocomplete="off"></div><div class="ec-f"><label for="ec-prenom">Prénom</label><input id="ec-prenom" required autocomplete="off"></div></div>
    <div class="ec-f"><label for="ec-client">Numéro de client</label><input id="ec-client" required autocomplete="off"></div>
    <div class="ec-f"><label for="ec-email">Adresse email</label><input id="ec-email" type="email" required autocomplete="off"></div>
    <p id="ec-err" class="ec-note" hidden></p>
    <div class="ec-acts"><button type="button" class="btn g" data-ec="close">Annuler</button><button class="btn p" type="submit">Me connecter</button></div></form></div>`, true);
  $("ec-login").onsubmit = e => {
    e.preventDefault();
    const v = { nom: $("ec-nom").value.trim(), prenom: $("ec-prenom").value.trim(), client: $("ec-client").value.trim(), email: $("ec-email").value.trim() };
    if (!v.nom || !v.prenom || !/^[A-Za-z0-9-]{6,14}$/.test(v.client) || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email)) { const er = $("ec-err"); er.hidden = false; er.textContent = "Complétez les 4 champs (numéro de client : 6 à 14 caractères), ou utilisez le bouton D."; return; }
    setIdent(v); after ? after() : openSpace();
  };
}
ov.addEventListener("click", e => {
  const b = e.target.closest("[data-ec]"); if (!b) return;
  const a = b.dataset.ec;
  if (a === "close") closeSpace();
  if (a === "fake") { const f = fakeIdent(); [["ec-nom", f.nom], ["ec-prenom", f.prenom], ["ec-client", f.client], ["ec-email", f.email]].forEach(([id, v]) => { if ($(id)) $(id).value = v; }); }
  if (a === "logout") logout();
  if (a === "new") renderNew();
  if (a === "tk") { view.ticket = b.dataset.id; renderSpace(); }
  if (a === "send") send();
  if (a === "ok") sendText("Ça marche, le problème est résolu. Merci !");
  if (a === "ko") sendText("J'ai essayé, mais ça ne marche toujours pas.");
});

/* ---------- espace client ---------- */
const view = { ticket: null };
let bus = null;
const busReady = initBus().then(b => { bus = b; b.onChange(() => { if (ov.classList.contains("open") && $("ec-space")) renderSpace(true); }); return b; });
function myTickets() {
  const v = ident(); if (!bus || !v) return [];
  const ev = bus.events();
  return bus.tickets().filter(t => t.client_numero === v.client).map(t => derive(t, ev)).sort((a, b) => b.t_ms - a.t_ms);
}
async function openSpace(ticketId) {
  if (!ident()) return openLogin(() => openSpace(ticketId));
  await busReady; if (ticketId) view.ticket = ticketId;
  const v = ident();
  openOv(head("Espace client", `Bonjour ${v.prenom} ${v.nom}`) + `<div class="ec-bd" id="ec-space"></div>`);
  renderSpace();
}
function renderSpace(keepScroll) {
  const box = $("ec-space"); if (!box) return;
  const v = ident(), list = myTickets();
  if (!view.ticket && list[0] && !box.dataset.new) view.ticket = list[0].ticket_id;
  const cur = list.find(t => t.ticket_id === view.ticket);
  const msgsEl = $("ec-msgs"), atBottom = !msgsEl || msgsEl.scrollTop + msgsEl.clientHeight >= msgsEl.scrollHeight - 30;
  const draft = $("ec-in") ? $("ec-in").value : "";
  box.innerHTML = `<div class="ec-grid"><div class="ec-list"><p style="margin:0 0 8px;font-weight:700">Mes demandes</p>
      <p class="ec-note" style="font-size:.82rem">Client n° ${esc(v.client)} · ${esc(v.email)} <button type="button" class="btn g" data-ec="logout" style="min-height:32px;padding:2px 8px">Se déconnecter</button></p>
      <button type="button" class="btn p" data-ec="new" style="width:100%;margin-bottom:10px">Nouvelle demande d'assistance</button>
      ${list.map(t => `<button type="button" class="ec-tk" data-ec="tk" data-id="${esc(t.ticket_id)}"${t.ticket_id === view.ticket ? ' aria-current="true"' : ""}><b>${esc(t.ticket_id)} · ${esc((TREES()[t.rubrique] || {}).t || t.rubrique)}</b><small>${esc(t.sujet.slice(0, 70))}</small><span class="ec-st ${t.status}">${STATUS[t.status] || t.status}</span></button>`).join("") || `<p class="ec-empty">Aucune demande pour l'instant.</p>`}
    </div><div class="ec-chat" id="ec-chatwrap">${cur ? chat(cur) : `<p class="ec-empty">Choisissez une demande, ou ouvrez-en une nouvelle.</p>`}</div></div>`;
  const m = $("ec-msgs"); if (m && (atBottom || !keepScroll)) m.scrollTop = m.scrollHeight;
  if ($("ec-in")) { $("ec-in").value = draft; $("ec-in").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }; }
}
function chat(t) {
  const techName = (t.events.slice().reverse().find(e => e.type === "message" && e.auteur === "technicien") || {}).valeur;
  const state = t.status === "nouveau" ? "En attente d'un technicien…" : t.closed ? STATUS[t.status] : `${techName || "Un technicien"} suit votre demande`;
  const msgs = t.messages.map(e => e.type === "statut" ? `<div class="ec-m sys">${esc(e.texte)}</div>`
    : e.auteur === "client" ? `<div class="ec-m me"><span class="w">Vous</span>${esc(e.texte)}</div>`
    : `<div class="ec-m tech"><span class="w">${esc(e.valeur || "Technicien")} · technicien Novalia</span>${esc(e.texte).replace(/\n/g, "<br>")}</div>`).join("");
  return `<div class="ec-chathd"><b>${esc(t.ticket_id)} · ${esc((TREES()[t.rubrique] || {}).t || t.rubrique)}</b><span class="ec-st ${t.status}">${esc(state)}</span></div>
    <div class="ec-msgs" id="ec-msgs" aria-live="polite">${msgs}</div>
    ${t.status === "attente_client" ? `<div class="ec-conf"><button type="button" class="btn p" data-ec="ok">Ça marche, merci</button><button type="button" class="btn s" data-ec="ko">Ça ne marche toujours pas</button></div>` : ""}
    ${t.closed ? `<p class="ec-empty" style="padding:10px">Demande clôturée. Vous pouvez ouvrir une nouvelle demande à tout moment.</p>` :
      `<div class="ec-typing" id="ec-typing"></div><div class="ec-comp"><textarea id="ec-in" maxlength="1000" placeholder="Écrivez votre message au technicien…" aria-label="Votre message"></textarea><button type="button" class="btn p" data-ec="send">Envoyer</button></div>`}`;
}
function renderNew(pre) {
  const box = $("ec-space"); if (!box) return; box.dataset.new = "1"; view.ticket = null;
  const T = TREES();
  box.innerHTML = `<h3 style="margin-top:0">Nouvelle demande d'assistance</h3><p class="ec-note">Données fictives : décrivez une panne inventée.</p>
    <div class="ec-f"><label for="ec-rub">Rubrique</label><select id="ec-rub">${Object.keys(T).map(k => `<option value="${k}"${pre && pre.rubrique === k ? " selected" : ""}>${esc(T[k].t)}</option>`).join("")}</select></div>
    <div class="ec-f"><label for="ec-desc">Décrivez votre problème</label><textarea id="ec-desc" maxlength="600">${esc(pre && pre.sujet || "")}</textarea></div>
    <div class="ec-acts"><button type="button" class="btn g" id="ec-cancel">Annuler</button><button type="button" class="btn p" id="ec-open">Ouvrir la demande</button></div>`;
  $("ec-cancel").onclick = () => { delete box.dataset.new; renderSpace(); };
  $("ec-open").onclick = async () => {
    const desc = $("ec-desc").value.trim(); if (!desc) { $("ec-desc").focus(); return; }
    const t = await createTicket({ rubrique: $("ec-rub").value, sujet: desc });
    delete box.dataset.new; view.ticket = t.ticket_id; renderSpace();
  };
}
async function createTicket({ rubrique, sujet, contexte, cas_id, vitesse, canal }) {
  await busReady; const v = ident();
  const t = await bus.createTicket({ client_nom: v.nom, client_prenom: v.prenom, client_numero: v.client, client_email: v.email, rubrique, sujet, contexte, cas_id, vitesse, canal: canal || (new URLSearchParams(location.search).has("sim") ? "simulateur" : "portail") });
  await bus.addEvent({ ticket_id: t.ticket_id, type: "message", auteur: "client", texte: sujet });
  await bus.addEvent({ ticket_id: t.ticket_id, type: "statut", auteur: "systeme", valeur: "nouveau", texte: `Demande ${t.ticket_id} ouverte : un technicien va vous répondre.` });
  return t;
}
async function sendText(text) {
  if (!view.ticket || !text) return; await busReady;
  await bus.addEvent({ ticket_id: view.ticket, type: "message", auteur: "client", texte: text });
}
function send() { const i = $("ec-in"); if (!i) return; const v = i.value.trim(); if (!v) return; i.value = ""; sendText(v); }

/* ---------- depuis le parcours guidé du portail ---------- */
async function openFromPortal({ rubrique, sujet, contexte }) {
  const t = await createTicket({ rubrique, sujet, contexte });
  await openSpace(t.ticket_id);
  return t;
}

window.NovaliaEspace = { ident, setIdent, fakeIdent, openSpace, openLogin, openFromPortal };

/* ---------- pilotage par le simulateur ---------- */
window.SimAPI = {
  async login(v) { setIdent(v); await openSpace(); },
  async openTicket({ rubrique, message, cas_id, vitesse }) {
    if (!$("ec-space")) await openSpace();
    const t = await createTicket({ rubrique, sujet: message, cas_id, vitesse, canal: "simulateur" });
    view.ticket = t.ticket_id; renderSpace(); return t.ticket_id;
  },
  async say(text, typeMs = 900) {
    const i = $("ec-in"), ty = $("ec-typing");
    if (i) { i.value = ""; const n = text.length, step = Math.max(8, typeMs / Math.max(1, n)); for (let k = 1; k <= n; k += Math.ceil(n / 40)) { i.value = text.slice(0, k); await new Promise(r => setTimeout(r, step * Math.ceil(n / 40))); } i.value = ""; }
    if (ty) ty.textContent = "";
    await sendText(text);
  },
  reset() { closeSpace(); }
};
