// llm.js — appel aux LLM (clé fournie par l'utilisateur), partagé par le portail et le labo.
// Aucune clé n'est écrite dans ce fichier. « equipe » passe par le relais Cloudflare de l'équipe (worker/), sans clé côté navigateur.
import { RELAY_URL } from "./relay-config.js?v=2026112804";
export const PROVIDERS = {
  equipe:    { label: "IA de l'équipe (sans clé)", kind: "openai", base: (RELAY_URL || "").replace(/\/+$/, "") + "/v1", model: "openai/gpt-oss-20b", keyUrl: "", relay: true },
  groq:      { label: "Groq", kind: "openai", base: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-20b", keyUrl: "https://console.groq.com/keys" },
  openai:    { label: "ChatGPT (OpenAI)", kind: "openai", base: "https://api.openai.com/v1", model: "gpt-4o-mini", keyUrl: "https://platform.openai.com/api-keys" },
  anthropic: { label: "Claude (Anthropic)", kind: "anthropic", base: "https://api.anthropic.com/v1", model: "claude-haiku-5-5", keyUrl: "https://console.anthropic.com/settings/keys" },
  gemini:    { label: "Gemini (Google)", kind: "gemini", base: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-2.0-flash", keyUrl: "https://aistudio.google.com/apikey" },
  other:     { label: "Autre (compatible OpenAI)", kind: "openai", base: "", model: "", keyUrl: "" }
};

// ---------- Logique pure (testable sans navigateur) ----------

export function trimHistory(history, max = 20) {
  let h = history.slice(-max);
  while (h.length && h[0].role !== "user") h = h.slice(1); // Claude et Gemini exigent un premier message utilisateur
  return h;
}

// Paramètre d'effort de raisonnement : seulement pour les modèles gpt-oss sur Groq.
export function supportsReasoningLow(cfg, model) {
  return (cfg.provider === "groq" || cfg.provider === "equipe") && /gpt-oss/i.test(model || "");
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
    headers: p.relay ? { "content-type": "application/json" } : { "content-type": "application/json", "authorization": `Bearer ${cfg.key}` },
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

