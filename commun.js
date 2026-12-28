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
  // enregistre le code pour cet appareil ; les règles refusent un mauvais code
  async function entrer(code) {
    if (!auth.currentUser) await auth.signInAnonymously();
    await fs.doc("membres/" + auth.currentUser.uid).set({ code: net(code) });
  }
  async function sortir() {
    try { await caches.delete("arbre-images"); } catch {}
    await auth.signOut();
  }

  // formulaire du code, commun aux deux pages
  function demander(essai, suite) {
    const f = $("#entree"), b = f.querySelector("button"), dire = t => { $("#dire").textContent = t; };
    f.hidden = false; $("#attente").hidden = true; $("#code").focus();
    f.onsubmit = async e => {
      e.preventDefault();
      if (!$("#code").value.trim()) return dire("Écrivez le code.");
      b.disabled = true; dire("Vérification…");
      try { await entrer($("#code").value); await essai(); f.hidden = true; $("#attente").hidden = false; await suite(); }
      catch (x) {
        console.error(x); f.hidden = false; $("#attente").hidden = true;
        dire(refus(x) ? "Ce n'est pas le bon code. Vérifiez-le et réessayez." : "La connexion n'a pas marché. Vérifiez internet et réessayez.");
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
  return { ouvrir, sortir, refus, get fs() { return fs; } };
})();
