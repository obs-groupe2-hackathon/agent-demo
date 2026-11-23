// app.js — Agent de diagnostic Novalia (cas pédagogique fictif, données SYNTHETIC)
// Chaque utilisateur apporte son fournisseur et sa clé : aucune clé n'est écrite dans ce fichier.
import { firebaseConfig } from "./firebase-config.js";

export const FIREBASE_VERSION = "12.0.0";
const STORE_KEY = "novalia.agent.connexion";
const MAX_HISTORY = 20;

export const PROVIDERS = {
  groq:      { label: "Groq", kind: "openai", base: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-20b", keyUrl: "https://console.groq.com/keys" },
  openai:    { label: "ChatGPT (OpenAI)", kind: "openai", base: "https://api.openai.com/v1", model: "gpt-4o-mini", keyUrl: "https://platform.openai.com/api-keys" },
  anthropic: { label: "Claude (Anthropic)", kind: "anthropic", base: "https://api.anthropic.com/v1", model: "claude-haiku-5-5", keyUrl: "https://console.anthropic.com/settings/keys" },
  gemini:    { label: "Gemini (Google)", kind: "gemini", base: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-2.0-flash", keyUrl: "https://aistudio.google.com/apikey" },
  other:     { label: "Autre (compatible OpenAI)", kind: "openai", base: "", model: "", keyUrl: "" }
};

export const DEFAULT_SYSTEM = `Tu es l'agent de diagnostic de Novalia Services (cas pédagogique fictif).
Tu aides un technicien interne ou un conseiller du support client à diagnostiquer un incident de maintenance B2B.
1. S'il manque une information indispensable (équipement, code erreur, symptôme, contrat), pose au plus 3 questions courtes et ne donne pas encore de diagnostic.
2. Sinon, réponds en 5 lignes exactement :
Diagnostic : ...
Cause probable : ...
Action recommandée : ...
Confiance : faible, moyenne ou élevée
Validation humaine : requise ou non (toujours requise si la confiance est faible ou si le cas est critique)
3. N'invente aucune référence de procédure ou de contrat. Si tu n'as pas de source, dis-le.
Réponds en français, brièvement.`;

export const EXAMPLES = [
  "Client Logistique Borel (fictif), contrat CT-2001 Standard. Commutateur S48, code E-503 : débit divisé par deux sur les ports 1 à 12 depuis ce matin. Câbles vérifiés.",
  "Ça ne marche plus chez nous, pouvez-vous regarder ?",
  "CRITIQUE. Clinique Saint-Aubin (fictif), contrat CT-3001 Premium 24/7. Pare-feu F500, code F-900 : redémarre toutes les 5 minutes, applications inaccessibles."
];

// ---------- Logique pure (testable sans navigateur) ----------

export function trimHistory(history, max = MAX_HISTORY) {
  let h = history.slice(-max);
  while (h.length && h[0].role !== "user") h = h.slice(1); // Claude et Gemini exigent un premier message utilisateur
  return h;
}

export function buildRequest(cfg, model, system, history) {
  const p = PROVIDERS[cfg.provider];
  const base = (cfg.provider === "other" ? cfg.base : p.base).replace(/\/+$/, "");
  if (p.kind === "anthropic") {
    return { url: `${base}/messages`, init: { method: "POST", headers: {
      "content-type": "application/json", "x-api-key": cfg.key, "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true" },
      body: JSON.stringify({ model, max_tokens: 1024, system, messages: history }) } };
  }
  if (p.kind === "gemini") {
    return { url: `${base}/models/${encodeURIComponent(model)}:generateContent`, init: { method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": cfg.key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] },
        contents: history.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })) }) } };
  }
  return { url: `${base}/chat/completions`, init: { method: "POST",
    headers: { "content-type": "application/json", "authorization": `Bearer ${cfg.key}` },
    body: JSON.stringify({ model, temperature: 0.2, messages: [{ role: "system", content: system }, ...history] }) } };
}

