// ia.js — couche IA du portail Novalia (cas pédagogique fictif, données SYNTHETIC).
// Principe : les règles du portail répondent d'abord (0 token). L'IA n'intervient que si elles
// ne trouvent rien, et elle choisit une fiche des manuels Novalia au lieu d'inventer une procédure.
// La clé est saisie par l'utilisateur et reste dans son navigateur : aucune clé dans ce fichier.
import { PROVIDERS, callModel, isFirebaseConfigured } from "./llm.js?v=2026112805";
import { RELAY_URL } from "./relay-config.js?v=2026112805";
import { firebaseConfig } from "./firebase-config.js?v=2026112805";

const FIREBASE_VERSION = "12.0.0";
const STORE_KEY = "novalia.agent.connexion"; // partagé avec le labo : une seule connexion
// Tarifs en $ par million de tokens (entrée, sortie). HYPOTHÈSE relevée le 23/11/2026, à vérifier.
export const TARIFS = { "openai/gpt-oss-20b": [0.075, 0.30], "openai/gpt-oss-120b": [0.15, 0.60] };

// ---------- Logique pure (testable sans navigateur) ----------

export function norm(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/wi[- ]?fi/g, "wifi").replace(/[^a-z0-9]+/g, " ").trim();
}
const STOP = new Set("les des une que qui pour dans sur avec pas mon ton son mes mais est sont suis plus tres bien comme cette votre vous nous elle ils aux par fait faire peux peut puis donc car quand alors aussi encore tout tous toute meme avoir etre chez depuis".split(" "));
export function stems(s) { const o = new Set(); norm(s).split(" ").forEach(w => { if (w.length >= 3 && !STOP.has(w)) o.add(w.slice(0, 5)); }); return o; }

// Fiches d'une rubrique : les diagnostics atteignables dans son arbre de questions.
export function fichesOfTree(tree, L) {
  const seen = new Set(), out = [];
  Object.values(tree.n).forEach(n => n.o.forEach(o => { if (L[o[1]] && !seen.has(o[1])) { seen.add(o[1]); out.push(o[1]); } }));
  return out;
}

// Recherche simple dans les 86 fiches (titre compté double) pour le chat.
export function retrieveFiches(query, L, k = 8) {
  const q = [...stems(query)];
  if (!q.length) return [];
  return Object.keys(L).map(code => {
    const t = stems(L[code][0]), b = stems(L[code][0] + " " + L[code][1] + " " + L[code][2]);
    let s = 0; q.forEach(w => { if (b.has(w)) s += t.has(w) ? 2 : 1; });
    return { code, s };
  }).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, k).map(x => x.code);
}

export const SYSTEM = `Tu es l'agent de diagnostic de Novalia Services (cas pédagogique fictif).
Tu reçois la situation d'un client et une liste de fiches du manuel Novalia.
Choisis la fiche qui correspond le mieux à la situation. N'invente aucune fiche, cause ou procédure.
Si aucune fiche ne correspond clairement, réponds AUCUNE et propose une seule question utile à poser au client.
Réponds UNIQUEMENT par un objet JSON sur une ligne, sans texte autour :
{"code":"<code d'une fiche ou AUCUNE>","confiance":"faible|moyenne|elevee","explication":"<une phrase en français>","question":"<si AUCUNE, une question ; sinon vide>"}`;

export function buildUserPrompt({ equipement, reponses, libre, fiches, L }) {
  const lignes = [];
  if (equipement) lignes.push(`Équipement : ${equipement}`);
  if (reponses && reponses.length) { lignes.push("Réponses du client :"); reponses.forEach(r => lignes.push(`- ${r.q} → ${r.a}`)); }
  if (libre) lignes.push(`Description du client : ${libre}`);
  lignes.push("", "Fiches du manuel (code | titre | cause probable) :");
  fiches.forEach(c => lignes.push(`- ${c} | ${L[c][0]} | ${L[c][1]}`));
  return lignes.join("\n");
}

