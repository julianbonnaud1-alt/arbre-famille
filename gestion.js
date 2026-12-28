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

  const COL = { dates: "Fiche", enfants: "Personne ajoutée", photos: "Photo" };
  const resume = d => !d ? "rien" : d.separe ? (d.retire ? "annulé" : "séparation, retirée de l'arbre avec sa famille") : Object.entries({ prénom: d.g, nom: d.nn || (d.conjoint || d.parentde || d.pere || d.mere ? d.n : ""), naissance: d.b || (d.vivant !== undefined ? d.n : ""), décès: d.d, retirée: d.retire && "oui", photo: d.a && "ajoutée" }).filter(x => x[1]).map(x => x.join(" : ")).join(", ") || "vide";
  async function historique() {
    const s = await Site.fs.collection("historique").orderBy("le", "desc").limit(60).get();
    $("#hist").replaceChildren(...s.docs.map(x => {
      const h = x.data(), li = document.createElement("li"), t = document.createElement("div"), b = document.createElement("button");
      const [c, k] = h.chemin.split("/");
      t.textContent = `${h.le?.toDate().toLocaleString("fr-FR") || ""}. ${h.apres?.separe || h.avant?.separe ? "Séparation" : COL[c] || c} : ${h.qui || "n° " + k.slice(1)}. Avant : ${resume(h.avant)}. Après : ${resume(h.apres)}.`;
      b.className = "sec"; b.textContent = "Remettre comme avant";
      b.onclick = async () => {
        b.disabled = true;
        try {
          const r = Site.fs.doc(h.chemin), m = (await r.get()).data() || null, l = Site.fs.batch();
          h.avant ? l.set(r, h.avant) : l.delete(r);
          l.set(Site.fs.collection("historique").doc(), { chemin: h.chemin, qui: h.qui || "", avant: m, apres: h.avant, le: firebase.firestore.FieldValue.serverTimestamp() });
          await l.commit(); await historique();
        } catch (e) { console.error(e); b.disabled = false; b.textContent = "Ça n'a pas marché, réessayer"; }
      };
      li.append(t, b); return li;
    }));
    if (s.empty) $("#hist").innerHTML = "<li>Aucune modification pour l'instant.</li>";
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
