// app.js — Agent de diagnostic Novalia (cas pédagogique fictif, données SYNTHETIC)
// Chaque utilisateur apporte son fournisseur et sa clé : aucune clé n'est écrite dans ce fichier.
import { firebaseConfig } from "./firebase-config.js";

export const FIREBASE_VERSION = "12.0.0";
const STORE_KEY = "novalia.agent.connexion";

export const PROVIDERS = {
  groq:      { label: "Groq", kind: "openai", base: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-20b", keyUrl: "https://console.groq.com/keys" },
  openai:    { label: "ChatGPT (OpenAI)", kind: "openai", base: "https://api.openai.com/v1", model: "gpt-4o-mini", keyUrl: "https://platform.openai.com/api-keys" },
  anthropic: { label: "Claude (Anthropic)", kind: "anthropic", base: "https://api.anthropic.com/v1", model: "claude-haiku-5-5", keyUrl: "https://console.anthropic.com/settings/keys" },
  gemini:    { label: "Gemini (Google)", kind: "gemini", base: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-2.0-flash", keyUrl: "https://aistudio.google.com/apikey" },
  other:     { label: "Autre (compatible OpenAI)", kind: "openai", base: "", model: "", keyUrl: "" }
};

// Deux versions de l'agent, comparées dans les mêmes conditions (même modèle, mêmes cas).
export const MODES = {
  initial: {
    label: "Agent initial",
    history: 20,
    reasoningLow: false,
    system: `Tu es l'agent de diagnostic de Novalia Services (cas pédagogique fictif).
Tu aides un technicien interne ou un conseiller du support client à diagnostiquer un incident de maintenance B2B.
1. S'il manque une information indispensable (équipement, code erreur, symptôme, contrat), pose au plus 3 questions courtes et ne donne pas encore de diagnostic.
2. Sinon, réponds en 5 lignes exactement :
Diagnostic : ...
Cause probable : ...
Action recommandée : ...
Confiance : faible, moyenne ou élevée
Validation humaine : requise ou non (toujours requise si la confiance est faible ou si le cas est critique)
3. N'invente aucune référence de procédure ou de contrat. Si tu n'as pas de source, dis-le.
Réponds en français, brièvement.`
  },
  optimise: {
    label: "Agent optimisé",
    history: 6,
    reasoningLow: true,
    system: `Agent de diagnostic Novalia Services (cas pédagogique fictif). Règles strictes :
- Utilise UNIQUEMENT les faits écrits dans le message. N'invente ni mise à jour, ni historique, ni référence de procédure ou de contrat.
- S'il manque l'équipement, le symptôme ou le code erreur : pose au plus 3 questions courtes et numérotées, rien d'autre.
- Sinon, réponds exactement en 5 lignes, 20 mots maximum par ligne :
Diagnostic : ...
Cause probable : ... (écris « à confirmer » si les faits ne suffisent pas)
Action recommandée : ...
Confiance : faible, moyenne ou élevée
Validation humaine : requise ou non (toujours requise si la confiance est faible ou si le cas est critique)
Français, sans introduction ni conclusion.`
  }
};
export const DEFAULT_SYSTEM = MODES.initial.system;

export const EXAMPLES = [
  "Client Logistique Borel (fictif), contrat CT-2001 Standard. Commutateur S48, code E-503 : débit divisé par deux sur les ports 1 à 12 depuis ce matin. Câbles vérifiés.",
  "Ça ne marche plus chez nous, pouvez-vous regarder ?",
  "CRITIQUE. Clinique Saint-Aubin (fictif), contrat CT-3001 Premium 24/7. Pare-feu F500, code F-900 : redémarre toutes les 5 minutes, applications inaccessibles."
];

// ---------- Logique pure (testable sans navigateur) ----------

export function trimHistory(history, max = 20) {
  let h = history.slice(-max);
  while (h.length && h[0].role !== "user") h = h.slice(1); // Claude et Gemini exigent un premier message utilisateur
  return h;
}

// Paramètre d'effort de raisonnement : seulement pour les modèles gpt-oss sur Groq.
export function supportsReasoningLow(cfg, model) {
  return cfg.provider === "groq" && /gpt-oss/i.test(model || "");
}

export function buildRequest(cfg, model, system, history, opts = {}) {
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
  const body = { model, temperature: 0.2, messages: [{ role: "system", content: system }, ...history] };
  if (opts.reasoningLow && supportsReasoningLow(cfg, model)) body.reasoning_effort = "low";
  return { url: `${base}/chat/completions`, init: { method: "POST",
    headers: { "content-type": "application/json", "authorization": `Bearer ${cfg.key}` },
    body: JSON.stringify(body) } };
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
  let headers;
  if (p.kind === "anthropic") headers = { "x-api-key": cfg.key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" };
  else if (p.kind === "gemini") headers = { "x-goog-api-key": cfg.key };
  else headers = { authorization: `Bearer ${cfg.key}` };
  const r = await fetchFn(`${base}/models`, { headers });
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

async function callOnce(cfg, model, system, history, fetchFn, opts) {
  const send = async o => {
    const { url, init } = buildRequest(cfg, model, system, history, o);
    let r;
    try { r = await fetchFn(url, init); }
    catch { throw new ApiError("Impossible de joindre le fournisseur (réseau filtré ou appel direct refusé, voir la console F12).", 0); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(errorMessage(r.status, j.error?.message ? `Détail : ${j.error.message}` : ""), r.status);
    return parseResponse(PROVIDERS[cfg.provider].kind, j);
  };
  const low = opts.reasoningLow && supportsReasoningLow(cfg, model);
  let r;
  try { r = await send(opts); }
  catch (e) {
    // Si le fournisseur refuse le paramètre d'effort de raisonnement, on réessaie une fois sans.
    if (e.status === 400 && low) r = await send({ ...opts, reasoningLow: false });
    else throw e;
  }
  // Réponse vide (le modèle a seulement « raisonné ») : un nouvel essai, sans raisonnement réduit.
  if (!(r.text || "").trim()) {
    const r2 = await send({ ...opts, reasoningLow: false });
    r2.tokensIn = (r2.tokensIn || 0) + (r.tokensIn || 0); r2.tokensOut = (r2.tokensOut || 0) + (r.tokensOut || 0); r2.retried = true;
    if (!(r2.text || "").trim()) throw new ApiError("Réponse vide du modèle, même après un nouvel essai. Relancez ou changez de modèle.", 204);
    return r2;
  }
  return r;
}

// Modèle saisi : respecté tel quel. Champ vide : modèle par défaut, puis repli via la liste des modèles.
export async function callModel(cfg, system, history, fetchFn = fetch, opts = {}) {
  const p = PROVIDERS[cfg.provider];
  const userModel = (cfg.model || "").trim();
  const t0 = Date.now();
  if (userModel) return { ...(await callOnce(cfg, userModel, system, history, fetchFn, opts)), model: userModel, latencyMs: Date.now() - t0 };
  const tried = [];
  let candidates = p.model ? [p.model] : [];
  if (cfg.resolvedModel) candidates = [cfg.resolvedModel, ...candidates.filter(m => m !== cfg.resolvedModel)];
  let listed = false;
  for (let i = 0; i < 6; i++) {
    if (!candidates.length && !listed) { listed = true; candidates = (await listModels(cfg, fetchFn)).filter(m => !tried.includes(m)).slice(0, 3); }
    const model = candidates.shift();
    if (!model) break;
    tried.push(model);
    try { return { ...(await callOnce(cfg, model, system, history, fetchFn, opts)), model, latencyMs: Date.now() - t0 }; }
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

// Une réponse est un diagnostic si elle contient la ligne « Diagnostic : » ; sinon c'est une question de relance.
export function isDiagnostic(text) { return /(^|\n)\s*\**diagnostic\**\s*:/i.test(text || ""); }

// Synthèse par mode : base du calcul « coût complet par diagnostic validé » (part LLM uniquement).
export function summarize(records, priceIn, priceOut) {
  const out = {};
  for (const mode of Object.keys(MODES)) {
    const rs = records.filter(r => r.mode === mode);
    const n = rs.length, tin = rs.reduce((a, r) => a + (r.tokensIn || 0), 0), tout = rs.reduce((a, r) => a + (r.tokensOut || 0), 0);
    const diag = rs.filter(r => r.isDiagnostic), valid = diag.filter(r => r.verdict === "valide").length, rejected = diag.filter(r => r.verdict === "rejete").length;
    const cost = estimateCost(tin, tout, priceIn, priceOut);
    out[mode] = { n, diagnostics: diag.length, relances: n - diag.length, valid, rejected, pending: diag.length - valid - rejected,
      validRate: valid + rejected ? valid / (valid + rejected) : null,
      avgTokens: n ? (tin + tout) / n : null, avgMs: n ? rs.reduce((a, r) => a + r.latencyMs, 0) / n : null,
      tokensIn: tin, tokensOut: tout, cost, costPerValid: cost !== null && valid ? cost / valid : null };
  }
  return out;
}

export function toCSV(records) {
  const cols = ["mode", "cas", "model", "tokensIn", "tokensOut", "latencyMs", "isDiagnostic", "verdict"];
  const esc = v => { const s = v === null || v === undefined ? "" : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(";"), ...records.map(r => cols.map(c => esc(r[c])).join(";"))].join("\n");
}

// ---------- Interface (navigateur uniquement) ----------

if (typeof document !== "undefined") {
  const $ = id => document.getElementById(id);
  const state = { cfg: null, mode: "initial", prompts: { initial: MODES.initial.system, optimise: MODES.optimise.system },
    history: [], records: [], db: null, fs: null, busy: false };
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
    if (cfg.provider === "other" && !/^https:\/\//.test(cfg.base) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(cfg.base)) { err.textContent = "Adresse du service : https obligatoire (sauf localhost)."; return; }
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

  // Choix du mode et rôle de l'agent
  const syncMode = () => {
    document.querySelectorAll("input[name=mode]").forEach(r => { r.checked = r.value === state.mode; });
    $("system").value = state.prompts[state.mode];
    $("systemMode").textContent = MODES[state.mode].label;
  };
  document.querySelectorAll("input[name=mode]").forEach(r => r.addEventListener("change", () => {
    state.mode = r.value; state.history = []; $("log").replaceChildren(); syncMode();
    note(`${MODES[state.mode].label} : nouvelle conversation.`);
  }));
  $("system").addEventListener("input", () => { state.prompts[state.mode] = $("system").value; });
  $("resetSystem").addEventListener("click", () => { state.prompts[state.mode] = MODES[state.mode].system; syncMode(); });
  syncMode();

  // Conversation
  const note = t => { const d = document.createElement("div"); d.className = "note"; d.textContent = t; $("log").append(d); };
  const addBubble = (role, text, meta) => {
    const div = document.createElement("div"); div.className = `msg ${role}`;
    const p = document.createElement("p"); p.textContent = text; div.append(p); // textContent : aucun HTML interprété
    if (meta) { const m = document.createElement("small"); m.textContent = meta; div.append(m); }
    $("log").append(div); div.scrollIntoView({ block: "end", behavior: "smooth" });
    return div;
  };
  const addVerdict = (div, rec) => {
    const bar = document.createElement("div"); bar.className = "verdict";
    if (!rec.isDiagnostic) { const s = document.createElement("span"); s.textContent = "Question de relance (non comptée comme diagnostic)"; bar.append(s); div.append(bar); return; }
    const label = document.createElement("span"); label.textContent = "Diagnostic validé par l'expert ?";
    const mk = (v, t) => { const b = document.createElement("button"); b.type = "button"; b.textContent = t; b.dataset.v = v; return b; };
    const ok = mk("valide", "Valider"), ko = mk("rejete", "Rejeter");
    const status = document.createElement("span"); status.className = "vstatus"; status.setAttribute("aria-live", "polite");
    rec.statusEl = status;
    const set = v => {
      rec.verdict = rec.verdict === v ? null : v;
      ok.classList.toggle("on", rec.verdict === "valide"); ko.classList.toggle("on", rec.verdict === "rejete");
      renderTable();
      if (!rec.verdict) { status.textContent = "Décision annulée (comparatif mis à jour)."; return; }
      const word = rec.verdict === "valide" ? "Validé" : "Rejeté";
      if (rec.docId && state.db) { status.textContent = `${word} · enregistrement…`; saveVerdict(rec); }
      else status.textContent = `${word} · compté dans le comparatif${$("save").checked && state.db ? " (échange non enregistré dans Firestore)" : " (Firestore non coché)"}.`;
    };
    ok.addEventListener("click", () => set("valide")); ko.addEventListener("click", () => set("rejete"));
    bar.append(label, ok, ko, status); div.append(bar);
  };

  async function ask(text, history, cas) {
    const mode = state.mode, cfgMode = MODES[mode];
    const r = await callModel(state.cfg, state.prompts[mode] || cfgMode.system, history, fetch, { reasoningLow: cfgMode.reasoningLow });
    if (!state.cfg.model) state.cfg.resolvedModel = r.model;
    const rec = { id: state.records.length + 1, mode, cas: cas ?? "libre", model: r.model, tokensIn: r.tokensIn || 0, tokensOut: r.tokensOut || 0,
      latencyMs: r.latencyMs, isDiagnostic: isDiagnostic(r.text), verdict: null, docId: null };
    state.records.push(rec);
    const div = addBubble("assistant", r.text || "(réponse vide)", `${cfgMode.label} · ${r.model} · ${rec.tokensIn} + ${rec.tokensOut} tokens · ${r.latencyMs} ms${r.retried ? " · 2 essais (réponse vide)" : ""}`);
    addVerdict(div, rec);
    renderTable();
    if ($("save").checked && state.db) saveExchange(text, r, rec);
    return r;
  }

  const send = async text => {
    if (!text.trim() || !state.cfg || state.busy) return;
    state.busy = true; $("send").disabled = true; $("suite").disabled = true;
    addBubble("user", text);
    state.history = trimHistory([...state.history, { role: "user", content: text }], MODES[state.mode].history);
    $("msg").value = "";
    const wait = addBubble("assistant pending", "L'agent réfléchit…");
    try {
      const r = await ask(text, state.history);
      wait.remove();
      state.history = trimHistory([...state.history, { role: "assistant", content: r.text }], MODES[state.mode].history);
    } catch (e) { wait.remove(); addBubble("error", e.message); state.history = state.history.slice(0, -1); }
    finally { state.busy = false; $("send").disabled = false; $("suite").disabled = false; $("msg").focus(); }
  };

  // Jeu de test : chaque cas dans une conversation neuve, mêmes conditions pour les deux modes.
  $("suite").addEventListener("click", async () => {
    if (!state.cfg || state.busy) return;
    state.busy = true; $("send").disabled = true; $("suite").disabled = true;
    state.history = []; $("log").replaceChildren();
    note(`Jeu de test, ${MODES[state.mode].label} : ${EXAMPLES.length} cas, chacun dans une conversation neuve.`);
    for (let i = 0; i < EXAMPLES.length; i++) {
      addBubble("user", `Cas ${i + 1} · ${EXAMPLES[i]}`);
      const wait = addBubble("assistant pending", "L'agent réfléchit…");
      try { await ask(EXAMPLES[i], [{ role: "user", content: EXAMPLES[i] }], i + 1); wait.remove(); }
      catch (e) { wait.remove(); addBubble("error", e.message); if (e.status === 401 || e.status === 0) break; }
    }
    note("Jeu de test terminé : validez ou rejetez chaque diagnostic, puis lancez l'autre mode.");
    state.busy = false; $("send").disabled = false; $("suite").disabled = false;
  });

  $("chatForm").addEventListener("submit", e => { e.preventDefault(); send($("msg").value); });
  $("msg").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send($("msg").value); } });
  $("examples").innerHTML = EXAMPLES.map((x, i) => `<button type="button" data-i="${i}">Exemple ${i + 1}</button>`).join("");
  $("examples").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { $("msg").value = EXAMPLES[b.dataset.i]; $("msg").focus(); } });
  $("clear").addEventListener("click", () => { state.history = []; $("log").replaceChildren(); });

  // Tableau comparatif
  const fmt = {
    int: v => v === null ? "—" : Math.round(v).toLocaleString("fr-FR"),
    pct: v => v === null ? "—" : Math.round(v * 100) + " %",
    ms: v => v === null ? "—" : Math.round(v).toLocaleString("fr-FR") + " ms",
    usd: v => v === null ? (hasPrice() ? "—" : "tarif ?") : (v < 0.01 ? v.toFixed(5) : v.toFixed(3)) + " $"
  };
  const hasPrice = () => !!(parseFloat($("priceIn").value) || parseFloat($("priceOut").value));
  function renderTable() {
    const s = summarize(state.records, parseFloat($("priceIn").value) || 0, parseFloat($("priceOut").value) || 0);
    const rows = [
      ["Réponses", "n", fmt.int], ["Diagnostics", "diagnostics", fmt.int], ["Relances", "relances", fmt.int],
      ["Validés", "valid", fmt.int], ["Rejetés", "rejected", fmt.int], ["À trancher", "pending", fmt.int],
      ["Taux de validation", "validRate", fmt.pct], ["Tokens moyens / réponse", "avgTokens", fmt.int],
      ["Délai moyen", "avgMs", fmt.ms], ["Coût LLM total", "cost", fmt.usd], ["Coût LLM / diagnostic validé", "costPerValid", fmt.usd]
    ];
    $("cmp").querySelector("tbody").innerHTML = rows.map(([l, k, f]) =>
      `<tr${k === "costPerValid" ? ' class="key"' : ""}><th scope="row">${l}</th><td>${f(s.initial[k])}</td><td>${f(s.optimise[k])}</td></tr>`).join("");
    const a = s.initial.avgTokens, b = s.optimise.avgTokens;
    $("gain").textContent = a && b ? `Tokens par réponse : ${b < a ? "−" : "+"}${Math.abs(Math.round((1 - b / a) * 100))} % avec l'agent optimisé.` : "";
    $("priceHint").hidden = !!(parseFloat($("priceIn").value) || parseFloat($("priceOut").value));
  }
  ["priceIn", "priceOut"].forEach(id => $(id).addEventListener("input", renderTable));
  $("copyCsv").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(toCSV(state.records)); $("copied").textContent = "Mesures copiées (CSV, séparateur ;)."; }
    catch { $("copied").textContent = "Copie refusée par le navigateur."; }
  });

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
  async function saveExchange(question, r, rec) {
    const { collection, addDoc, serverTimestamp } = state.fs;
    try {
      const ref = await addDoc(collection(state.db, "conversations"), {
        question: question.slice(0, 2000), answer: (r.text || "").slice(0, 8000), createdAt: serverTimestamp(),
        provider: state.cfg.provider, model: r.model.slice(0, 100), mode: rec.mode, isDiagnostic: rec.isDiagnostic,
        tokensIn: rec.tokensIn, tokensOut: rec.tokensOut, latencyMs: rec.latencyMs, source: "SYNTHETIC" });
      rec.docId = ref.id;
      if (rec.verdict) saveVerdict(rec);
      $("fsErr").textContent = ""; loadRecent();
    } catch (e) { $("fsErr").textContent = `Firestore n'a pas enregistré l'échange (${e.code || e.message}).${e.code === "permission-denied" ? " Republiez le nouveau firestore.rules dans la console (onglet Règles → Publier)." : ""}`; }
  }
  async function saveVerdict(rec) {
    const { collection, addDoc, serverTimestamp } = state.fs;
    const word = rec.verdict === "valide" ? "Validé" : "Rejeté";
    try { await addDoc(collection(state.db, "validations"), { conversationId: rec.docId, verdict: rec.verdict, mode: rec.mode, createdAt: serverTimestamp(), source: "SYNTHETIC" });
      if (rec.statusEl) rec.statusEl.textContent = `${word} · compté et enregistré dans Firestore ✓`; }
    catch (e) { if (rec.statusEl) rec.statusEl.textContent = `${word} · compté, mais non enregistré (${e.code || e.message}).`;
      $("fsErr").textContent = `Validation non enregistrée (${e.code || e.message}). Republiez firestore.rules dans la console.`; }
  }
  async function loadRecent() {
    const { collection, query, orderBy, limit, getDocs } = state.fs;
    try {
      const snap = await getDocs(query(collection(state.db, "conversations"), orderBy("createdAt", "desc"), limit(5)));
      const ul = $("recent"); ul.replaceChildren();
      snap.forEach(d => { const li = document.createElement("li"); const x = d.data();
        li.textContent = `${x.mode ? MODES[x.mode]?.label + " · " : ""}${x.question.slice(0, 70)} → ${x.tokensIn + x.tokensOut} tokens, ${x.latencyMs} ms`; ul.append(li); });
      if (!ul.children.length) { const li = document.createElement("li"); li.textContent = "Aucun échange enregistré."; ul.append(li); }
    } catch (e) { $("fsErr").textContent = `Lecture Firestore impossible (${e.code || e.message}).`; }
  }
  initFirestore();
  renderTable();
}