export function parseDiagnosis(text, validCodes) {
  const out = { code: null, confiance: "faible", explication: "", question: "" };
  const m = String(text || "").match(/\{[\s\S]*\}/);
  if (!m) return { ...out, explication: "Réponse de l'IA illisible." };
  let j; try { j = JSON.parse(m[0]); } catch { return { ...out, explication: "Réponse de l'IA illisible." }; }
  const code = String(j.code || "").trim();
  const conf = norm(j.confiance);
  return {
    code: validCodes.includes(code) ? code : null, // une fiche inventée est refusée
    confiance: conf.startsWith("elev") ? "elevee" : conf.startsWith("moy") ? "moyenne" : "faible",
    explication: String(j.explication || "").slice(0, 400),
    question: String(j.question || "").slice(0, 300)
  };
}

export function costUSD(model, tokensIn, tokensOut) {
  const t = TARIFS[model]; if (!t) return null;
  return (tokensIn * t[0] + tokensOut * t[1]) / 1e6;
}

export async function diagnose(cfg, { equipement, reponses, libre, fiches, L }, fetchFn = fetch) {
  const user = buildUserPrompt({ equipement, reponses, libre, fiches, L });
  const r = await callModel(cfg, SYSTEM, [{ role: "user", content: user }], fetchFn, { reasoningLow: true });
  const d = parseDiagnosis(r.text, fiches);
  const tokensIn = r.tokensIn || 0, tokensOut = r.tokensOut || 0;
  return { ...d, model: r.model, tokensIn, tokensOut, latencyMs: r.latencyMs, cout: costUSD(r.model, tokensIn, tokensOut) };
}

// ---------- Assistant étape par étape (processus du logigramme) ----------
export const SYSTEM_ASSIST = `Tu es l'assistant de diagnostic de Novalia Services (cas pédagogique fictif).
Tu reçois la demande d'un client, éventuellement ses réponses à des questions, et une liste de fiches du manuel. Suis ce processus :
1. sensible : true si danger physique (brûlé, fumée, étincelles, chaleur anormale), personne vulnérable qui dépend de la ligne (téléassistance, santé), ou fraude, piratage, vol de SIM. Sinon false.
2. claire : true si l'équipement ET le symptôme sont connus. Sinon false, et propose question_cadrage (une question courte).
3. candidats : 1 à 3 fiches plausibles, uniquement des codes de la liste, de la plus probable à la moins probable.
4. Si plusieurs candidats restent plausibles, question_tranche : une seule question fermée qui élimine des candidats. Sinon vide.
N'invente aucune fiche, cause ou procédure. Réponds UNIQUEMENT par un objet JSON sur une ligne, sans texte autour :
{"sensible":false,"motif":"","claire":true,"question_cadrage":"","candidats":[{"code":"<code>","confiance":"elevee|moyenne|faible"}],"question_tranche":"","explication":"<une phrase>"}`;

export function parseAssist(text, validCodes) {
  const out = { sensible: false, motif: "", claire: true, question_cadrage: "", candidats: [], question_tranche: "", explication: "", lisible: false };
  const m = String(text || "").match(/\{[\s\S]*\}/);
  if (!m) return out;
  let j; try { j = JSON.parse(m[0]); } catch { return out; }
  const conf = c => { const n = norm(c); return n.startsWith("elev") ? "elevee" : n.startsWith("moy") ? "moyenne" : "faible"; };
  const seen = new Set();
  const cands = (Array.isArray(j.candidats) ? j.candidats : []).map(c => ({ code: String((c && c.code) || "").trim(), confiance: conf(c && c.confiance) }))
    .filter(c => validCodes.includes(c.code) && !seen.has(c.code) && seen.add(c.code)).slice(0, 3); // fiche inventée refusée
  return {
    sensible: j.sensible === true || String(j.sensible).toLowerCase() === "true",
    motif: String(j.motif || "").slice(0, 200),
    claire: !(j.claire === false || String(j.claire).toLowerCase() === "false"),
    question_cadrage: String(j.question_cadrage || "").slice(0, 300),
    candidats: cands,
    question_tranche: String(j.question_tranche || "").slice(0, 300),
    explication: String(j.explication || "").slice(0, 400),
    lisible: true
  };
}

