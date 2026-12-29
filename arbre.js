// Ouvre l'arbre : le contenu et les images viennent de Firebase, après le code famille. Rien de la famille n'est dans ce dépôt.
(() => {
  const VIDE = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E#img=";
  const prets = {}, enCours = {};
  let version = "";

  async function chercher(chemin) {
    const [col, ...r] = chemin.split("/"), famille = col === "fichiers";
    const cle = location.origin + "/_img/" + (famille ? "" : version + "/") + chemin;
    let boite = null;
    try { boite = await caches.open("arbre-images"); const d = await boite.match(cle); if (d) return URL.createObjectURL(await d.blob()); } catch {}
    const s = await Site.fs.doc(famille ? chemin : "images/" + col + "~" + r.join("/")).get();
    if (!s.exists) throw new Error("image absente");
    const b = new Blob([s.data().b.toUint8Array()], { type: "image/jpeg" });
    try { await boite?.put(cle, new Response(b)); } catch {}
    return URL.createObjectURL(b);
  }
  // l'arbre demande une image par son chemin : l'adresse si elle est prête, sinon une image vide remplacée dès qu'elle arrive
  window.IMAGE = chemin => prets[chemin] || VIDE + encodeURIComponent(chemin);
  function remplir(img) {
    const src = img.getAttribute("src") || "";
    if (!src.startsWith(VIDE)) return;
    const c = decodeURIComponent(src.slice(VIDE.length));
    (enCours[c] ??= chercher(c).then(u => prets[c] = u)).then(u => { if (img.getAttribute("src") === src) img.src = u; }, () => { delete enCours[c]; img.dataset.absente = ""; });
  }
  const voir = n => { if (n.nodeType !== 1) return; if (n.nodeName === "IMG") remplir(n); n.querySelectorAll?.("img").forEach(remplir); };

  // nom de la personne, pour l'historique
  const qui = (chemin, d) => { let n = ""; try { const i = chemin.split("/")[1].slice(1); n = [P[i].n || NOMP[i], P[i].g].filter(Boolean).join(" "); } catch {} return (n || [d.nn || (chemin.startsWith("enfants/") ? d.n : ""), d.g].filter(Boolean).join(" ")).slice(0, 120); };

  // chaque enregistrement garde l'ancienne valeur dans « historique »
  const base = {
    collection: c => Site.fs.collection(c),
    doc: chemin => {
      const r = Site.fs.doc(chemin);
      return { get: () => r.get(), set: async d => {
        const s = await r.get(), l = Site.fs.batch();
        // une personne ajoutée garde l'appareil qui l'a ajoutée : lui seul, ou la gestion, pourra la retirer
        if (chemin.startsWith("enfants/")) { const par = s.exists ? s.data().par : Site.uid; if (par) d = { ...d, par }; }
        l.set(r, d);
        l.set(Site.fs.collection("historique").doc(), { chemin, qui: qui(chemin, d), avant: s.exists ? s.data() : null, apres: d, le: firebase.firestore.FieldValue.serverTimestamp() });
        try { await l.commit(); } catch (e) { throw Site.refus(e) ? { code: "not_granted" } : e; }
      } };
    }
  };
  const fichiers = { upload: async b => {
    const r = Site.fs.collection("fichiers").doc();
    await r.set({ b: firebase.firestore.Blob.fromUint8Array(new Uint8Array(await b.arrayBuffer())) });
    prets["fichiers/" + r.id] = URL.createObjectURL(b);
    return { id: r.id };
  } };
  window.claude = { use: async n => n === "db" ? base : n === "assets" ? fichiers : null };

  const essai = () => Site.fs.doc("paquet/tete").get({ source: "server" });
  async function lancer() {
    const tete = await essai();
    if (!tete.exists) { document.querySelector("#attente").textContent = "L'arbre n'a pas encore été envoyé."; return; }
    version = tete.data().version;
    const gere = Site.fs.collection("historique").limit(1).get({ source: "server" }).then(() => true, () => false); // lisible seulement avec le code de gestion
    // qui est là ; sans les règles qui vont avec, la question n'est pas posée
    const moi = Site.fs.doc("moi/" + Site.uid), lui = await moi.get({ source: "server" }).then(s => ({ p: s.exists ? s.data() : null }), () => null);
    if (lui) window.MOI = { ...lui, garder: async o => { await moi.set(o); window.MOI.p = o; } };
    const parts = await Promise.all([...Array(tete.data().parts).keys()].map(n => Site.fs.doc("paquet/" + version + "-" + n).get()));
    const flux = new Blob(parts.map(p => p.data().b.toUint8Array())).stream().pipeThrough(new DecompressionStream("gzip"));
    const app = JSON.parse(await new Response(flux).text());
    window.DROITS = { gestion: await gere, uid: Site.uid };
    const page = new DOMParser().parseFromString(app.html, "text/html");
    page.querySelectorAll("script").forEach(s => s.remove());
    document.title = page.title;
    document.querySelector("[data-entree]").remove();
    page.head.querySelectorAll("style").forEach(s => document.head.append(document.importNode(s, true)));
    new MutationObserver(l => l.forEach(m => m.type === "attributes" ? remplir(m.target) : m.addedNodes.forEach(voir)))
      .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["src"] });
    document.body.replaceChildren(...[...page.body.childNodes].map(n => document.importNode(n, true)));
    const aide = document.createElement("p");
    aide.style.cssText = "max-width:70ch;margin-top:8px";
    aide.textContent = "Vous pouvez ajouter les dates de naissance et de décès des personnes que vous connaissez, ainsi que leurs noms et prénoms, leurs enfants, leurs parents et leurs photos. Pour les filles, mettez le nom de jeune fille, pas celui du mari.";
    document.querySelector("#nb")?.closest("p").after(aide);
    app.scripts.forEach(t => { const s = document.createElement("script"); s.textContent = t; document.body.append(s); });
  }
  Site.ouvrir(essai, lancer);
})();
