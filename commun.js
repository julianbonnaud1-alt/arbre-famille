// Ce que partagent la page de l'arbre et la page de gestion : connexion, code, images.
window.Site = (() => {
  const $ = s => document.querySelector(s);
  let fs, auth;
  const pret = !!window.REGLAGES;
  if (pret) {
    firebase.initializeApp(window.REGLAGES);
    auth = firebase.auth();
    fs = firebase.firestore();
    if (window.REGLAGES.emulateur) { // essais sur un ordinateur seulement
      auth.useEmulator("http://127.0.0.1:9099", { disableWarnings: true });
      fs.useEmulator("127.0.0.1", 8080);
    }
  }
  const net = c => c.normalize("NFC").trim().toLowerCase().replace(/[\s-]+/g, "-");
  const refus = e => e && e.code === "permission-denied";
  const premier = () => new Promise(r => { const f = auth.onAuthStateChanged(u => { f(); r(u); }); });

  // vrai si cet appareil a déjà donné un code encore bon
  async function dejaEntre(essai) {
    if (!await premier()) return false;
    try { await essai(); return true; } catch (e) { if (refus(e)) return false; throw e; }
  }
  // 3 codes faux, puis une heure d'attente. Le compte est tenu et vérifié par Firebase (regles.txt).
  const MAX = 3, HEURE = 36e5;
  async function compteur() {
    const s = await fs.doc("essais/" + auth.currentUser.uid).get({ source: "server" });
    if (!s.exists) return { n: 0, fin: 0 };
    const fin = s.data().le.toMillis() + HEURE;
    return fin <= Date.now() ? { n: 0, fin: 0 } : { n: s.data().n, fin };
  }
  // enregistre le code pour cet appareil ; les règles refusent un mauvais code
  async function entrer(code) {
    if (!auth.currentUser) await auth.signInAnonymously();
    // sans les règles qui comptent les essais, le code est vérifié comme avant
    const c = await compteur().catch(e => { if (refus(e)) return null; throw e; });
    if (!c) return fs.doc("membres/" + auth.currentUser.uid).set({ code: net(code) });
    if (c.n >= MAX) throw { attendre: c.fin };
    await fs.doc("essais/" + auth.currentUser.uid).set({ n: c.n + 1, code: net(code), le: firebase.firestore.FieldValue.serverTimestamp() });
    try { await fs.doc("membres/" + auth.currentUser.uid).set({ code: net(code) }); }
    catch (e) {
      if (!refus(e)) throw e;
      throw c.n + 1 >= MAX ? { attendre: (await compteur()).fin } : { reste: MAX - c.n - 1 };
    }
  }
  async function sortir() {
    try { await caches.delete("arbre-images"); } catch {}
    await auth.signOut();
  }

  // formulaire du code, commun aux deux pages
  function demander(essai, suite) {
    const f = $("#entree"), b = f.querySelector("button"), dire = t => { $("#dire").textContent = t; };
    f.hidden = false; $("#attente").hidden = true; $("#code").focus();
    let bloque = 0;
    const bloquer = fin => {
      bloque = fin; b.disabled = true;
      dire(`Trop d'essais. Vous pourrez réessayer à ${new Date(fin).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}.`);
      setTimeout(() => { bloque = 0; b.disabled = false; dire("Vous pouvez réessayer."); }, Math.max(0, fin - Date.now()) + 1000);
    };
    if (auth.currentUser) compteur().then(c => { if (c.n >= MAX) bloquer(c.fin); }, () => {});
    f.onsubmit = async e => {
      e.preventDefault();
      if (bloque) return;
      if (!$("#code").value.trim()) return dire("Écrivez le code.");
      b.disabled = true; dire("Vérification…");
      try { await entrer($("#code").value); await essai(); f.hidden = true; $("#attente").hidden = false; await suite(); }
      catch (x) {
        console.error(x); f.hidden = false; $("#attente").hidden = true;
        if (x.attendre) return bloquer(x.attendre);
        dire(x.reste ? `Ce n'est pas le bon code. Il vous reste ${x.reste} essai${x.reste > 1 ? "s" : ""}.`
          : refus(x) ? "Ce n'est pas le bon code pour cette page. Vérifiez-le et réessayez." : "La connexion n'a pas marché. Vérifiez internet et réessayez.");
      }
      b.disabled = false;
    };
  }
  async function ouvrir(essai, suite) {
    if (!pret) { $("#attente").textContent = "Le site est en préparation."; return; }
    let ok = false;
    try { ok = await dejaEntre(essai); if (ok) await suite(); }
    catch (e) { console.error(e); $("#attente").textContent = "L'arbre ne s'ouvre pas. Vérifiez internet, puis rechargez la page."; return; }
    if (!ok) demander(essai, suite);
  }
  return { ouvrir, sortir, refus, get fs() { return fs; }, get uid() { return auth.currentUser?.uid || ""; } };
})();
