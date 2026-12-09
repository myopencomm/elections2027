// Tests automatiques de Boussole 2027 : calculs, cas limites et parcours, dans un vrai navigateur.
// Lancement : node tests/run.cjs   (nécessite Playwright : npm i -g playwright && npx playwright install chromium)
// Variables facultatives : PLAYWRIGHT_PATH (dossier du module playwright), CHROME_PATH (navigateur à utiliser).
const http = require("http"), fs = require("fs"), path = require("path");
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain" };

let fails = 0, passes = 0;
const ok = (cond, name, info = "") => { if (cond) { passes++; console.log("  ok  " + name) } else { fails++; console.log("  ÉCHEC  " + name + (info ? " → " + info : "")) } };

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, "http://x").pathname), f = path.join(ROOT, u === "/" ? "index.html" : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const BASE = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  // Ouvre une vue avec un état enregistré (b27 = questionnaire mesures, b27v = valeurs).
  async function open(hash, state = {}) {
    const ctx = await browser.newContext(), page = await ctx.newPage(), errors = [], reqs = [];
    page.on("pageerror", e => errors.push(e.message)); page.on("request", r => reqs.push(r));
    await page.addInitScript(st => { localStorage.clear(); for (const k in st) localStorage.setItem(k, JSON.stringify(st[k])) }, state);
    await page.goto(BASE + hash); await page.waitForTimeout(300);
    return { page, errors, reqs, close: () => ctx.close() };
  }
  const text = (page, sel) => page.$eval(sel, e => e.innerText.replace(/\s+/g, " "));
  const visible = page => page.$$eval("[data-view]", s => s.filter(x => getComputedStyle(x).display !== "none").map(x => x.id).join(","));

  // Données publiques du site (questions, candidats) pour construire les cas de test.
  const probe = await open("");
  const D = await probe.page.evaluate(() => ({ C: B27.C.map(c => ({ n: c.n, v: c.v })), Q: B27.Q.map(q => q.lv), VQ: B27.VQ.map(q => q.lv), DOM: B27.DOM.map(d => ({ k: d.k, q: d.q })) }));
  await probe.close();
  const nQ = D.Q.length, nV = D.VQ.length, lv1 = D.Q.map((l, k) => l === 1 ? k : -1).filter(k => k >= 0);
  const mes = A => ({ b27: { v: 3, A: A.map(a => a === undefined ? "_" : a), W: Array(nQ).fill(1), M: 1, P: {} } });

  console.log("1. Chaque vue s'affiche sans erreur, sans réponse enregistrée");
  for (const h of ["", "#valeurs", "#vres", "#quiz", "#res", "#synth", "#bilan", "#comparer", "#votes", "#candidats", "#methode", "#mentions-legales"]) {
    const t = await open(h), v = await visible(t.page);
    ok(t.errors.length === 0 && v.split(",").filter(Boolean).length >= 1, `vue ${h || "accueil"} (${v})`, t.errors.join(" | ")); await t.close();
  }
  { const t = await open("#res"); ok(/Pas encore de résultat/.test(await text(t.page, "#resbox")), "résultat mesures vide : « Pas encore de résultat »"); await t.close() }
  { const t = await open("#synth"); ok(/Il vous reste|Commencez/.test(await text(t.page, "#synthbox")), "bilan complet vide : renvoie vers les questionnaires"); await t.close() }
  { const few = D.Q.map((l, k) => D.C.filter(c => c.v[k] != null).length).map((n, k) => n < 5 ? k : -1).filter(k => k >= 0);
    ok(few.length === 0, "règle des 5 : chaque question a au moins 5 positions documentées", "questions " + few.join(", "));
    const all = D.DOM.flatMap(d => d.q).sort((a, b) => a - b);
    ok(all.length === nQ && all.every((k, j) => k === j), "chaque question appartient à un seul grand sujet", JSON.stringify(all)) }

  console.log("2. Réponses identiques à celles d'un candidat : il arrive premier, au maximum lissé");
  const X = D.C.reduce((a, c) => lv1.filter(k => c.v[k] != null).length > lv1.filter(k => a.v[k] != null).length ? c : a);
  {
    const A = Array(nQ).fill(null); lv1.forEach(k => { if (X.v[k] != null) A[k] = X.v[k] });
    // Score par grand sujet : maximum = (G + 0,5) / (G + 1), G = nombre de grands sujets comparés.
    const n = lv1.filter(k => X.v[k] != null).length, G = new Set(lv1.filter(k => X.v[k] != null).map(k => D.DOM.find(d => d.q.includes(k)).k)).size, expect = Math.round(100 * (G + 0.5) / (G + 1));
    const t = await open("#res", mes(A)), first = await text(t.page, ".podium .p1 .pn"), pct = await text(t.page, ".podium .p1 .step b");
    const sc = await t.page.evaluate(name => B27.score(B27.C.find(c => c.n === name)), X.n);
    ok(sc.pct === expect && sc.n === n, `${X.n} : ${sc.pct} % sur ${sc.n} réponses, ${G} grands sujets (attendu ${expect} %, jamais 100 %)`);
    ok(first === X.n || pct === expect + "%", `podium : premier = ${first} (${pct})`);
    ok(/sur \d+ de vos \d+ réponses/.test(await text(t.page, ".podium")), "le podium indique la couverture (« sur N de vos M réponses »)");
    ok(t.errors.length === 0, "aucune erreur", t.errors.join(" | ")); await t.close();
  }

  console.log("2b. Équilibre : chaque grand sujet compte autant, quel que soit son nombre de questions");
  {
    // Deux candidats fictifs : A d'accord sur les 6 questions d'un même grand sujet, B d'accord sur 1 question de chacun de 2 autres grands sujets.
    const t = await open("");
    const r = await t.page.evaluate(() => {
      const big = B27.DOM.reduce((a, d) => d.q.length > a.q.length ? d : a), others = B27.DOM.filter(d => d !== big).slice(0, 2).map(d => d.q[0]);
      const Ans = Array(B27.Q.length).fill(null); big.q.forEach(k => Ans[k] = 2); others.forEach(k => Ans[k] = 2);
      localStorage.setItem("b27", JSON.stringify({ v: 9, A: Ans.map(a => a === undefined ? "_" : a), W: Array(B27.Q.length).fill(1), M: 3, P: {}, T: [] }));
      return { big: big.q.length, others: others.length };
    });
    const p = await t.page.context().newPage(); await p.goto(BASE + "#res"); await p.waitForTimeout(300);
    const res = await p.evaluate(() => {
      const big = B27.DOM.reduce((a, d) => d.q.length > a.q.length ? d : a), others = B27.DOM.filter(d => d !== big).slice(0, 2).map(d => d.q[0]);
      const mk = (agreeBig) => ({ n: "x", v: B27.Q.map((q, k) => big.q.includes(k) ? (agreeBig ? 2 : -2) : others.includes(k) ? (agreeBig ? -2 : 2) : null) });
      return { a: B27.score(mk(true)).pct, b: B27.score(mk(false)).pct };
    });
    ok(res.b > res.a, `d'accord sur 2 grands sujets (${res.b} %) > d'accord sur ${r.big} questions d'un seul grand sujet (${res.a} %)`, JSON.stringify(res));
    await t.close();
  }

  console.log("3. Réponses opposées : le candidat sort du podium, sous 50 %");
  {
    const A = Array(nQ).fill(null); lv1.forEach(k => { if (X.v[k] != null && X.v[k] !== 0) A[k] = -X.v[k] });
    const t = await open("#res", mes(A)), names = await t.page.$$eval(".podium .pn", e => e.map(x => x.textContent));
    const sc = await t.page.evaluate(name => B27.score(B27.C.find(c => c.n === name)), X.n);
    ok(!names.includes(X.n) && sc.pct < 50, `${X.n} : ${sc.pct} %, hors podium`); await t.close();
  }

  console.log("4. Données manquantes : moins de 3 réponses, pas de classement");
  {
    const A = Array(nQ).fill(null); A[lv1[0]] = 2; A[lv1[1]] = -1;
    const t = await open("#res", mes(A));
    ok(/Pas encore de résultat/.test(await text(t.page, "#resbox")) && !(await t.page.$(".podium")), "2 réponses : aucun podium"); await t.close();
    const t2 = await open("#res", mes(Array(nQ).fill(null)));
    ok(/Pas encore de résultat/.test(await text(t2.page, "#resbox")), "tout passé : aucun podium"); await t2.close();
  }

  console.log("5. Ex æquo : 3 points d'écart ou moins");
  {
    const t = await open("");
    const r = await t.page.evaluate(() => [[70, 68, 60], [70, 66, 63], [80, 70, 60], [50, 50, 50]].map(p => B27.rankOf(p.map(pct => ({ pct })))));
    ok(JSON.stringify(r) === JSON.stringify([[1, 1, 3], [1, 2, 2], [1, 2, 3], [1, 1, 1]]), "rangs avec tolérance", JSON.stringify(r)); await t.close();
  }

  console.log("6. Fin de niveau : résultat ou niveau suivant");
  {
    const A = Array(nQ).fill(undefined); lv1.forEach(k => A[k] = 1);
    const t = await open("#quiz", mes(A));
    ok(/Version courte terminée/.test(await text(t.page, "#qbox")), "fin du niveau 1 : écran « Version courte terminée »");
    ok(!!(await t.page.$("#prioQ")), "les priorités sont proposées avant le résultat");
    await t.page.click("#prioQ summary"); await t.page.click('#prioQ button[data-x="2"]');
    ok(/priorités comptant double/.test(await text(t.page, "#resbox .note")), "une priorité réglée avant le résultat est prise en compte");
    await t.page.click("#lvup"); await t.page.waitForTimeout(200);
    const meta = await text(t.page, "#qbox .qmeta"), n2 = D.Q.filter(l => l <= 2).length;
    ok(meta.includes(`${lv1.length + 1}/${n2}`), `« 2 minutes de plus » ouvre la question ${lv1.length + 1}/${n2}`, meta);
    ok(t.errors.length === 0, "aucune erreur", t.errors.join(" | ")); await t.close();
    // Ancien format (avant le 9/12/2026) : questions jamais vues enregistrées null. Le niveau suivant doit quand même les poser.
    // Questions dont le sens a changé le 9/12/2026 (QCHG) : l'ancienne réponse est effacée et la question est reposée.
    const old = { b27: { A: D.Q.map((l, k) => l === 1 ? 1 : null), W: Array(nQ).fill(1), M: 1, P: {} } };
    const t2 = await open("#quiz", old), asked = [];
    for (let j = 0; j < 10 && await t2.page.$("#qbox .opt"); j++) { asked.push((await text(t2.page, "#qbox .qmeta")).replace(/^.*question /, "")); await t2.page.locator("#qbox .opt").first().click(); await t2.page.waitForTimeout(300) }
    ok(asked[0] === "Peines planchers" && asked.includes("Défense européenne") && asked.includes("Pesticides"), "ancien format : les questions modifiées de la version courte sont reposées", asked.join(", "));
    await t2.page.click("#lvup"); await t2.page.waitForTimeout(200);
    ok(!!(await t2.page.$("#qbox .qmeta")), "ancien format : « 2 minutes de plus » pose bien les nouvelles questions"); await t2.close();
    // Après rechargement, une question passée reste passée, une question jamais vue reste à poser.
    const t3 = await open("#quiz", mes(Array(nQ).fill(undefined)));
    for (let k = 0; k < lv1.length; k++) { await t3.page.locator(k === 2 ? "#sk" : "#qbox .opt").first().click(); await t3.page.waitForTimeout(240) }
    // Nouvel onglet du même navigateur (le stockage est gardé ; l'état de départ n'est pas réinjecté).
    const p3 = await t3.page.context().newPage(); await p3.goto(BASE + "#quiz"); await p3.waitForTimeout(300);
    const saved = await p3.evaluate(() => JSON.parse(localStorage.getItem("b27")).A);
    ok(saved[lv1[2]] === null && saved.filter(a => a === "_").length === nQ - lv1.length, "enregistré : passée = null, jamais vue = \"_\"");
    await p3.click("#lvup"); await p3.waitForTimeout(200);
    ok(!!(await p3.$("#qbox .qmeta")), "après rechargement, « 2 minutes de plus » pose les nouvelles questions"); await t3.close();
  }

  console.log("7. Bilan complet : moyenne des deux scores, profil avant les noms");
  {
    const A = Array(nQ).fill(null); lv1.forEach((k, j) => A[k] = [2, -1, 1, -2, 0][j % 5]);
    const VA = Array(nV).fill(null); D.VQ.forEach((l, k) => { if (l === 1) VA[k] = [1, 2, -1, 0, -2][k % 5] });
    const st = { ...mes(A), b27v: { A: VA, M: 1 } };
    const t = await open("#synth", st);
    const rows = await t.page.$$eval("#synthbox .why li", e => e.map(x => x.innerText.replace(/\s+/g, " ")));
    const pcts = await t.page.$$eval("#synthbox .podium .step b", e => e.map(x => parseInt(x.textContent)));
    const good = rows.length === 3 && rows.every((r, k) => { const m = r.match(/Valeurs (\d+) % · mesures (\d+) %/); return m && Math.round((+m[1] + +m[2]) / 2) === pcts[k] });
    ok(good, "chaque score = moyenne arrondie des deux", JSON.stringify({ rows, pcts }));
    ok(/pas indépendants/.test(await text(t.page, "#synthbox")), "le bilan explique que les deux scores ne sont pas indépendants");
    await t.close();
    const t2 = await open("#vres", st), box = await t2.page.$eval("#vresbox", e => e.innerHTML);
    ok(box.indexOf("plead") > -1 && box.indexOf("plead") < box.indexOf("podium"), "résultat valeurs : la phrase de profil vient avant le podium");
    await t2.close();
  }

  console.log("8. Cohérence des chiffres : pas de verdict d'ensemble sous 2 mesures");
  {
    const t = await open("#coherence"), tags = await t.page.$$eval("#cohlist summary .tag", e => e.map(x => x.textContent));
    ok(tags.length > 0 && tags.every(x => /· 1 mesure$|· 0 mesure$/.test(x) ? /Pas assez de données/.test(x) : true), "1 mesure ou moins = « Pas assez de données »", tags.join(" | "));
    await t.close();
  }

  console.log("9. Confidentialité : un parcours complet n'envoie rien");
  {
    const t = await open("");
    await t.page.click(".choice.main");
    for (let k = 0; k < nV; k++) { const o = await t.page.$("#vbox .opt"); if (!o) break; await t.page.locator("#vbox .opt").nth(k % 5).click(); await t.page.waitForTimeout(240) }
    await t.page.click("#vbox a.btn"); await t.page.click("#vresbox .next a.btn");
    for (let k = 0; k < nQ; k++) { const o = await t.page.$("#qbox .opt"); if (!o) break; await t.page.locator("#qbox .opt").nth((k * 2) % 5).click(); await t.page.waitForTimeout(240) }
    await t.page.click("#qbox a.btn"); await t.page.click("#resbox .next a.btn"); await t.page.waitForTimeout(300);
    const out = t.reqs.filter(r => r.method() !== "GET" || !r.url().startsWith(BASE) || new URL(r.url()).search);
    ok(out.length === 0, "aucune requête sortante, aucun paramètre dans les adresses", out.map(r => r.method() + " " + r.url()).join(" | "));
    ok(t.errors.length === 0, "aucune erreur pendant le parcours", t.errors.join(" | ")); await t.close();
  }

  console.log("10. Mes sujets : on choisit des grands sujets et on répond à toutes leurs questions");
  {
    const t = await open("#sujets");
    await t.page.click('.tp[data-k="la"]'); await t.page.click('.tp[data-k="tr"]');
    const n = D.DOM.filter(d => d.k === "la" || d.k === "tr").reduce((s, d) => s + d.q.length, 0);
    ok(new RegExp(`Commencer · ${n} questions`).test(await text(t.page, "#tpgo")), `bouton « Commencer · ${n} questions »`, await text(t.page, "#tpgo"));
    await t.page.click("#tpgo"); await t.page.waitForTimeout(300);
    { const vis = await visible(t.page), m = await text(t.page, "#qbox .qmeta"); ok(vis.split(",").filter(Boolean).join() === "quiz" && m.startsWith(`01/${n}`), `le quiz commence à 01/${n}`, vis + " · " + m) }
    ok(/à la carte/.test(await text(t.page, "#qlab")), "le côté du quiz indique « à la carte »");
    for (let k = 0; k < n; k++) { await t.page.locator("#qbox .opt").nth(k % 5).click(); await t.page.waitForTimeout(240) }
    const end = await text(t.page, "#qbox");
    ok(/Vos sujets : terminé/.test(end) && !(await t.page.$("#lvup")) && !!(await t.page.$('#qbox a[href="#sujets"]')), "fin : « Vos sujets : terminé », lien pour changer de sujets, pas de niveau suivant");
    const saved = await t.page.evaluate(() => JSON.parse(localStorage.getItem("b27")));
    ok(saved.M === 0 && JSON.stringify(saved.T) === JSON.stringify(D.DOM.filter(d => d.k === "tr" || d.k === "la").map(d => d.k)) && saved.v === 3, "enregistré : M = 0 et les sujets choisis", JSON.stringify({ M: saved.M, T: saved.T, v: saved.v }));
    const sc = await t.page.evaluate(() => B27.score(B27.C[0]).n), docd = D.DOM.filter(d => d.k === "la" || d.k === "tr").flatMap(d => d.q).filter(k => D.C[0].v[k] != null).length;
    ok(sc === docd, `le score ne compte que les questions des sujets choisis (${sc})`);
    const p2 = await t.page.context().newPage(); await p2.goto(BASE + "#comparer"); await p2.waitForTimeout(300);
    ok(/Mes sujets/.test(await p2.$eval('#lvl2 button[aria-pressed="true"]', e => e.innerText)), "après rechargement, le tableau comparatif reste sur « Mes sujets »");
    ok(t.errors.length === 0, "aucune erreur", t.errors.join(" | ")); await t.close();
  }

  await browser.close(); server.close();
  console.log(`\n${passes} réussis, ${fails} échec${fails > 1 ? "s" : ""}`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); server.close(); process.exit(1) });