export async function assist(cfg, { equipement, reponses, libre, fiches, L }, fetchFn = fetch) {
  const user = buildUserPrompt({ equipement, reponses, libre, fiches, L });
  const r = await callModel(cfg, SYSTEM_ASSIST, [{ role: "user", content: user }], fetchFn, { reasoningLow: true });
  const d = parseAssist(r.text, fiches);
  const tokensIn = r.tokensIn || 0, tokensOut = r.tokensOut || 0;
  return { ...d, model: r.model, tokensIn, tokensOut, latencyMs: r.latencyMs, cout: costUSD(r.model, tokensIn, tokensOut) };
}

// ---------- Interface (navigateur uniquement) ----------

if (typeof document !== "undefined") {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safe = (f, d) => { try { return f(); } catch { return d; } };
  const state = { cfg: null, db: null, fs: null };
  const saved = safe(() => localStorage.getItem(STORE_KEY), null) || safe(() => sessionStorage.getItem(STORE_KEY), null);
  if (saved) state.cfg = safe(() => JSON.parse(saved), null);
  // Relais de l'équipe configuré : tout le monde est connecté à l'IA sans clé, sauf choix contraire enregistré.
  const OFF_KEY = "novalia.ia.equipe.off";
  if (!state.cfg && RELAY_URL && !safe(() => localStorage.getItem(OFF_KEY), null)) state.cfg = { provider: "equipe", model: "", key: "" };
  if (state.cfg && state.cfg.provider === "equipe" && !RELAY_URL) state.cfg = null;
  // Le relais doit répondre et avoir sa clé : sinon on revient à « Connecter l'IA » (règles seules ou clé personnelle).
  if (state.cfg && state.cfg.provider === "equipe") fetch(RELAY_URL.replace(/\/+$/, "") + "/v1/sante").then(r => r.json()).then(j => { if (!j.cle_configuree) throw 0; })
    .catch(() => { if (state.cfg && state.cfg.provider === "equipe") { state.cfg = null; render(); console.warn("Relais IA de l'équipe indisponible ou sans clé : IA non connectée."); } });

  const css = document.createElement("style");
  css.textContent = `
#iab.on{background:var(--acc);border-color:var(--acc);color:#000}
.iaov{position:fixed;inset:0;background:rgba(0,0,0,.45);display:none;align-items:center;justify-content:center;z-index:60;padding:16px}
.iaov.open{display:flex}
.iadlg{background:#fff;color:var(--tx);border-radius:18px;max-width:480px;width:100%;max-height:92vh;overflow:auto;padding:22px 24px;border-top:5px solid var(--dk)}
.iadlg h2{margin:0 0 4px;font-size:1.3rem}.iadlg p{margin:6px 0}
.iadlg label{display:block;font-weight:600;margin:14px 0 5px;font-size:.95rem}
.iadlg input,.iadlg select{width:100%;font:inherit;padding:10px 12px;border:1.5px solid var(--line);border-radius:10px;min-height:44px;background:#fff;color:var(--tx)}
.iadlg .chk{display:flex;gap:8px;align-items:center;font-weight:400}.iadlg .chk input{width:auto;min-height:0}
.iadlg .row{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}
.iadlg .err{color:#B42318;min-height:1.2em;font-size:.92rem}
.iadlg .hint{font-size:.85rem;color:var(--mut)}
.iabox{background:var(--acc-l);border:1px solid #F0C9A6;border-radius:14px;padding:14px 16px;margin:12px 0}
.iabox h4{margin:0 0 6px}.iabox p{margin:4px 0}
.iawait{color:var(--mut);font-style:italic}
.iameta{font-size:.82rem;color:var(--mut);margin-top:6px}`;
  document.head.appendChild(css);

  const ov = document.createElement("div"); ov.className = "iaov"; ov.id = "iaov";
  ov.innerHTML = `<div class="iadlg" role="dialog" aria-modal="true" aria-labelledby="iat">
    <h2 id="iat" tabindex="-1">Connecter l'IA</h2>
    <p>Sans IA, le portail répond avec ses règles (0 token). Avec l'IA, il analyse en plus les cas que les règles ne savent pas traiter, à partir des manuels Novalia.</p>
    <form id="iaf" novalidate>
      <label for="iap">Fournisseur</label><select id="iap"></select>
      <div id="iabr" hidden><label for="iabase">Adresse du service (compatible OpenAI)</label><input id="iabase" placeholder="https://…/v1" autocomplete="off"></div>
      <label for="iam">Modèle (facultatif)</label><input id="iam" autocomplete="off">
      <div id="iakw"><label for="iak">Clé API</label><input id="iak" type="password" autocomplete="off" spellcheck="false">
      <p class="hint"><a id="iakl" target="_blank" rel="noopener">Où trouver ma clé ?</a> La clé reste dans votre navigateur et n'est envoyée qu'au fournisseur choisi. Clé personnelle uniquement, à révoquer après la démo.</p></div>
      <p class="hint" id="iaeq" hidden>Aucune clé à saisir : l'IA passe par le relais de l'équipe, qui garde la clé à l'abri.</p>
      <label class="chk"><input type="checkbox" id="iar" checked> Mémoriser sur cet appareil</label>
      <p class="err" id="iae" role="alert"></p>
      <div class="row"><button class="btn p" type="submit">Se connecter</button><button class="btn g" type="button" id="iaforget">Déconnecter l’IA</button><button class="btn g" type="button" id="iax">Fermer</button></div>
    </form>
  </div>`;
  document.body.appendChild(ov);
  $("iap").innerHTML = Object.entries(PROVIDERS).filter(([k]) => k !== "equipe" || RELAY_URL).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join("");
  const syncP = () => { const p = PROVIDERS[$("iap").value]; $("iabr").hidden = $("iap").value !== "other";
    $("iam").placeholder = p.model ? `Vide = automatique (${p.model})` : "Nom du modèle"; $("iakl").hidden = !p.keyUrl; $("iakl").href = p.keyUrl || "#";
    $("iakw").hidden = !!p.relay; $("iaeq").hidden = !p.relay; };
  $("iap").addEventListener("change", syncP); syncP();

  const banner = document.querySelector(".demo p");
  const bannerOff = banner ? banner.innerHTML : "";
  const render = () => {
    const b = $("iab"); if (!b) return;
    b.classList.toggle("on", !!state.cfg);
    b.textContent = state.cfg ? `IA connectée · ${PROVIDERS[state.cfg.provider].label}` : "Connecter l'IA";
    if (banner) banner.innerHTML = state.cfg
      ? "<strong>Démonstration du hackathon (cas fictif Novalia Services).</strong> IA connectée : vos réponses et descriptions sont envoyées au fournisseur d'IA choisi. N'utilisez pas de vraies informations personnelles."
      : bannerOff;
  };
  const open = () => { ov.classList.add("open"); if (state.cfg) { $("iap").value = state.cfg.provider; syncP(); $("iam").value = state.cfg.model || ""; } $("iat").focus(); };
  const close = () => { ov.classList.remove("open"); $("iab") && $("iab").focus(); };
  $("iax").onclick = close;
  ov.addEventListener("click", e => { if (e.target === ov) close(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && ov.classList.contains("open")) close(); });
  $("iaf").addEventListener("submit", e => {
    e.preventDefault();
    const cfg = { provider: $("iap").value, base: $("iabase").value.trim(), model: $("iam").value.trim(), key: $("iak").value.trim() };
    if (!cfg.key && !PROVIDERS[cfg.provider].relay) { $("iae").textContent = "Collez votre clé API."; return; }
    safe(() => localStorage.removeItem(OFF_KEY));
    if (cfg.provider === "other" && !/^https:\/\//.test(cfg.base) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(cfg.base)) { $("iae").textContent = "Adresse : https obligatoire (sauf localhost)."; return; }
    safe(() => localStorage.removeItem(STORE_KEY)); safe(() => sessionStorage.removeItem(STORE_KEY));
    safe(() => ($("iar").checked ? localStorage : sessionStorage).setItem(STORE_KEY, JSON.stringify(cfg)));
    state.cfg = cfg; $("iak").value = ""; $("iae").textContent = ""; render(); close();
  });
  $("iaforget").onclick = () => { safe(() => localStorage.removeItem(STORE_KEY)); safe(() => sessionStorage.removeItem(STORE_KEY)); if (RELAY_URL) safe(() => localStorage.setItem(OFF_KEY, "1")); state.cfg = null; render(); $("iae").textContent = RELAY_URL ? "IA déconnectée sur cet appareil." : "Clé oubliée sur cet appareil."; };

  const btnIA = document.createElement("button");
  btnIA.className = "help"; btnIA.type = "button"; btnIA.id = "iab"; btnIA.style.marginLeft = "auto"; btnIA.onclick = open;
  const help = document.querySelector("header.top .help");
  if (help) help.parentNode.insertBefore(btnIA, help);
  render();

  // Firestore : demandes et diagnostics produits (base du coût par diagnostic validé)
  (async () => {
    if (!isFirebaseConfigured(firebaseConfig)) return;
    try {
      const appMod = await import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`);
      const fs = await import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`);
      state.db = fs.getFirestore(appMod.initializeApp(firebaseConfig)); state.fs = fs;
    } catch (e) { console.warn("Firestore indisponible", e); }
  })();

  async function record(r) {
    window.__IA_RECORDS = (window.__IA_RECORDS || []).concat([r]);
    if (!state.db) return;
    const { collection, addDoc, serverTimestamp } = state.fs;
    try {
      const dem = await addDoc(collection(state.db, "demandes"), {
        dossier_id: r.dossier.slice(0, 40), equipement: r.equipement.slice(0, 100), reponses: r.reponses.slice(0, 2000),
        cree_le: serverTimestamp(), donnee_fictive: true });
      await addDoc(collection(state.db, "diagnostics_produits"), {
        demande_id: dem.id, diagnostic_code: r.code.slice(0, 40), source: r.source, canal: r.canal, resultat: r.resultat.slice(0, 100),
        confiance: r.confiance, modele: (r.model || "").slice(0, 100), tokens: r.tokens, cout_usd: r.cout || 0,
        duree_s: Math.max(0, Math.round(r.duree_s)), valide: r.valide, cree_le: serverTimestamp(), donnee_fictive: true });
    } catch (e) { console.warn("Firestore : enregistrement refusé", e.code || e.message); }
  }

  window.NovaliaIA = {
    ready: () => !!state.cfg,
    open,
    record,
    esc,
    // Formulaire guidé : les règles n'ont rien trouvé dans l'arbre de la rubrique.
    async diagnoseTree(treeKey, reponses, libre) {
      const tree = window.TREES[treeKey];
      const fiches = fichesOfTree(tree, window.L);
      return diagnose(state.cfg, { equipement: tree.t, reponses, libre, fiches, L: window.L });
    },
    // Assistant étape par étape : sensible, claire, causes candidates, question qui tranche.
    async assistTree(treeKey, reponses, libre) {
      const tree = window.TREES[treeKey];
      const fiches = fichesOfTree(tree, window.L);
      return assist(state.cfg, { equipement: tree.t, reponses, libre, fiches, L: window.L });
    },
    // Chat : recherche dans les 86 fiches puis choix par l'IA.
    async diagnoseText(texte) {
      const fiches = retrieveFiches(texte, window.L, 8);
      if (!fiches.length) return { code: null, confiance: "faible", explication: "Aucune fiche proche dans les manuels.", question: "", tokensIn: 0, tokensOut: 0, latencyMs: 0, model: "", cout: 0 };
      return diagnose(state.cfg, { reponses: [], libre: texte, fiches, L: window.L });
    },
    label: c => ({ elevee: "élevée", moyenne: "moyenne", faible: "faible" }[c] || c)
  };
}