export function parseResponse(kind, j) {
  if (kind === "anthropic") return { text: (j.content || []).filter(c => c.type === "text").map(c => c.text).join(""),
    tokensIn: j.usage?.input_tokens ?? null, tokensOut: j.usage?.output_tokens ?? null };
  if (kind === "gemini") return { text: (j.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join(""),
    tokensIn: j.usageMetadata?.promptTokenCount ?? null, tokensOut: j.usageMetadata?.candidatesTokenCount ?? null };
  return { text: j.choices?.[0]?.message?.content ?? "",
    tokensIn: j.usage?.prompt_tokens ?? null, tokensOut: j.usage?.completion_tokens ?? null };
}

const NOT_CHAT = /whisper|tts|orpheus|playai|embed|guard|image|dall|audio|moder|realtime|transcri|vision-preview|search|aqa|imagen|veo|compound/i;
const PREFERRED = /gpt-oss|llama|qwen|mistral|mixtral|gemma|kimi|gpt-4|gpt-5|claude/i;

export async function listModels(cfg, fetchFn = fetch) {
  const p = PROVIDERS[cfg.provider];
  const base = (cfg.provider === "other" ? cfg.base : p.base).replace(/\/+$/, "");
  let url, headers;
  if (p.kind === "anthropic") { url = `${base}/models`; headers = { "x-api-key": cfg.key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }; }
  else if (p.kind === "gemini") { url = `${base}/models`; headers = { "x-goog-api-key": cfg.key }; }
  else { url = `${base}/models`; headers = { authorization: `Bearer ${cfg.key}` }; }
  const r = await fetchFn(url, { headers });
  if (!r.ok) return [];
  const j = await r.json();
  if (p.kind === "gemini") {
    const ids = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map(m => m.name.replace(/^models\//, "")).filter(id => !NOT_CHAT.test(id));
    return [...ids.filter(id => /flash/.test(id)), ...ids.filter(id => !/flash/.test(id))];
  }
  const ids = (j.data || []).map(m => m.id).filter(id => id && !NOT_CHAT.test(id));
  return [...ids.filter(id => PREFERRED.test(id)), ...ids.filter(id => !PREFERRED.test(id))];
}

export class ApiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

export function errorMessage(status, detail = "") {
  const d = detail ? ` ${detail}` : "";
  if (status === 401 || status === 403) return `Clé refusée (${status}). Vérifiez la clé entière et le fournisseur choisi.${d}`;
  if (status === 404) return `Adresse ou modèle introuvable (404). Videz le champ Modèle pour le choix automatique.${d}`;
  if (status === 429) return `Trop de requêtes (429) : quota atteint. Attendez une minute ou changez de modèle.${d}`;
  if (status === 400) return `Requête refusée (400).${d}`;
  return `Erreur du fournisseur (${status}).${d}`;
}

async function callOnce(cfg, model, system, history, fetchFn) {
  const { url, init } = buildRequest(cfg, model, system, history);
  let r;
  try { r = await fetchFn(url, init); }
  catch { throw new ApiError("Impossible de joindre le fournisseur (réseau filtré ou appel direct refusé, voir la console F12).", 0); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(errorMessage(r.status, j.error?.message ? `Détail : ${j.error.message}` : ""), r.status);
  return parseResponse(PROVIDERS[cfg.provider].kind, j);
}

// Modèle saisi : respecté tel quel. Champ vide : modèle par défaut, puis repli via la liste des modèles.
export async function callModel(cfg, system, history, fetchFn = fetch) {
  const p = PROVIDERS[cfg.provider];
  const userModel = (cfg.model || "").trim();
  const t0 = Date.now();
  if (userModel) return { ...(await callOnce(cfg, userModel, system, history, fetchFn)), model: userModel, latencyMs: Date.now() - t0 };
  const tried = [];
  let candidates = p.model ? [p.model] : [];
  if (cfg.resolvedModel) candidates = [cfg.resolvedModel, ...candidates.filter(m => m !== cfg.resolvedModel)];
  let listed = false;
  for (let i = 0; i < 6; i++) {
    if (!candidates.length && !listed) { listed = true; candidates = (await listModels(cfg, fetchFn)).filter(m => !tried.includes(m)).slice(0, 3); }
    const model = candidates.shift();
    if (!model) break;
    tried.push(model);
    try { return { ...(await callOnce(cfg, model, system, history, fetchFn)), model, latencyMs: Date.now() - t0 }; }
    catch (e) { if (e.status !== 404 && e.status !== 400) throw e; }
  }
  throw new ApiError(errorMessage(404, tried.length ? `Modèles essayés : ${tried.join(", ")}.` : ""), 404);
}

export function isFirebaseConfigured(c) {
  return !!(c && c.apiKey && c.projectId && !/^VOTRE|^YOUR|xxxx/i.test(c.apiKey) && !/^VOTRE|^YOUR/i.test(c.projectId));
}

export function estimateCost(tokensIn, tokensOut, priceIn, priceOut) {
  if (!priceIn && !priceOut) return null;
  return (tokensIn * (priceIn || 0) + tokensOut * (priceOut || 0)) / 1e6;
}

// ---------- Interface (navigateur uniquement) ----------

if (typeof document !== "undefined") {
  const $ = id => document.getElementById(id);
  const state = { cfg: null, history: [], db: null, fs: null, totals: { n: 0, tin: 0, tout: 0, ms: 0 } };
  const safeGet = (s, k) => { try { return s.getItem(k); } catch { return null; } };
  const safeSet = (s, k, v) => { try { s.setItem(k, v); } catch {} };
  const safeDel = (s, k) => { try { s.removeItem(k); } catch {} };

  // Formulaire de connexion
  $("provider").innerHTML = Object.entries(PROVIDERS).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join("");
  const syncProvider = () => {
    const p = PROVIDERS[$("provider").value];
    $("baseRow").hidden = $("provider").value !== "other";
    $("model").placeholder = p.model ? `Vide = automatique (${p.model})` : "Nom du modèle (facultatif)";
    $("keyLink").hidden = !p.keyUrl; $("keyLink").href = p.keyUrl || "#";
  };
  $("provider").addEventListener("change", syncProvider);
  syncProvider();
  $("system").value = DEFAULT_SYSTEM;

  const showChat = () => {
    $("login").hidden = true; $("chat").hidden = false;
    $("who").textContent = `${PROVIDERS[state.cfg.provider].label}${state.cfg.model ? " · " + state.cfg.model : " · modèle automatique"}`;
    $("msg").focus();
  };

  const saved = safeGet(localStorage, STORE_KEY) || safeGet(sessionStorage, STORE_KEY);
  if (saved) { try { state.cfg = JSON.parse(saved); showChat(); } catch {} }

  $("loginForm").addEventListener("submit", e => {
    e.preventDefault();
    const cfg = { provider: $("provider").value, base: $("base").value.trim(), model: $("model").value.trim(), key: $("key").value.trim() };
    const err = $("loginErr"); err.textContent = "";
    if (!cfg.key) { err.textContent = "Collez votre clé API."; return; }
    if (cfg.provider === "other") {
      if (!/^https:\/\//.test(cfg.base) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(cfg.base)) { err.textContent = "Adresse du service : https obligatoire (sauf localhost)."; return; }
    }
    state.cfg = cfg;
    const store = $("remember").checked ? localStorage : sessionStorage;
    safeDel(localStorage, STORE_KEY); safeDel(sessionStorage, STORE_KEY);
    safeSet(store, STORE_KEY, JSON.stringify(cfg));
    $("key").value = "";
    showChat();
  });

  $("forget").addEventListener("click", () => {
    safeDel(localStorage, STORE_KEY); safeDel(sessionStorage, STORE_KEY);
    state.cfg = null; state.history = []; $("log").replaceChildren();
    $("chat").hidden = true; $("login").hidden = false;
  });

  // Conversation
  const addBubble = (role, text, meta) => {
    const div = document.createElement("div"); div.className = `msg ${role}`;
    const p = document.createElement("p"); p.textContent = text; div.append(p); // textContent : aucun HTML interprété
    if (meta) { const m = document.createElement("small"); m.textContent = meta; div.append(m); }
    $("log").append(div); div.scrollIntoView({ block: "end", behavior: "smooth" });
    return div;
  };

  const renderTotals = () => {
    const t = state.totals, pin = parseFloat($("priceIn").value) || 0, pout = parseFloat($("priceOut").value) || 0;
    const cost = estimateCost(t.tin, t.tout, pin, pout);
    $("kN").textContent = t.n;
    $("kTok").textContent = (t.tin + t.tout).toLocaleString("fr-FR");
    $("kMs").textContent = t.n ? Math.round(t.ms / t.n).toLocaleString("fr-FR") + " ms" : "—";
    $("kCost").textContent = cost === null ? "tarif à saisir" : (cost < 0.01 ? cost.toFixed(5) : cost.toFixed(3)) + " $";
    $("kCostPer").textContent = cost === null || !t.n ? "—" : (cost / t.n).toFixed(5) + " $";
  };
  ["priceIn", "priceOut"].forEach(id => $(id).addEventListener("input", renderTotals));

  const send = async text => {
    if (!text.trim() || !state.cfg) return;
    addBubble("user", text);
    state.history = trimHistory([...state.history, { role: "user", content: text }]);
    $("send").disabled = true; $("msg").value = "";
    const wait = addBubble("assistant pending", "L'agent réfléchit…");
    try {
      const r = await callModel(state.cfg, $("system").value || DEFAULT_SYSTEM, state.history);
      if (!state.cfg.model) state.cfg.resolvedModel = r.model;
      wait.remove();
      const meta = `${r.model} · ${r.tokensIn ?? "?"} + ${r.tokensOut ?? "?"} tokens · ${r.latencyMs} ms`;
      addBubble("assistant", r.text || "(réponse vide)", meta);
      state.history = trimHistory([...state.history, { role: "assistant", content: r.text }]);
      Object.assign(state.totals, { n: state.totals.n + 1, tin: state.totals.tin + (r.tokensIn || 0), tout: state.totals.tout + (r.tokensOut || 0), ms: state.totals.ms + r.latencyMs });
      renderTotals();
      if ($("save").checked) saveExchange(text, r);
    } catch (e) {
      wait.remove(); addBubble("error", e.message);
      state.history = state.history.slice(0, -1);
    } finally { $("send").disabled = false; $("msg").focus(); }
  };

  $("chatForm").addEventListener("submit", e => { e.preventDefault(); send($("msg").value); });
  $("msg").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send($("msg").value); } });
  $("examples").innerHTML = EXAMPLES.map((x, i) => `<button type="button" data-i="${i}">Exemple ${i + 1}</button>`).join("");
  $("examples").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { $("msg").value = EXAMPLES[b.dataset.i]; $("msg").focus(); } });
  $("resetSystem").addEventListener("click", () => { $("system").value = DEFAULT_SYSTEM; });
  $("clear").addEventListener("click", () => { state.history = []; $("log").replaceChildren(); });

  // Firestore (facultatif)
  async function initFirestore() {
    if (!isFirebaseConfigured(firebaseConfig)) return;
    try {
      const appMod = await import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`);
      const fs = await import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`);
      state.db = fs.getFirestore(appMod.initializeApp(firebaseConfig)); state.fs = fs;
      $("saveRow").hidden = false; $("recentBox").hidden = false; loadRecent();
    } catch (e) { console.error("Firestore", e); $("fsErr").textContent = "Firestore indisponible : vérifiez firebase-config.js et FIREBASE_VERSION."; }
  }
  async function saveExchange(question, r) {
    const { collection, addDoc, serverTimestamp } = state.fs;
    try {
      await addDoc(collection(state.db, "conversations"), {
        question: question.slice(0, 2000), answer: (r.text || "").slice(0, 8000), createdAt: serverTimestamp(),
        provider: state.cfg.provider, model: r.model.slice(0, 100),
        tokensIn: r.tokensIn || 0, tokensOut: r.tokensOut || 0, latencyMs: r.latencyMs, source: "SYNTHETIC" });
      $("fsErr").textContent = ""; loadRecent();
    } catch (e) { $("fsErr").textContent = `Firestore n'a pas enregistré l'échange (${e.code || e.message}).`; }
  }
  async function loadRecent() {
    const { collection, query, orderBy, limit, getDocs } = state.fs;
    try {
      const snap = await getDocs(query(collection(state.db, "conversations"), orderBy("createdAt", "desc"), limit(5)));
      const ul = $("recent"); ul.replaceChildren();
      snap.forEach(d => { const li = document.createElement("li"); const x = d.data();
        li.textContent = `${x.question.slice(0, 80)} → ${x.tokensIn + x.tokensOut} tokens, ${x.latencyMs} ms`; ul.append(li); });
      if (!ul.children.length) { const li = document.createElement("li"); li.textContent = "Aucun échange enregistré."; ul.append(li); }
    } catch (e) { $("fsErr").textContent = `Lecture Firestore impossible (${e.code || e.message}).`; }
  }
  initFirestore();
  renderTotals();
}
