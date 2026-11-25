/* Relais IA de l'équipe (Cloudflare Worker) : le site appelle ce relais au lieu d'appeler Groq directement.
   La clé Groq de l'équipe reste ici, dans un secret Cloudflare (GROQ_API_KEY) : elle n'est jamais dans le code,
   ni sur GitHub, ni dans le navigateur des utilisateurs.
   Protections : origine autorisée (le site GitHub Pages), un seul modèle, taille des messages et des réponses
   plafonnée, limite d'appels par adresse IP. Données SYNTHETIC uniquement (démonstration du hackathon). */

const ORIGINS = ["https://obs-groupe2-hackathon.github.io"];
const MODELS = ["openai/gpt-oss-20b"];
const MAX_MESSAGES = 30, MAX_CHARS = 60000, MAX_OUT = 2000;
const PER_MINUTE = 20, PER_DAY = 400;          // par adresse IP (au mieux : compteur en mémoire du Worker)
const GROQ = "https://api.groq.com/openai/v1/chat/completions";

const hits = new Map();
function limited(ip) {
  const now = Date.now(), h = hits.get(ip) || { m: [], d: 0, day: Math.floor(now / 864e5) };
  if (h.day !== Math.floor(now / 864e5)) { h.d = 0; h.day = Math.floor(now / 864e5); }
  h.m = h.m.filter(t => now - t < 60000);
  if (h.m.length >= PER_MINUTE || h.d >= PER_DAY) { hits.set(ip, h); return true; }
  h.m.push(now); h.d++; hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  return false;
}

function cors(origin) {
  return { "access-control-allow-origin": origin, "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type", "access-control-max-age": "86400", "vary": "origin" };
}
const json = (status, obj, origin) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", ...(origin ? cors(origin) : {}) } });
const err = (status, message, origin) => json(status, { error: { message } }, origin);

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get("origin") || "";
    const extra = (env.ORIGINES_SUPPLEMENTAIRES || "").split(",").map(s => s.trim()).filter(Boolean);
    const allowed = ORIGINS.includes(origin) || extra.includes(origin);
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/v1/sante")) return json(200, { ok: true, service: "Relais IA Novalia (hackathon)", cle_configuree: !!env.GROQ_API_KEY, modeles: MODELS }, allowed ? origin : "");
    if (!allowed) return err(403, "Origine non autorisée.", "");
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
    if (req.method !== "POST" || url.pathname !== "/v1/chat/completions") return err(404, "Adresse inconnue.", origin);
    if (!env.GROQ_API_KEY) return err(503, "Relais non configuré : ajoutez le secret GROQ_API_KEY dans Cloudflare.", origin);
    if (limited(req.headers.get("cf-connecting-ip") || "inconnue")) return err(429, "Trop d'appels : réessayez dans une minute.", origin);

    let b; try { b = await req.json(); } catch { return err(400, "Requête illisible.", origin); }
    if (!MODELS.includes(b.model)) return err(400, "Modèle non autorisé par le relais : " + MODELS.join(", "), origin);
    if (!Array.isArray(b.messages) || !b.messages.length || b.messages.length > MAX_MESSAGES) return err(400, "Messages absents ou trop nombreux.", origin);
    const msgs = b.messages.map(m => ({ role: ["system", "user", "assistant"].includes(m.role) ? m.role : "user", content: String(m.content ?? "") }));
    if (msgs.reduce((x, m) => x + m.content.length, 0) > MAX_CHARS) return err(413, "Messages trop longs.", origin);
    const body = { model: b.model, messages: msgs, temperature: Math.min(1, Math.max(0, Number(b.temperature ?? 0.2))), max_completion_tokens: Math.min(MAX_OUT, Number(b.max_tokens || b.max_completion_tokens || MAX_OUT)) };
    if (["low", "medium", "high"].includes(b.reasoning_effort)) body.reasoning_effort = b.reasoning_effort;

    const r = await fetch(GROQ, { method: "POST", headers: { "content-type": "application/json", "authorization": "Bearer " + env.GROQ_API_KEY }, body: JSON.stringify(body) });
    const text = await r.text();
    return new Response(text, { status: r.status, headers: { "content-type": "application/json", ...cors(origin) } });
  }
};
