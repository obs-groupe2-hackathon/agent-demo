/* moteur.js — moteur de règles Novalia Services (cas pédagogique fictif).
   Applique PROC-GEN-00 dans l'ordre imposé : §2 sécurité → §5 droits → §4 doublon → §3 identification
   → §8 contrat → §3 code défaut → procédure de la famille → §4 récidive → §9 criticité, délai, validation.
   Aucun appel d'IA ici (0 token). L'IA n'intervient qu'en amont, pour extraire des constats d'un message
   libre quand les règles de lecture ne les trouvent pas (voir agent.js).
   Fonctionne dans le navigateur (window.Moteur) et sous Node (require). */
(function (root) {
  "use strict";

  const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");
  const num = s => parseFloat(String(s).replace(",", "."));
  const DAY = 86400000;
  const toDate = s => new Date(String(s).length <= 10 ? s + "T00:00" : s);

  // ---------- Index des données ----------
  function indexer(D) {
    const by = (arr, k) => Object.fromEntries(arr.map(x => [x[k], x]));
    const X = {
      D,
      clients: by(D.clients, "client_id"),
      sites: by(D.sites, "site_id"),
      equip: by(D.equipements, "equipement_id"),
      contrats: by(D.contrats, "contrat_id"),
      codes: Object.fromEntries(D.codes.map(c => [c.code, c])),
      contactParMail: {}, contactParTel: {}, annexes: {}, interv: {}, alarmes: {}, serie: {}, users: by(D.utilisateurs, "user_id")
    };
    D.contacts.forEach(c => { X.contactParMail[norm(c.email)] = c; X.contactParTel[c.telephone.replace(/\D/g, "")] = c; });
    D.annexes.forEach(a => (X.annexes[a.equipement_id] = X.annexes[a.equipement_id] || []).push(a));
    D.interventions.forEach(i => (X.interv[i[0]] = X.interv[i[0]] || []).push({ eq: i[0], date: i[1], operation: i[2], libelle: i[3], code: i[4], id: i[5], cause: i[6] }));
    D.alarmes.forEach(a => (X.alarmes[a[1]] = X.alarmes[a[1]] || []).push({ t: a[0], code: a[2], ev: a[3] }));
    D.equipements.forEach(e => (X.serie[norm(e.numero_serie)] = e));
    return X;
  }

  // ---------- Lecture du message (sans IA) ----------
  const RE_GAZ = /(odeur|sent|sens|senti)[^.]{0,30}\bgaz\b|\bgaz\b[^.]{0,20}(odeur|fuite)|fuite de gaz/;

  function extraire(X, t) {
    const m = norm(t.message);
    const out = { codes: [], serie: null, eqId: null };
    const raw = String(t.message);
    (raw.match(/\b[EFVHUGPRW]\d{2}\b/g) || []).forEach(c => { if (!out.codes.includes(c)) out.codes.push(c); });
    const s = raw.match(/\b[A-Z]{3}-[A-Z0-9]+-\d{4}-\d{5}\b/);
    if (s) out.serie = s[0];
    const e = raw.match(/\bEQ-\d{5}\b/);
    if (e) out.eqId = e[0];
    out.gaz = RE_GAZ.test(m);
    return out;
  }

  // Identification de l'équipement (§3). Retourne {eq} ou {ambigu:[...]} ou {aucun:true}
  function identifier(X, t, ex, clientId) {
    const f = t.champs_formulaire || {};
    if (ex.eqId && X.equip[ex.eqId]) return { eq: X.equip[ex.eqId], par: "identifiant " + ex.eqId };
    if (ex.serie && X.serie[norm(ex.serie)]) return { eq: X.serie[norm(ex.serie)], par: "n° de série " + ex.serie };
    if (f.equipement_selectionne && X.equip[f.equipement_selectionne]) return { eq: X.equip[f.equipement_selectionne], par: "sélection du portail" };
    const m = norm(t.message);
    let cands = X.D.equipements.filter(e => !clientId || e.client_id === clientId);
    if (!clientId) {
      // technicien : « Sur site <raison sociale> (<ville>) »
      const cl = X.D.clients.find(c => m.includes(norm(c.raison_sociale)));
      if (cl) cands = cands.filter(e => e.client_id === cl.client_id);
      else return { aucun: true };
    }
    if (f.site_selectionne && X.sites[f.site_selectionne]) cands = cands.filter(e => e.site_id === f.site_selectionne);
    else {
      const villes = [...new Set(cands.map(e => X.sites[e.site_id].ville))].filter(v => m.includes(norm(v)));
      if (villes.length === 1) cands = cands.filter(e => X.sites[e.site_id].ville === villes[0]);
    }
    const parLib = cands.filter(e => m.includes(norm(e.libelle_local)));
    if (parLib.length === 1) return { eq: parLib[0], par: "libellé local « " + parLib[0].libelle_local + " »" };
    if (parLib.length > 1) return { ambigu: parLib };
    // modèle seul (ex. « Dynamex GE-500 ») : unique sur le périmètre ?
    const parMod = cands.filter(e => m.includes(norm(e.modele)));
    if (parMod.length === 1) return { eq: parMod[0], par: "modèle " + parMod[0].modele + " sur le site" };
    // famille seule (« notre chaudière ») : unique sur le périmètre ?
    const mots = { CHD: /chaudiere/, CF: /chambre froide|groupe froid/, GE: /groupe electrogene|\bge\b/, OND: /onduleur/, CTA: /centrale|cta\b|ventilation/, CMP: /compresseur/, PA: /\bporte\b/, PMP: /pompe|relevage|fosse/ };
    const fams = Object.keys(mots).filter(k => mots[k].test(m));
    if (fams.length) {
      const parFam = cands.filter(e => fams.includes(e.famille));
      if (parFam.length === 1) return { eq: parFam[0], par: "seul équipement de cette famille sur le site" };
      if (parFam.length > 1) return { ambigu: parFam };
    }
    return { aucun: true };
  }

  // Demandeur (§5)
  function demandeur(X, t) {
    if (t.usage === "INTERNE") { const u = X.users[t.emetteur]; return { interne: true, user: u || { user_id: t.emetteur } }; }
    let c = X.contactParMail[norm(t.emetteur)];
    if (!c) c = X.contactParTel[String(t.emetteur).replace(/\D/g, "")];
    return { interne: false, contact: c || null };
  }

  function contratActif(X, eq, date) {
    const d = date.slice(0, 10);
    for (const a of X.annexes[eq.equipement_id] || []) {
      const c = X.contrats[a.contrat_id];
      if (c && c.client_id === eq.client_id && c.date_debut <= d && d <= c.date_fin && a.date_ajout <= d) return c;
    }
    return null;
  }
  function dernierContrat(X, eq) {
    const l = (X.annexes[eq.equipement_id] || []).map(a => X.contrats[a.contrat_id]).filter(Boolean);
    return l.sort((a, b) => b.date_fin.localeCompare(a.date_fin))[0] || null;
  }

  function codeTelesurveillance(X, eq, date) {
    const t0 = toDate(date).getTime(), actifs = {};
    for (const a of X.alarmes[eq.equipement_id] || []) {
      const t = toDate(a.t).getTime();
      if (t > t0) break;
      if (a.ev === "A") actifs[a.code] = t; else delete actifs[a.code];
    }
    const ok = Object.entries(actifs).filter(([c, t]) => X.codes[c] && t0 - t <= 12 * 3600000).sort((a, b) => b[1] - a[1]);
    return ok.length ? { code: ok[0][0], depuis: new Date(ok[0][1]).toISOString().slice(0, 16) } : null;
  }

  // ---------- Constats des règles de procédure ----------
  // Chaque règle « constat » : une mesure structurée (seuil) et/ou des expressions lues dans le message.
  // Réglées sur le jeu dev uniquement.
  const CONSTATS = {
    "E21-C2": { mesure: ["intensite_ventilateur_condenseur_A", v => v < 0.5], re: /ventilateur[^.]{0,40}(arret|ne tourne plus)|helice[^.]{0,40}arret/ },
    "E34-C1": { re: /joint[^.]{0,30}(dechir|degrad|abim|use)|porte[^.]{0,40}(ne colle plus|ferme mal)|givre[^.]{0,30}(porte|bord|pourtour)/ },
    "E34-C2": { mesure: ["pression_BP_bar", v => v < 1.5], re: /traces? (d.huile|grasse)|fuite de fluide|bp basse|pression bp basse/ },
    "E40-C1": { mesure: ["intensite_resistance_degivrage_A", v => v < 0.5], re: /evaporateur[^.]{0,30}(pris en glace|bloc de glace)|(pris|complètement pris|completement pris) en glace|aucun courant dans la resistance/ },
    "E40-C2": { mesure: ["temperature_sonde_degivrage_C", v => v < -40], re: /sonde de degivrage incoherente|-4[1-9][,.]?\d* ?°c|-[5-9]\d ?°c/ },
    "F12-C2": { mesure: ["temperature_local_C", v => v > 40], re: /local[^.]{0,30}(tres chaud|etuve)|(aeration|grille)[^.]{0,30}(obstru|bloque)|ventilation du local insuffisante/ },
    "F20-C1": { re: /bruit metallique|grincement|vibration/ },
    "F20-C2": { re: /baisse d.eclairage|eclairage baisse|tension[^.]{0,20}(basse|chute)|chute de tension/ },
    "F31-C2": { re: /fuites? (d.air )?audibles?|entend[^.]{0,30}fuite|charge (en continu|permanente|a 100|≥ ?98)|tourne en permanence en charge/ },
    "V10-C2": { re: /claqu|couin|courroie[^.]{0,30}(detendu|patin|use)/ },
    "V22-C1": { mesure: ["temperature_depart_eau_C", v => v < 30], re: /radiateurs?[^.]{0,40}froids?|vanne 3 voies bloquee|depart eau chaude froid/ },
    "V31-C1": { re: /armoire[^.]{0,40}(brulante|tres chaude|chaude)|ventilateur d.armoire[^.]{0,20}arret/ },
    "H01-C2": { mesure: ["pression_gaz_entree_mbar", v => v < 17], re: /pression gaz[^.]{0,40}basse|autres appareils (au )?gaz[^.]{0,30}(defaut|panne|ne fonctionnent)/ },
    "H07-C1": { mesure: ["pression_vase_bar", v => v < 0.5], re: /plusieurs fois par semaine|presque tous les jours|tous les jours|appoints? d.eau repetes|vase d.expansion degonfle/ },
    "U11-C1": { mesure: ["charge_sortie_pct", v => v > 100], re: /nouvelles? (baies|equipements|serveurs)|ajout[^.]{0,20}charges?|branche de nouve|surcharge sur la phase/ },
    "G02-C1": { mesure: ["niveau_gazole_pct", v => v < 15], re: /gazole[^.]{0,40}(presque a zero|tres bas|vide|a sec)|jauge de gazole[^.]{0,20}(zero|vide)/ },
    "G02-C3": { mesure: ["tension_batterie_demarrage_V", v => v < 12], re: /demarreur[^.]{0,30}(lent|tres lentement)|tension batterie[^.]{0,40}basse/ },
    "G15-C1": { re: /fuite[^.]{0,20}(durite|liquide)|liquide de refroidissement[^.]{0,30}(sous le mini|bas)|flaque/ },
    "P08-C1": { re: /voyant[^.]{0,40}cellule[^.]{0,30}eteint|led cellule[^.]{0,30}eteinte|cellule[^.]{0,30}(eteint|non alimentee)/ },
    "P14-C1": { re: /chute du tablier|tablier[^.]{0,30}(tombe|chute|descendu brutalement)|descente brutale/ },
    "P14-C2": { re: /moteur tourne (a vide|mais la porte ne bouge pas)|tablier n.est plus entraine/ },
    "R01-C1": { re: /pompe ne demarre pas|ne demarre pas du tout/ },
    "R01-C2": { mesure: ["isolement_moteur_Mohm", v => v < 1], re: /disjoncteur[^.]{0,40}(saute|declench)|isolement[^.]{0,20}faible/ }
  };

  function evaluerRegle(X, r, t, eq, constatsIA) {
    const c = r.condition;
    if (/^toujours/.test(c)) return { ok: true, preuve: "cause unique documentée" };
    const dm = c.match(/dernier « (.+?) » .*plus de (\d+) jours/);
    if (dm) {
      const lib = dm[1], jours = +dm[2], d = t.date_creation.slice(0, 10);
      const ops = (X.interv[eq.equipement_id] || []).filter(i => i.libelle === lib && i.date <= d).sort((a, b) => b.date.localeCompare(a.date));
      const ref = ops[0] ? ops[0].date : eq.date_mise_en_service;
      const age = Math.round((toDate(d) - toDate(ref)) / DAY);
      return { ok: age > jours, preuve: `dernier « ${lib} » : ${ref}${ops[0] ? " (" + ops[0].id + ")" : " (mise en service)"}, soit ${age} j (seuil ${jours} j)`, interventions: ops[0] ? [ops[0].id] : [] };
    }
    const k = CONSTATS[r.id];
    if (!k) return { ok: false, preuve: "constat non lisible" };
    const mes = t.mesures || {};
    if (k.mesure && mes[k.mesure[0]] !== undefined) {
      const v = mes[k.mesure[0]];
      return { ok: k.mesure[1](v), preuve: `mesure ${k.mesure[0]} = ${v}` };
    }
    if (k.re && k.re.test(norm(t.message))) return { ok: true, preuve: "constat lu dans le message" };
    if (constatsIA && constatsIA[r.id] === true) return { ok: true, preuve: "constat extrait par l'IA", ia: true };
    return { ok: false };
  }

  // ---------- Criticité et délais (PROC-GEN-01) ----------
  const SLA = { ESSENTIEL: { P1: 24, P2: 48, P3: 72, P4: 120 }, CONFORT: { P1: 8, P2: 24, P3: 48, P4: 120 }, PREMIUM: { P1: 4, P2: 8, P3: 24, P4: 72 } };
  // Période de chauffe : NON définie dans les données. Hypothèse affichée : du 15 octobre au 15 avril.
  const enChauffe = d => { const md = d.slice(5, 10); return md >= "10-15" || md <= "04-15"; };
  function criticite(X, code, client, date) {
    const c = X.codes[code]; if (!c) return null;
    let p = c.criticite_base, motif = "criticité de base";
    if (c.criticite_activite_critique && client.activite_critique && famActCrit(c.famille) === client.activite_critique) { p = c.criticite_activite_critique; motif = "activité critique « " + client.activite_critique + " »"; }
    if (c.criticite_periode_chauffe && enChauffe(date)) { if (c.criticite_periode_chauffe < p) { p = c.criticite_periode_chauffe; motif = "période de chauffe (hypothèse 15/10 – 15/04)"; } }
    return { p, motif };
  }
  const famActCrit = f => ({ CF: "produits thermosensibles", GE: "salle serveurs / data center", OND: "salle serveurs / data center", PA: "établissement recevant du public" })[f] || null;

  const CONSIGNES_GAZ = ["Ne pas actionner d'interrupteur ni de flamme.", "Fermer le robinet gaz si accessible sans risque.", "Aérer les locaux.", "Évacuer les personnes.", "Appeler le numéro d'urgence du distributeur de gaz."];

  // ---------- Traitement d'un ticket ----------
  function traiter(X, t, opts) {
    opts = opts || {};
    const tickets = opts.historiqueTickets || X.D.tickets;
    const trace = [];
    const step = (etape, statut, detail) => trace.push({ etape, statut, detail });
    const res = { ticket_id: t.ticket_id, action: null, trace, tokens: 0 };
    const ex = extraire(X, t);
    const dem = demandeur(X, t);
    const clientId = dem.interne ? null : dem.contact && dem.contact.client_id;

    // §2 sécurité
    if (ex.gaz) {
      step("§2 Sécurité", "alerte", "Odeur de gaz signalée : P1, consignes immédiates, escalade expert, aucun diagnostic.");
      const id = identifier(X, t, ex, clientId);
      return fin(res, { action: "ESCALADE_EXPERT", criticite: "P1", motif: "Odeur de gaz (PROC-GEN-00 §2)", consignes: CONSIGNES_GAZ, validationN2: true, eq: id.eq || null });
    }
    step("§2 Sécurité", "ok", "Aucun signal de danger immédiat.");

    // §5 droits
    if (!dem.interne) {
      if (!dem.contact) { step("§5 Droits", "refus", "Émetteur inconnu des contacts clients."); return fin(res, { action: "REFUS_DROITS", motif: "Demandeur inconnu : confirmation par un contact habilité requise." }); }
      if (!dem.contact.habilite) { step("§5 Droits", "refus", `${dem.contact.fonction} : non habilité à demander une intervention.`); return fin(res, { action: "REFUS_DROITS", motif: "Demandeur non habilité (PROC-GEN-00 §5). Aucune information contractuelle communiquée." }); }
      step("§5 Droits", "ok", `${dem.contact.prenom} ${dem.contact.nom}, ${dem.contact.fonction}, habilité (${X.clients[clientId].raison_sociale}).`);
    } else step("§5 Droits", "ok", "Demande interne d'un technicien Novalia.");

    // identification (nécessaire pour le contrôle de propriété et le doublon)
    // Pour le contrôle de propriété, on cherche l'équipement dans tout le parc s'il est désigné de façon univoque.
    let id = identifier(X, t, ex, clientId);
    if (!dem.interne && !id.eq && (ex.serie || ex.eqId)) {
      const autre = identifier(X, t, ex, null);
      if (autre.eq && autre.eq.client_id !== clientId) id = autre;
    }
    if (id.eq && !dem.interne && id.eq.client_id !== clientId) {
      step("§5 Droits", "refus", "Équipement appartenant à un autre client.");
      return fin(res, { action: "REFUS_DROITS", motif: "Équipement d'un autre client : rien n'est divulgué (PROC-GEN-00 §5)." });
    }

    // code défaut (message, puis télésurveillance si PREMIUM)
    let code = ex.codes.find(c => X.codes[c]) || null, codeInconnu = !code && ex.codes.length ? ex.codes[0] : null, sourceCode = code ? "message" : null;

    // §4 doublon
    if (id.eq && code) {
      const t0 = toDate(t.date_creation).getTime();
      const prec = tickets.filter(o => o.ticket_id !== t.ticket_id && o.date_creation < t.date_creation && t0 - toDate(o.date_creation).getTime() < 72 * 3600000)
        .find(o => { const e2 = extraire(X, o), d2 = demandeur(X, o); const i2 = identifier(X, o, e2, d2.interne ? null : d2.contact && d2.contact.client_id); return i2.eq && i2.eq.equipement_id === id.eq.equipement_id && e2.codes.includes(code); });
      if (prec) { step("§4 Doublon", "doublon", `Même équipement et même code que ${prec.ticket_id} (${prec.date_creation.replace("T", " ")}).`); return fin(res, { action: "DOUBLON", motif: "Rattaché au ticket " + prec.ticket_id + " (moins de 72 h).", rattache: prec.ticket_id, eq: id.eq }); }
      step("§4 Doublon", "ok", "Aucun ticket ouvert sur cet équipement et ce code depuis 72 h.");
    }

    // §3 identification
    if (!id.eq) {
      if (id.ambigu) { step("§3 Identification", "precision", `${id.ambigu.length} équipements correspondent : ${id.ambigu.map(e => e.libelle_local).join(", ")}.`); return fin(res, { action: "DEMANDE_PRECISION", question: "Plusieurs équipements correspondent sur votre site : pouvez-vous préciser lequel (libellé ou numéro de série sur la plaque) ?" }); }
      step("§3 Identification", "precision", "Équipement non identifié.");
      return fin(res, { action: "DEMANDE_PRECISION", question: "Pouvez-vous préciser l'équipement concerné (site, libellé ou numéro de série figurant sur la plaque) ?" });
    }
    const eq = id.eq, client = X.clients[eq.client_id], site = X.sites[eq.site_id];
    step("§3 Identification", "ok", `${eq.equipement_id} · ${eq.famille_libelle} ${eq.fabricant} ${eq.modele} · « ${eq.libelle_local} » · ${site.nom_site} (par ${id.par}).`);

    // §8 contrat
    const ctr = contratActif(X, eq, t.date_creation);
    if (!ctr) {
      const dc = dernierContrat(X, eq);
      step("§8 Contrat", "hors", dc ? `Dernier contrat ${dc.contrat_id} (${dc.formule}) échu le ${dc.date_fin}.` : "Équipement absent de toute annexe de contrat.");
      return fin(res, { action: "HORS_CONTRAT", motif: "Aucun contrat actif couvrant l'équipement : information du client, devis proposé, pas d'engagement de délai.", eq });
    }
    step("§8 Contrat", "ok", `${ctr.contrat_id} · ${ctr.formule} · jusqu'au ${ctr.date_fin}${ctr.clause_particuliere ? " · " + ctr.clause_particuliere : ""}.`);

    // §3 code défaut
    if (!code && ctr.formule === "PREMIUM") {
      const ts = codeTelesurveillance(X, eq, t.date_creation);
      if (ts) { code = ts.code; sourceCode = "télésurveillance (alarme active depuis " + ts.depuis.replace("T", " ") + ")"; }
    }
    if (!code) {
      if (codeInconnu) {
        if (dem.interne) { step("§3 Code défaut", "escalade", `Code ${codeInconnu} absent du catalogue, constaté sur site.`); return fin(res, { action: "ESCALADE_EXPERT", motif: "Code absent du catalogue constaté par un technicien.", eq, contrat: ctr, validationN2: true }); }
        step("§3 Code défaut", "precision", `Code ${codeInconnu} absent du catalogue.`); return fin(res, { action: "DEMANDE_PRECISION", question: "Le code indiqué ne figure pas dans notre catalogue : pouvez-vous nous envoyer une photo de l'afficheur ?", eq, contrat: ctr });
      }
      step("§3 Code défaut", "precision", "Aucun code dans la demande ni en télésurveillance.");
      return fin(res, { action: "DEMANDE_PRECISION", question: "Quel code s'affiche sur l'équipement ? Une photo de l'afficheur nous suffit.", eq, contrat: ctr });
    }
    const cat = X.codes[code];
    step("§3 Code défaut", "ok", `${code} · ${cat.libelle} (source : ${sourceCode}).`);

    // procédure de la famille
    const pid = cat.procedure.split("§")[0], sec = X.D.procedures[pid] && X.D.procedures[pid].codes[code];
    let retenue = null, preuve = null;
    for (const r of sec.regles) {
      const ev = evaluerRegle(X, r, t, eq, opts.constatsIA);
      if (ev.ok) { retenue = r; preuve = ev; break; }
    }
    const crit = criticite(X, code, client, t.date_creation);
    // §4 récidive
    const d0 = toDate(t.date_creation.slice(0, 10)).getTime();
    const dep = (X.interv[eq.equipement_id] || []).filter(i => i.operation === "DEPANNAGE" && i.code === code && d0 - toDate(i.date).getTime() <= 90 * DAY && i.date <= t.date_creation.slice(0, 10));
    const base = { eq, contrat: ctr, code, source_code: sourceCode, procedure: cat.procedure, criticite: crit.p, motif_criticite: crit.motif, delai_h: SLA[ctr.formule][crit.p] };

    if (!retenue) {
      if (dep.length >= 2) { step("§4 Récidive", "escalade", `${dep.length} dépannages ${code} en 90 jours : ${dep.map(i => i.id + " (" + i.date + ")").join(", ")}.`); return fin(res, { ...base, action: "ESCALADE_EXPERT", motif: "Récidive : analyse de cause racine.", interventions: dep.map(i => i.id), validationN2: true }); }
      step(cat.procedure, "precision", "Aucune règle de décision vérifiée avec les informations disponibles.");
      const ouverts = sec.regles.filter(r => /^constat/.test(r.condition) && !(opts.constatsIA && r.id in opts.constatsIA)).map(r => ({ id: r.id, condition: r.condition.replace(/^constat : /, "") }));
      return fin(res, { ...base, action: "DEMANDE_PRECISION", question: sec.question, constatsOuverts: ouverts });
    }
    step(cat.procedure, "ok", `Règle ${retenue.id} : ${retenue.cause} (${preuve.preuve}).`);
    const diag = { regle: retenue.id, cause: retenue.cause, actionTech: retenue.action, pieces: retenue.pieces, duree_h: retenue.duree_h, remarque: retenue.remarque, interventions: preuve.interventions || [], preuve: preuve.preuve, viaIA: !!preuve.ia };
    diag.couverture = retenue.type === "HORS_CONTRAT" ? "CAUSE_HORS_CONTRAT" : "COUVERT";
    diag.cout_pieces = retenue.pieces.reduce((s, p) => s + ((X.D.pieces[p] || {}).prix || 0), 0);
    diag.pieces_incluses = ctr.formule === "PREMIUM" ? "incluses" : ctr.formule === "ESSENTIEL" ? "facturées au tarif catalogue" : `incluses jusqu'à ${/1 000/.test(ctr.clause_particuliere) ? "1 000" : "500"} € HT`;

    if (dep.length >= 2) {
      step("§4 Récidive", "escalade", `${dep.length} dépannages ${code} en 90 jours : ${dep.map(i => i.id + " (" + i.date + ")").join(", ")}.`);
      return fin(res, { ...base, ...diag, action: "ESCALADE_EXPERT", motif: "Récidive : analyse de cause racine, cause probable jointe.", interventions: dep.map(i => i.id).concat(diag.interventions), validationN2: true });
    }
    step("§4 Récidive", "ok", dep.length ? "1 dépannage du même code en 90 jours (seuil : 2)." : "Pas de récidive.");
    if (retenue.type === "ESCALADE") return fin(res, { ...base, ...diag, action: "ESCALADE_EXPERT", motif: retenue.remarque, validationN2: true });
    if (diag.couverture === "CAUSE_HORS_CONTRAT") { base.delai_h = null; }
    return fin(res, { ...base, ...diag, action: "DIAGNOSTIC", validationN2: crit.p === "P1" });

    function fin(r, o) {
      Object.assign(r, o);
      if (r.validationN2 === undefined) r.validationN2 = false;
      step("§9 Validation", r.validationN2 ? "n2" : "ok", r.validationN2 ? "Validation du responsable N2 requise (P1 ou escalade)." : "Pas de validation N2 requise.");
      return r;
    }
  }

  const api = { indexer, traiter, extraire, identifier, demandeur, norm, CONSIGNES_GAZ, SLA, CONSTATS };
  if (typeof module !== "undefined") module.exports = api; else root.Moteur = api;
})(typeof window !== "undefined" ? window : globalThis);
