/* Contre-épreuve indépendante : node tools/contre-epreuve/banc.js [dev|validation] [v]
   Moteur réglé sur le jeu dev uniquement ; le jeu validation n'a servi qu'à mesurer (une fois, le 28/11). */
const path = require("path");
const O = require(path.join(__dirname, "../../data/orange/orange.json"));
const D = require("./adaptateur.js")(O), M = require("./moteur.js");
const X = M.indexer(D), jeu = process.argv[2] || "validation", verbose = process.argv[3];
let ok = 0, okH = 0, n = 0; const ecarts = [];
for (const t of D.tickets) {
  if (t.jeu !== jeu) continue;
  const h = D.humain[t.ticket_id], r = M.traiter(X, t); n++;
  if (r.action === h.action_attendue) ok++; else ecarts.push(`${t.ticket_id} ${h.scenario} : attendu ${h.action_attendue}, moteur ${r.action}`);
  if (h.action_humaine === h.action_attendue) okH++;
}
console.log(`Jeu ${jeu} : moteur ${ok}/${n}, humains ${okH}/${n}, 0 token.`);
if (verbose) ecarts.forEach(e => console.log("  " + e));
