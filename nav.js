/* Barre de navigation de l'équipe, commune à toutes les pages. Pour ajouter une page : compléter PAGES. */
(function () {
  if (window.self !== window.top) return; // pas de barre dans les écrans du simulateur
  var PAGES = [
    ["index.html", "Portail client"],
    ["mes-demandes.html", "Mes demandes"],
    ["technicien.html", "Back-office technicien"],
    ["performance.html", "Excellence opérationnelle"],
    ["simulateur.html", "Simulateur"],
    ["projet.html", "Espace projet"],
    ["pilotage.html", "Tableau de bord"],
    ["jeu.html", "Jeu de test"],
    ["labo.html", "Labo de mesure"]
  ];
  var here = location.pathname.split("/").pop() || "index.html";
  var css = "#teambar{background:#000;color:#bbb;font:13px/1.4 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif}" +
    "#teambar .in{max-width:1180px;margin:0 auto;padding:6px 20px;display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px}" +
    "#teambar b{color:#FF7900;font-weight:600;margin-right:4px}" +
    "#teambar a{color:#eee;text-decoration:none;padding:2px 0;border-bottom:2px solid transparent}" +
    "#teambar a:hover,#teambar a:focus-visible{border-bottom-color:#FF7900}" +
    "#teambar a[aria-current]{color:#fff;font-weight:600;border-bottom-color:#FF7900}";
  var links = PAGES.map(function (p) {
    return '<a href="' + p[0] + '"' + (p[0] === here ? ' aria-current="page"' : "") + ">" + p[1] + "</a>";
  }).join("");
  var html = '<style>' + css + '</style><nav id="teambar" aria-label="Navigation de l\'équipe"><div class="in"><b>Équipe hackathon</b>' + links + "</div></nav>";
  var s = document.currentScript;
  if (s) s.insertAdjacentHTML("afterend", html); else document.body.insertAdjacentHTML("afterbegin", html);
})();
