/* Espace client du portail : connexion, interrupteur « Mode démo / Cas réel », demandes et chat en direct avec le technicien.
   Mode démo : bouton D (identité fictive), scénarios de démo et réponses du client proposées. Cas réel : rien de tout cela.
   S'affiche en fenêtre sur le portail, ou en page complète sur mes-demandes.html (élément #ec-page). */
import { initBus, derive, STATUS, fmtS } from "./tickets.js";

const LS_ID = "novalia.client", LS_MODE = "novalia.mode";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safe = (f, d) => { try { return f(); } catch { return d; } };
const TREES = () => window.TREES || {};
const SCN = () => window.SCN || null;
const PAGE = () => $("ec-page");
const FAKE = [["Martin", "Claire"], ["Dubois", "Karim"], ["Bernard", "Sophie"], ["Petit", "Lucas"], ["Robert", "Amina"], ["Garcia", "Julien"], ["Leroy", "Nadia"], ["Moreau", "Hugo"], ["Fournier", "Inès"], ["Lambert", "Thomas"]];
const deaccent = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export function fakeIdent() {
  const [nom, prenom] = FAKE[Math.floor(Math.random() * FAKE.length)];
  return { nom, prenom, client: "NV-" + String(Math.floor(100000 + Math.random() * 899999)), email: deaccent(prenom) + "." + deaccent(nom) + "@exemple.fr" };
}
const ident = () => safe(() => JSON.parse(localStorage.getItem(LS_ID)), null);
function setIdent(v) { safe(() => localStorage.setItem(LS_ID, JSON.stringify(v))); renderMe(); }
function logout() { safe(() => localStorage.removeItem(LS_ID)); renderMe(); closeSpace(); if (PAGE()) renderPage(); }
const isDemo = () => safe(() => localStorage.getItem(LS_MODE), null) !== "reel";
function setDemo(on) { safe(() => localStorage.setItem(LS_MODE, on ? "demo" : "reel")); applyMode(); }
function applyMode() {
  document.body.classList.toggle("ec-reel", !isDemo());
  if (typeof sw !== "undefined" && sw) { sw.querySelector("input").checked = isDemo(); sw.querySelector(".ec-swl").textContent = isDemo() ? "Mode démo" : "Cas réel"; }
  if (typeof host === "function" && host()) render();
}

