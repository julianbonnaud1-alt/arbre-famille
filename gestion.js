// Page de gestion : envoyer le contenu de l'arbre, voir et annuler les modifications de la famille.
(() => {
  const $ = s => document.querySelector(s), dire = t => { $("#etat").textContent = t; };
  const octets = b => firebase.firestore.Blob.fromBase64String(b);
  const essai = () => Site.fs.collection("historique").limit(1).get({ source: "server" });

  async function envoyer(f) {
    const p = JSON.parse(await f.text());
    if (p.sorte !== "arbre-famille" || !p.version || !Array.isArray(p.parts)) throw new Error("mauvais fichier");
    const fs = Site.fs, images = Object.entries(p.images || {}), tout = images.length + p.parts.length;
    let n = 0;
    const avance = () => dire(`Envoi : ${++n} sur ${tout}…`);
    for (const [k, b] of images) { await fs.doc("images/" + k).set({ b: octets(b) }); avance(); }
    for (const [i, b] of p.parts.entries()) { await fs.doc(`paquet/${p.version}-${i}`).set({ b: octets(b) }); avance(); }
    // ce que la famille avait déjà ajouté : seulement là où ce site n'a encore rien
    let ajouts = 0;
    for (const [k, b] of Object.entries(p.fichiers || {})) { const r = fs.doc("fichiers/" + k); if (!(await r.get()).exists) await r.set({ b: octets(b) }); }
    for (const c of ["dates", "enfants", "photos"]) {
      const la = new Set((await fs.collection(c).get()).docs.map(d => d.id));
      for (const [k, d] of Object.entries(p.famille?.[c] || {})) if (!la.has(k)) { await fs.doc(c + "/" + k).set(d); ajouts++; }
    }
    await fs.doc("paquet/tete").set({ version: p.version, parts: p.parts.length });
    dire(`C'est fait : l'arbre est en ligne.${ajouts ? ` ${ajouts} ajouts de la famille ont été repris.` : ""}`);
  }

  // noms de tout l'arbre, pour dire de qui parle chaque ligne : ceux de départ, puis les ajouts et les corrections de la famille
  let depart = null;
  async function lireArbre() {
    const fs = Site.fs, t = (await fs.doc("paquet/tete").get()).data();
    if (!t) return { P: {}, N: {} };
    const p = await Promise.all([...Array(t.parts).keys()].map(n => fs.doc(`paquet/${t.version}-${n}`).get()));
    const app = JSON.parse(await new Response(new Blob(p.map(x => x.data().b.toUint8Array())).stream().pipeThrough(new DecompressionStream("gzip"))).text());
    const [P, N] = new Function(app.scripts.slice(0, -1).join("\n") + "\nreturn [P, NOMP];")(); // les données de l'arbre, sans la page
    return { P, N };
  }
  async function noms() {
    depart ??= await lireArbre().catch(e => { console.error(e); return { P: {}, N: {} }; });
    const [d, e] = await Promise.all(["dates", "enfants"].map(c => Site.fs.collection(c).get())), L = {};
    for (const i in depart.P) { const p = depart.P[i]; L[i] = { nom: (p.n || depart.N[i] || "").replace(/^née /, ""), prenom: p.g || "" }; }
    e.docs.forEach(x => { const f = x.data(); if (f.separe || f.retire && f.remplace) return; L[f.remplace || x.id.slice(1)] = { nom: f.n || "", prenom: f.g || "" }; });
    d.docs.forEach(x => { const f = x.data(), l = L[x.id.slice(1)] ??= { nom: "", prenom: "" }; if (f.g) l.prenom = f.g; if (f.nn) l.nom = f.nn; });
    return L;
  }
  const maj = t => t.replace(/^[^[]+$/, x => x.toUpperCase()), qui = l => l ? [maj(l.nom), l.prenom].filter(Boolean).join(" ") || "?" : "?";
  // "2004-04-20" → 20/04/2004 ; "--04-20" → 20/04 ; "2004" → 2004
  const jour = s => s.replace(/^--/, "").split("-").reverse().join("/");

  // ce qui a changé : [quoi, par quoi], une ligne par information ; rien si la fiche a été enregistrée sans changement
  function changements(col, id, av, ap, L) {
    const a = av || {}, b = ap || {}, l = [];
    if (col === "photos") { if ((a.a || "") !== (b.a || "")) l.push(["photo", b.a ? "nouvelle photo" : a.a && !ap ? "ajout annulé" : "photo retirée"]); return l; }
    if (col === "verrous") { if (!!a.v !== !!b.v) l.push(["fiche", b.v ? "verrouillée" : "déverrouillée"]); return l; }
    if (col === "dates") {
      // valeur vidée : celle de l'arbre de départ revient, s'il y en a une
      const p = depart.P[id] || {}, base = k => k === "g" ? p.g || "effacé" : k === "nn" ? maj((p.n || depart.N[id] || "").replace(/^née /, "")) || "effacé"
        : (k === "n" ? p.b || p.bx : p.d || p.dx) ? "celle de l'arbre de départ" : "effacée";
      for (const [k, t] of [["nn", "nom"], ["g", "prénom"], ["n", "date de naissance"], ["d", "date de décès"]])
        if ((a[k] || "") !== (b[k] || "")) l.push([t, b[k] ? k === "n" || k === "d" ? jour(b[k]) : k === "nn" ? maj(b[k]) : b[k] : base(k)]);
      const mort = x => x ? !!x.mort || !!x.d : !!depart.P[id] && !depart.P[id].v;
      if (mort(av) !== mort(ap) && !l.some(x => x[0] === "date de décès")) l.push(["décès", mort(ap) ? "oui, date inconnue" : "non"]);
      return l;
    }
    const x = ap || av || {}, sens = n => qui(L[n]);
    if (x.separe) return [["séparation", ap && !b.retire ? `retrait de l'arbre avec sa famille (ex de ${sens(x.de)})` : "annulée"]];
    if (!ap || b.retire) return av && a.retire ? [] : [["personne ajoutée", "retirée de l'arbre"]];
    const lien = x.parentde ? `${x.f ? "mère" : "père"} de ${sens(x.parentde)}`
      : x.remplace ? `nom donné à une case « ? »${x.conjoint ? `, en couple avec ${sens(x.conjoint)}` : ""}`
      : x.conjoint ? `en couple avec ${sens(x.conjoint)}` : `enfant de ${[x.pere, x.mere].filter(Boolean).map(sens).join(" et ")}`;
    return [["personne ajoutée", (av && a.retire ? "remise dans l'arbre, " : "") + lien + (x.b ? `, naissance : ${jour(x.b)}` : "")]];
  }
  async function historique() {
    const [s, L] = await Promise.all([Site.fs.collection("historique").orderBy("le", "desc").limit(150).get(), noms()]);
    const el = (t, c, x) => { const e = document.createElement(t); e.className = c; e.textContent = x || ""; return e; }, lignes = [];
    s.docs.forEach(x => {
      const h = x.data(), [c, k] = h.chemin.split("/"), id = k.slice(1), l = changements(c, id, h.avant, h.apres, L);
      if (!l.length) return;
      const d = h.apres || h.avant || {}, p = c === "enfants" ? { nom: d.n || "", prenom: d.g || "" } : L[id] || { nom: "", prenom: "?" }, le = h.le?.toDate();
      const li = el("li", "ligne"), quoi = el("div", "quoi"), b = el("button", "sec", "Remettre comme avant");
      l.forEach(([q, v]) => { const r = el("div", "chg"); r.append(el("span", "q", q), el("span", "v", v)); quoi.append(r); });
      li.append(el("span", "date", le?.toLocaleDateString("fr-FR")), el("span", "heure", le?.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })), el("b", "nom", qui(p)), quoi, b);
      b.onclick = async () => {
        b.disabled = true;
        try {
          const r = Site.fs.doc(h.chemin), m = (await r.get()).data() || null, t = Site.fs.batch();
          h.avant ? t.set(r, h.avant) : t.delete(r);
          t.set(Site.fs.collection("historique").doc(), { chemin: h.chemin, qui: h.qui || "", avant: m, apres: h.avant, le: firebase.firestore.FieldValue.serverTimestamp() });
          await t.commit(); await historique();
        } catch (e) { console.error(e); b.disabled = false; b.textContent = "Ça n'a pas marché, réessayer"; }
      };
      lignes.push(li);
    });
    $("#hist").replaceChildren(...lignes);
    if (!lignes.length) $("#hist").innerHTML = "<li>Aucune modification pour l'instant.</li>";
  }

  $("#fichier").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    e.target.disabled = true; dire("Lecture du fichier…");
    try { await envoyer(f); } catch (x) { console.error(x); dire(x.message === "mauvais fichier" || x instanceof SyntaxError ? "Ce n'est pas le bon fichier." : "L'envoi s'est arrêté. Vérifiez internet et recommencez avec le même fichier."); }
    e.target.disabled = false; e.target.value = "";
  };
  $("#sortir").onclick = async () => { await Site.sortir(); location.reload(); };
  Site.ouvrir(essai, async () => { await historique(); $("#attente").hidden = true; $("#outils").hidden = false; });
})();
