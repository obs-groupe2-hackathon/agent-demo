/* Interrupteur « Mode démo / Cas réel » partagé (même réglage que le portail client : localStorage « novalia.mode »).
   Mode démo : aides et données fictives visibles (classe .demo-only). Cas réel : body.reel les masque. */
import { isDemo, setDemo, MODE_KEY } from "./perf.js?v=2026112503";

const CSS = `.ms-sw{display:inline-flex;align-items:center;gap:8px;color:#fff;font-size:.88rem;font-weight:600;cursor:pointer;user-select:none;position:relative}
.ms-sw input{position:absolute;opacity:0;width:1px;height:1px}
.ms-sw .tr{width:44px;height:24px;border-radius:12px;background:#666;position:relative;transition:background .2s;flex:none}
.ms-sw .tr::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .2s}
.ms-sw input:checked + .tr{background:#FF7900}.ms-sw input:checked + .tr::after{transform:translateX(20px)}
.ms-sw input:focus-visible + .tr{outline:3px solid #1F6FEB;outline-offset:2px}
body.reel .demo-only{display:none!important}`;

export function mountSwitch(host, onChange, title) {
  if (!document.getElementById("ms-css")) { const s = document.createElement("style"); s.id = "ms-css"; s.textContent = CSS; document.head.appendChild(s); }
  const sw = document.createElement("label"); sw.className = "ms-sw"; sw.title = title || "Mode démo : aides et données fictives. Cas réel : aucune aide, seuls les vrais tickets.";
  sw.innerHTML = `<input type="checkbox" role="switch" aria-label="Mode démo"><span class="tr" aria-hidden="true"></span><span class="ms-l"></span>`;
  host.appendChild(sw);
  const apply = () => {
    const d = isDemo(); document.body.classList.toggle("reel", !d);
    sw.querySelector("input").checked = d; sw.querySelector(".ms-l").textContent = d ? "Mode démo" : "Cas réel";
    onChange && onChange(d);
  };
  sw.querySelector("input").onchange = e => { setDemo(e.target.checked); apply(); };
  window.addEventListener("storage", e => { if (e.key === MODE_KEY) apply(); });
  apply();
  return { apply };
}