/* ---------- styles ---------- */
const css = `
.ec-me{background:var(--acc);border:0;color:#111;border-radius:999px;padding:8px 16px;font:inherit;font-weight:700;min-height:44px;cursor:pointer;margin-left:10px}
.ec-me.out{background:transparent;color:#fff;border:1.5px solid rgba(255,255,255,.7)}
.ec-sw{display:inline-flex;align-items:center;gap:8px;margin-left:10px;color:#fff;font-size:.88rem;font-weight:600;cursor:pointer;user-select:none;position:relative}
.ec-sw input{position:absolute;opacity:0;width:1px;height:1px}
.ec-sw .tr{width:44px;height:24px;border-radius:12px;background:#666;position:relative;transition:background .2s;flex:none}
.ec-sw .tr::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .2s}
.ec-sw input:checked + .tr{background:var(--acc)}.ec-sw input:checked + .tr::after{transform:translateX(20px)}
.ec-sw input:focus-visible + .tr{outline:3px solid #1F6FEB;outline-offset:2px}
.ec-reel .ec-d,.ec-reel .ec-demo{display:none!important}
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
.ec-demo.ec-scn{border:2px dashed var(--acc);background:var(--acc-l);border-radius:12px;padding:10px 12px;margin-bottom:12px}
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
.ec-m .w{display:block;font-size:.75rem;font-weight:700;margin-bottom:2px}.ec-m .w span{font-weight:500;color:var(--mut);margin-left:6px}
.ec-m.me{align-self:flex-end;background:var(--acc-l);border:1px solid #F0C9A6;border-bottom-right-radius:4px}.ec-m.me .w{color:var(--acc-d)}
.ec-m.tech{align-self:flex-start;background:#EEF6FF;border:1px solid #CFE2F7;border-bottom-left-radius:4px}.ec-m.tech .w{color:#2F5D8A}
.ec-m.sys{align-self:center;background:transparent;color:var(--mut);font-size:.88rem;font-style:italic;text-align:center}
.ec-sugg{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:6px 0}
.ec-sugg span{font-size:.78rem;font-weight:700;color:var(--acc-d)}
.ec-sugg button{border:1.5px dashed var(--acc);background:var(--acc-l);border-radius:999px;padding:5px 12px;font:inherit;font-size:.88rem;cursor:pointer;text-align:left}
.ec-comp{display:flex;gap:8px;padding-top:8px;border-top:1px solid var(--line)}
.ec-comp textarea{flex:1;font:inherit;padding:10px 12px;border:1.5px solid var(--line);border-radius:12px;min-height:48px;max-height:120px;resize:vertical}
.ec-conf{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0}
.ec-empty{color:var(--mut);padding:30px 10px;text-align:center}
.ec-link{color:var(--acc-d);font-weight:700}
.ec-filters{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}.ec-filters button{border:1.5px solid var(--line);background:#fff;border-radius:999px;padding:3px 11px;font:inherit;font-size:.85rem;cursor:pointer}
.ec-filters button[aria-pressed=true]{background:#111;color:#fff;border-color:#111}
.ec-search{width:100%;font:inherit;padding:8px 12px;border:1.5px solid var(--line);border-radius:10px;margin-bottom:8px;min-height:42px}
.ec-sum{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:14px}
.ec-sum div{background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 12px}.ec-sum b{display:block;font-size:1.5rem;line-height:1.1}.ec-sum span{font-size:.82rem;color:var(--mut)}
.ec-tl{list-style:none;margin:10px 0 0;padding:8px 0 0;font-size:.85rem;color:var(--mut);border-top:1px solid var(--line)}
.ec-tl li{display:flex;gap:10px;padding:2px 0}.ec-tl li b{color:var(--tx);min-width:96px;font-variant-numeric:tabular-nums}
#ec-page .ec-grid{grid-template-columns:340px minmax(0,1fr)}#ec-page .ec-msgs{max-height:58vh}
#ec-page .ec-list{max-height:calc(100vh - 260px)}
@media(max-width:760px){.ec-grid,#ec-page .ec-grid{grid-template-columns:minmax(0,1fr)}.ec-list,#ec-page .ec-list{border-right:0;border-bottom:1px solid var(--line);padding:0 0 10px;max-height:240px}.ec-row{grid-template-columns:minmax(0,1fr)}.ec-sum{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

/* ---------- en-tête : interrupteur de mode + profil ---------- */
const help = document.querySelector("header.top .help");
const sw = document.createElement("label"); sw.className = "ec-sw"; sw.title = "Mode démo : identités fictives, scénarios et réponses du client proposées. Cas réel : aucune aide.";
sw.innerHTML = `<input type="checkbox" role="switch" aria-label="Mode démo"><span class="tr" aria-hidden="true"></span><span class="ec-swl">Mode démo</span>`;
const me = document.createElement("button"); me.type = "button"; me.className = "ec-me";
if (help) { help.parentNode.insertBefore(me, help.nextSibling); help.parentNode.insertBefore(sw, me); }
sw.querySelector("input").addEventListener("change", e => setDemo(e.target.checked));
function renderMe() { const v = ident(); me.className = "ec-me" + (v ? "" : " out"); me.textContent = v ? `${v.prenom} ${v.nom} · Mes demandes` : "Se connecter"; }
me.onclick = () => ident() ? (PAGE() ? renderPage() : location.href = "mes-demandes.html") : openLogin();
renderMe();

/* ---------- fenêtre ---------- */
const ov = document.createElement("div"); ov.className = "ec-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-labelledby", "ec-t");
document.body.appendChild(ov);
ov.addEventListener("mousedown", e => { if (e.target === ov) closeSpace(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && ov.classList.contains("open")) closeSpace(); });
function openOv(html, small) { ov.innerHTML = `<div class="ec-box${small ? " sm" : ""}">${html}</div>`; ov.classList.add("open"); document.body.style.overflow = "hidden"; const t = $("ec-t"); t && t.focus(); }
function closeSpace() { ov.classList.remove("open"); ov.innerHTML = ""; document.body.style.overflow = ""; }
const head = (rb, title) => `<div class="ec-hd"><div style="flex:1"><div class="rb">${esc(rb)}</div><h2 id="ec-t" tabindex="-1">${esc(title)}</h2></div><button type="button" class="ec-x" data-ec="close" aria-label="Fermer">&times;</button></div>`;

function openLogin(after) {
  openOv(head("Espace client", "Connexion") + `<div class="ec-bd"><p class="ec-note ec-demo">Démonstration fictive : n'utilisez pas de vraies informations personnelles.</p>
    <button type="button" class="ec-d" data-ec="fake"><b>D</b> Démo : remplir avec un client fictif</button>
    <form id="ec-login" novalidate><div class="ec-row"><div class="ec-f"><label for="ec-nom">Nom</label><input id="ec-nom" required autocomplete="family-name"></div><div class="ec-f"><label for="ec-prenom">Prénom</label><input id="ec-prenom" required autocomplete="given-name"></div></div>
    <div class="ec-f"><label for="ec-client">Numéro de client</label><input id="ec-client" required autocomplete="off"></div>
    <div class="ec-f"><label for="ec-email">Adresse email</label><input id="ec-email" type="email" required autocomplete="email"></div>
    <p id="ec-err" class="ec-note" hidden></p>
    <div class="ec-acts"><button type="button" class="btn g" data-ec="close">Annuler</button><button class="btn p" type="submit">Me connecter</button></div></form></div>`, true);
  $("ec-login").onsubmit = e => {
    e.preventDefault();
    const v = { nom: $("ec-nom").value.trim(), prenom: $("ec-prenom").value.trim(), client: $("ec-client").value.trim(), email: $("ec-email").value.trim() };
    if (!v.nom || !v.prenom || !/^[A-Za-z0-9-]{6,14}$/.test(v.client) || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email)) { const er = $("ec-err"); er.hidden = false; er.textContent = "Complétez les 4 champs (numéro de client : 6 à 14 caractères)" + (isDemo() ? ", ou utilisez le bouton D." : "."); return; }
    setIdent(v); closeSpace(); if (after) after(); else if (PAGE()) renderPage();
  };
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-ec]"); if (!b || !(ov.contains(b) || (PAGE() && PAGE().contains(b)))) return;
  const a = b.dataset.ec;
  if (a === "close") closeSpace();
  if (a === "fake") { const f = fakeIdent(); [["ec-nom", f.nom], ["ec-prenom", f.prenom], ["ec-client", f.client], ["ec-email", f.email]].forEach(([id, v]) => { if ($(id)) $(id).value = v; }); }
  if (a === "logout") logout();
  if (a === "new") renderNew();
  if (a === "tk") { view.ticket = b.dataset.id; view.creating = false; render(); }
  if (a === "send") send();
  if (a === "sugg") { const i = $("ec-in"); if (i) { i.value = b.dataset.t; i.focus(); } }
  if (a === "ok") sendText("Ça marche, le problème est résolu. Merci !");
  if (a === "ko") sendText("J'ai essayé, mais ça ne marche toujours pas.");
  if (a === "filter") { view.filter = b.dataset.f; render(); }
});

/* ---------- données ---------- */
const view = { ticket: null, creating: false, filter: "toutes", q: "" };
let bus = null;
const host = () => PAGE() || (ov.classList.contains("open") ? $("ec-space") : null);
const render = keep => PAGE() ? renderPage(keep) : renderSpace(keep);
const busReady = initBus().then(b => { bus = b; b.onChange(() => { if (host() && !view.creating) render(true); }); if (PAGE()) renderPage(); return b; });
applyMode();
function myTickets() {
  const v = ident(); if (!bus || !v) return [];
  const ev = bus.events();
  return bus.tickets().filter(t => t.client_numero === v.client).map(t => derive(t, ev)).sort((a, b) => b.t_ms - a.t_ms);
}
const rub = k => (TREES()[k] || {}).t || k;
const when = ms => new Date(ms).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/* ---------- réponses proposées au client (mode démo) ---------- */
function suggestions(t) {
  const S = SCN(); if (!S || !isDemo() || t.closed) return [];
  const lastTech = [...t.events].reverse().find(e => e.type === "message" && e.auteur === "technicien");
  const lastMsg = [...t.events].reverse().find(e => e.type === "message");
  if (!lastTech || (lastMsg && lastMsg.auteur === "client")) return [];
  const c = S.CASES.find(x => x.id === t.cas_id), pe = c ? S.PERSONAS[c.id] : null, q = lastTech.texte.trim();
  if (t.status === "attente_client") return pe ? [pe.ok, pe.ko].filter(Boolean) : [];
  if (/escalad|spécialisé|niveau 2/i.test(q)) return pe && pe.esc ? [pe.esc] : ["Merci, j'attends votre appel."];
  if (q === S.Q_SECU || /question de sécurité/i.test(q)) return pe ? [pe.secu] : ["Non, aucun danger.", "Oui, il y a une odeur de brûlé."];
  if (pe && pe.cadQ && q === pe.cadQ) return [pe.cadR];
  if (c && c.cadrage && c.cadrage.options.includes(q)) return [q === c.cadrage.options[c.cadrage.bonne] ? c.cadrage.reponse : "Je ne sais pas, moi… Je vous ai dit que ça ne marchait pas."];
  if (c && c.qt && c.qt.options.includes(q)) return [q === c.qt.options[c.qt.bonne] ? c.qt.reponse : "Euh… je ne vois pas bien le rapport avec mon problème."];
  if (/^bonjour/i.test(q)) return ["Bonjour, merci de me répondre."];
  if (c && c.qt && /\?\s*$/.test(q)) return [c.qt.reponse, "Non, je ne crois pas.", "Je ne sais pas."];
  return /\?\s*$/.test(q) ? ["Oui.", "Non.", "Je ne sais pas."] : [];
}

/* ---------- fenêtre « espace client » (portail, simulateur) ---------- */
async function openSpace(ticketId) {
  if (!ident()) return openLogin(() => openSpace(ticketId));
  await busReady; if (ticketId) view.ticket = ticketId; view.creating = false;
  const v = ident();
  openOv(head("Espace client", `Bonjour ${v.prenom} ${v.nom}`) + `<div class="ec-bd" id="ec-space"></div>`);
  renderSpace();
}
function listHtml(list, page) {
  return list.map(t => `<button type="button" class="ec-tk" data-ec="tk" data-id="${esc(t.ticket_id)}"${t.ticket_id === view.ticket ? ' aria-current="true"' : ""}><b>${esc(t.ticket_id)} · ${esc(rub(t.rubrique))}</b><small>${page ? esc(when(t.t_ms)) + " · " : ""}${esc(t.sujet.slice(0, 70))}</small><span class="ec-st ${t.status}">${STATUS[t.status] || t.status}</span></button>`).join("") || `<p class="ec-empty">Aucune demande.</p>`;
}
function renderSpace(keepScroll) {
  const box = $("ec-space"); if (!box || view.creating) return;
  const list = myTickets();
  if (!view.ticket && list[0]) view.ticket = list[0].ticket_id;
  const cur = list.find(t => t.ticket_id === view.ticket);
  const state = saveState();
  box.innerHTML = `<div class="ec-grid"><div class="ec-list"><p style="margin:0 0 8px;font-weight:700">Mes demandes récentes</p>
      <button type="button" class="btn p" data-ec="new" style="width:100%;margin-bottom:10px">Nouvelle demande d'assistance</button>
      ${listHtml(list.slice(0, 4))}
      <p style="margin:6px 0 0"><a class="ec-link" href="mes-demandes.html"${new URLSearchParams(location.search).has("sim") ? ' target="_blank" rel="noopener"' : ""}>Tout mon historique (${list.length}) →</a></p>
    </div><div class="ec-chat">${cur ? chat(cur) : `<p class="ec-empty">Choisissez une demande, ou ouvrez-en une nouvelle.</p>`}</div></div>`;
  restoreState(state, keepScroll);
}
function saveState() { const m = $("ec-msgs"); return { atBottom: !m || m.scrollTop + m.clientHeight >= m.scrollHeight - 30, draft: $("ec-in") ? $("ec-in").value : "", focus: document.activeElement && document.activeElement.id }; }
function restoreState(s, keepScroll) {
  const m = $("ec-msgs"); if (m && (s.atBottom || !keepScroll)) m.scrollTop = m.scrollHeight;
  const i = $("ec-in"); if (i) { i.value = s.draft; i.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }; if (s.focus === "ec-in") i.focus(); }
  const q = $("ec-q"); if (q) { q.oninput = () => { view.q = q.value; render(); }; if (s.focus === "ec-q") { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
}
function chat(t, page) {
  const techName = (t.events.slice().reverse().find(e => e.type === "message" && e.auteur === "technicien") || {}).valeur;
  const state = t.status === "nouveau" ? "En attente d'un technicien…" : t.closed ? STATUS[t.status] : `${techName || "Un technicien"} suit votre demande`;
  const msgs = t.messages.map(e => e.type === "statut" ? `<div class="ec-m sys">${esc(e.texte)}</div>`
    : e.auteur === "client" ? `<div class="ec-m me"><span class="w">Vous<span>${esc(when(e.t_ms))}</span></span>${esc(e.texte)}</div>`
    : `<div class="ec-m tech"><span class="w">${esc(e.valeur || "Technicien")} · technicien Novalia<span>${esc(when(e.t_ms))}</span></span>${esc(e.texte).replace(/\n/g, "<br>")}</div>`).join("");
  const sg = suggestions(t);
  const tl = page ? `<ul class="ec-tl"><li><b>${esc(when(t.t_ms))}</b>Demande ouverte</li>${t.events.filter(e => e.type === "statut" && e.texte && e.valeur !== "nouveau").map(e => `<li><b>${esc(when(e.t_ms))}</b>${esc(e.texte)}</li>`).join("")}${t.closed ? `<li><b>Durée</b>${esc(fmtS(t.duree_s))}</li>` : ""}</ul>` : "";
  return `<div class="ec-chathd"><b>${esc(t.ticket_id)} · ${esc(rub(t.rubrique))}</b><span class="ec-st ${t.status}">${esc(state)}</span></div>
    <div class="ec-msgs" id="ec-msgs" aria-live="polite">${msgs}</div>
    ${t.status === "attente_client" ? `<div class="ec-conf"><button type="button" class="btn p" data-ec="ok">Ça marche, merci</button><button type="button" class="btn s" data-ec="ko">Ça ne marche toujours pas</button></div>` : ""}
    ${t.closed ? `<p class="ec-empty" style="padding:10px">Demande clôturée. Vous pouvez ouvrir une nouvelle demande à tout moment.</p>` :
      `${sg.length ? `<div class="ec-sugg ec-demo"><span>Réponses proposées (démo) :</span>${sg.map(x => `<button type="button" data-ec="sugg" data-t="${esc(x)}">${esc(x)}</button>`).join("")}</div>` : ""}
       <div class="ec-comp"><textarea id="ec-in" maxlength="1000" placeholder="Écrivez votre message au technicien…" aria-label="Votre message"></textarea><button type="button" class="btn p" data-ec="send">Envoyer</button></div>`}${tl}`;
}

/* ---------- nouvelle demande ---------- */
function renderNew() {
  const box = host(); if (!box) return; view.creating = true; view.ticket = null;
  const T = TREES(), S = SCN();
  box.innerHTML = `<h3 style="margin-top:0">Nouvelle demande d'assistance</h3>
    ${S ? `<div class="ec-demo ec-scn"><div class="ec-f" style="margin:0"><label for="ec-sc">Scénario de démo (facultatif)</label><select id="ec-sc"><option value="">Aucun : je décris moi-même</option>${S.FAM_ORDER.map(f => `<optgroup label="${esc(f)}">` + S.CASES.filter(c => c.fam === f).map(c => `<option value="${c.id}">${c.id} · ${esc(c.t)}</option>`).join("") + "</optgroup>").join("")}</select></div><p class="ec-note" style="margin:8px 0 0">Le scénario remplit la rubrique et la description, puis propose les réponses du client pendant le chat.</p></div>` : ""}
    <div class="ec-f"><label for="ec-rub">Rubrique</label><select id="ec-rub">${Object.keys(T).map(k => `<option value="${k}">${esc(T[k].t)}</option>`).join("")}</select></div>
    <div class="ec-f"><label for="ec-desc">Décrivez votre problème</label><textarea id="ec-desc" maxlength="600"></textarea></div>
    <div class="ec-acts"><button type="button" class="btn g" id="ec-cancel">Annuler</button><button type="button" class="btn p" id="ec-open">Ouvrir la demande</button></div>`;
  let cas = "";
  if ($("ec-sc")) $("ec-sc").onchange = e => { const c = S.CASES.find(x => x.id === e.target.value); cas = c ? c.id : ""; if (c) { $("ec-rub").value = c.rub; $("ec-desc").value = c.msg; } };
  $("ec-cancel").onclick = () => { view.creating = false; render(); };
  $("ec-open").onclick = async () => {
    const desc = $("ec-desc").value.trim(); if (!desc) { $("ec-desc").focus(); return; }
    const t = await createTicket({ rubrique: $("ec-rub").value, sujet: desc, cas_id: isDemo() ? cas : "" });
    view.creating = false; view.ticket = t.ticket_id; render();
  };
  $("ec-desc").focus();
}
async function createTicket({ rubrique, sujet, contexte, cas_id, vitesse, canal }) {
  await busReady; const v = ident();
  const t = await bus.createTicket({ client_nom: v.nom, client_prenom: v.prenom, client_numero: v.client, client_email: v.email, rubrique, sujet, contexte, cas_id, vitesse, canal: canal || (new URLSearchParams(location.search).has("sim") ? "simulateur" : "portail") });
  await bus.addEvent({ ticket_id: t.ticket_id, type: "message", auteur: "client", texte: sujet });
  await bus.addEvent({ ticket_id: t.ticket_id, type: "statut", auteur: "systeme", valeur: "nouveau", texte: `Demande ${t.ticket_id} ouverte : un technicien va vous répondre.` });
  return t;
}
async function sendText(text) { if (!view.ticket || !text) return; await busReady; await bus.addEvent({ ticket_id: view.ticket, type: "message", auteur: "client", texte: text }); }
function send() { const i = $("ec-in"); if (!i) return; const v = i.value.trim(); if (!v) return; i.value = ""; sendText(v); }

/* ---------- page complète : historique des demandes ---------- */
function renderPage(keepScroll) {
  const box = PAGE(); if (!box || view.creating) return;
  const v = ident();
  if (!v) { box.innerHTML = `<div class="ec-empty"><p>Connectez-vous pour voir l'historique de vos demandes.</p><button type="button" class="btn p" id="ec-plogin">Se connecter</button></div>`; $("ec-plogin").onclick = () => openLogin(); return; }
  if (!bus) { box.innerHTML = `<p class="ec-empty">Chargement de vos demandes…</p>`; return; }
  const all = myTickets(), q = view.q.toLowerCase(), f = view.filter;
  const list = all.filter(t => (f === "toutes" || (f === "cours" ? !t.closed : t.closed)) && (!q || (t.ticket_id + " " + t.sujet + " " + rub(t.rubrique)).toLowerCase().includes(q)));
  if (!view.ticket && list[0]) view.ticket = list[0].ticket_id;
  const cur = all.find(t => t.ticket_id === view.ticket);
  const state = saveState();
  const closed = all.filter(t => t.closed), avg = closed.length ? closed.reduce((s, t) => s + t.duree_s, 0) / closed.length : null;
  box.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:12px">
      <div><h1 style="margin:0;font-size:1.6rem">Mes demandes</h1><p style="margin:2px 0 0;color:var(--mut)">${esc(v.prenom)} ${esc(v.nom)} · client n° ${esc(v.client)} · ${esc(v.email)}</p></div>
      <div style="display:flex;gap:8px"><button type="button" class="btn g" data-ec="logout">Se déconnecter</button><button type="button" class="btn p" data-ec="new">Nouvelle demande</button></div></div>
    <div class="ec-sum"><div><b>${all.length}</b><span>demandes au total</span></div><div><b>${all.filter(t => !t.closed).length}</b><span>en cours</span></div><div><b>${all.filter(t => t.status === "resolu").length}</b><span>résolues</span></div><div><b>${fmtS(avg)}</b><span>durée moyenne de traitement</span></div></div>
    <div class="ec-grid" style="background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px"><div class="ec-list">
      <div class="ec-filters" role="group" aria-label="Filtrer">${[["toutes", "Toutes"], ["cours", "En cours"], ["closes", "Clôturées"]].map(([k, l]) => `<button type="button" data-ec="filter" data-f="${k}" aria-pressed="${f === k}">${l}</button>`).join("")}</div>
      <input class="ec-search" id="ec-q" type="search" placeholder="Rechercher (numéro, mot-clé)" value="${esc(view.q)}" aria-label="Rechercher une demande">
      ${listHtml(list, true)}
    </div><div class="ec-chat" id="ec-newhost">${cur ? chat(cur, true) : `<p class="ec-empty">Aucune demande sélectionnée.</p>`}</div></div>`;
  restoreState(state, keepScroll);
}

/* ---------- depuis le parcours guidé du portail ---------- */
async function openFromPortal({ rubrique, sujet, contexte }) { const t = await createTicket({ rubrique, sujet, contexte }); await openSpace(t.ticket_id); return t; }
window.NovaliaEspace = { ident, setIdent, fakeIdent, openSpace, openLogin, openFromPortal, isDemo };
if (PAGE()) { const id = new URLSearchParams(location.search).get("t"); if (id) view.ticket = id; renderPage(); }

/* ---------- pilotage par le simulateur ---------- */
window.SimAPI = {
  async login(v) { setDemo(true); setIdent(v); await openSpace(); },
  async openTicket({ rubrique, message, cas_id, vitesse }) {
    if (!$("ec-space")) await openSpace();
    const t = await createTicket({ rubrique, sujet: message, cas_id, vitesse, canal: "simulateur" });
    view.ticket = t.ticket_id; view.creating = false; renderSpace(); return t.ticket_id;
  },
  async say(text, typeMs = 900) {
    const i = $("ec-in");
    if (i) { const n = text.length, chunk = Math.max(1, Math.ceil(n / 40)), step = Math.max(8, typeMs / 40); for (let k = chunk; k <= n + chunk - 1; k += chunk) { i.value = text.slice(0, k); await new Promise(r => setTimeout(r, step)); } i.value = ""; }
    await sendText(text);
  },
  reset() { closeSpace(); }
};
