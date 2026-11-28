/* Convertit data/orange/orange.json (format du banc d'essai) vers le format attendu par moteur.js. */
function procedures(P) {
  const out = {};
  for (const [pid, p] of Object.entries(P)) {
    const txt = p.texte, o = { id: pid, titre: p.titre, texte: txt, codes: {} };
    for (const sec of txt.split(/\n## §/).slice(1)) {
      const m = sec.split("\n")[0].match(/^([A-Z]\d{2}) — (.*)/); if (!m) continue;
      const regles = [];
      for (const line of sec.split("\n")) {
        const r = line.match(/^\| ([A-Z]\d{2}-C\d) \| (.*?) \| (.*?) \| (.*?) \| (.*?) \| ([\d.]+) h \| (.*?) \|$/);
        if (!r) continue;
        const rem = r[7];
        regles.push({ id: r[1], condition: r[2], cause: r[3], action: r[4], pieces: ["—", ""].includes(r[5].trim()) ? [] : r[5].split(",").map(s => s.trim()),
          duree_h: +r[6], remarque: rem === "—" ? "" : rem.replace(/\*\*/g, ""), type: /ESCALADE EXPERT/.test(rem) ? "ESCALADE" : /HORS CONTRAT/.test(rem) ? "HORS_CONTRAT" : "" });
      }
      const q = sec.match(/\*\*À défaut\*\*.*?« (.*?) »/);
      o.codes[m[1]] = { libelle: m[2], regles, question: q ? q[1] : "" };
    }
    out[pid] = o;
  }
  return out;
}
module.exports = function adapter(O) {
  return {
    clients: O.clients, sites: O.sites, equipements: O.equipements, utilisateurs: O.internes, contrats: O.contrats, codes: O.codes, cg: O.cg,
    contacts: O.contacts.map(c => ({ ...c, habilite: String(c.habilite_demande_intervention) === "True" })),
    annexes: Object.entries(O.annexes).flatMap(([cid, l]) => l.map(([eq, d]) => ({ contrat_id: cid, equipement_id: eq, date_ajout: d }))),
    pieces: Object.fromEntries(O.pieces.map(p => [p.reference, { libelle: p.libelle, prix: +p.prix_unitaire_ht_eur }])),
    // [eq, date, operation, libellé préventif, code, id, cause]
    interventions: O.interventions.map(i => [i[1], i[2], i[3] === "CORRECTIF" ? "DEPANNAGE" : i[3], i[3] === "CORRECTIF" ? "" : i[4], i[5], i[0], i[6]]),
    alarmes: O.alarmes.map(a => [a[1], a[2], a[3], a[5][0]]),
    procedures: procedures(O.procedures),
    tickets: O.tickets.slice().sort((a, b) => a.date_creation.localeCompare(b.date_creation)),
    humain: O.synthese
  };
};
