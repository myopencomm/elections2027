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
  const D = await probe.page.evaluate(() => ({ C: B27.C.map(c => ({ n: c.n, v: c.v })), Q: B27.Q.map(q => q.lv), off: B27.Q.map(q => !!q.off), VQ: B27.VQ.map(q => q.lv), DOM: B27.DOM.map(d => ({ k: d.k, q: d.q })) }));
  await probe.close();
  const nQ = D.Q.length, nV = D.VQ.length, lv1 = D.Q.map((l, k) => l === 1 && !D.off[k] ? k : -1).filter(k => k >= 0), on = D.Q.map((l, k) => D.off[k] ? -1 : k).filter(k => k >= 0);
  const mes = A => ({ b27: { v: 4, A: A.map(a => a === undefined ? "_" : a), W: Array(nQ).fill(1), M: 1, P: {} } });

  console.log("1. Chaque vue s'affiche sans erreur, sans réponse enregistrée");
  for (const h of ["", "#valeurs", "#vres", "#quiz", "#res", "#synth", "#bilan", "#comparer", "#votes", "#candidats", "#voter", "#dilemmes", "#methode", "#mentions-legales"]) {
    const t = await open(h), v = await visible(t.page);
    ok(t.errors.length === 0 && v.split(",").filter(Boolean).length >= 1, `vue ${h || "accueil"} (${v})`, t.errors.join(" | ")); await t.close();
  }
  { const t = await open("#res"); ok(/Pas encore de résultat/.test(await text(t.page, "#resbox")), "résultat mesures vide : « Pas encore de résultat »"); await t.close() }
  { const t = await open("#synth"); ok(/Il vous reste|Commencez/.test(await text(t.page, "#synthbox")), "bilan complet vide : renvoie vers les questionnaires"); await t.close() }
  { const few = on.filter(k => D.C.filter(c => c.v[k] != null).length < 5);
    ok(few.length === 0, "règle des 5 : chaque question a au moins 5 positions documentées", "questions " + few.join(", "));
    const all = D.DOM.flatMap(d => d.q).sort((a, b) => a - b);
    ok(JSON.stringify(all) === JSON.stringify(on), "chaque question du quiz appartient à un seul grand sujet (les questions retirées à aucun)", JSON.stringify(all)) }

  console.log("2. Réponses identiques à celles d'un candidat : il arrive premier, au maximum lissé");
  const X = D.C.reduce((a, c) => lv1.filter(k => c.v[k] != null).length > lv1.filter(k => a.v[k] != null).length ? c : a);
  {
    const A = Array(nQ).fill(null); lv1.forEach(k => { if (X.v[k] != null) A[k] = X.v[k] });
    // Score par grand sujet : maximum = (G + 0,5) / (G + 1), G = nombre de grands sujets comparés.
    const n = lv1.filter(k => X.v[k] != null).length, G = new Set(lv1.filter(k => X.v[k] != null).map(k => D.DOM.find(d => d.q.includes(k)).k)).size, expect = Math.round(100 * (G + 0.5) / (G + 1));
    const t = await open("#rescand", mes(A)), first = await text(t.page, ".podium .p1 .pn"), pct = await text(t.page, ".podium .p1 .step b");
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
    const t = await open("#rescand", mes(A)), names = await t.page.$$eval(".podium .pn", e => e.map(x => x.textContent));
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
    ok(!!(await t.page.$('#qbox a[href="#priorites"]')), "fin de niveau : lien vers les priorités");
    await t.page.click("#lvup"); await t.page.waitForTimeout(200);
    const meta = await text(t.page, "#qbox .qmeta"), n2 = on.filter(k => D.Q[k] <= 2).length;
    ok(meta.includes(`${lv1.length + 1}/${n2}`), `« 2 minutes de plus » ouvre la question ${lv1.length + 1}/${n2}`, meta);
    ok(t.errors.length === 0, "aucune erreur", t.errors.join(" | ")); await t.close();
    // Ancien format (avant le 9/12/2026) : questions jamais vues enregistrées null. Le niveau suivant doit quand même les poser.
    // Questions dont le sens a changé le 9/12/2026 (QCHG) : l'ancienne réponse est effacée et la question est reposée.
    const old = { b27: { A: D.Q.map((l, k) => l === 1 ? 1 : null), W: Array(nQ).fill(1), M: 1, P: {} } };
    const t2 = await open("#quiz", old), asked = [];
    for (let j = 0; j < 10 && await t2.page.$("#qbox .opt"); j++) { asked.push((await text(t2.page, "#qbox .qmeta")).replace(/^.*question /, "")); await t2.page.locator("#qbox .opt").first().click(); await t2.page.waitForTimeout(300) }
    ok(asked[0] === "Retraites" && asked.includes("Travail") && asked.includes("Peines planchers") && asked.includes("Défense européenne") && asked.includes("Pesticides"), "ancien format : les questions modifiées de la version courte sont reposées", asked.join(", "));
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
    // Niveau Complet après Approfondi : seules les questions sans réponse sont posées, aucune n'est reposée.
    const A4 = Array(nQ).fill(undefined); on.filter(k => D.Q[k] <= 2).forEach(k => A4[k] = 1);
    const t4 = await open("#quiz", { b27: { ...mes(A4).b27, M: 2 } });
    await t4.page.click("#lvup"); await t4.page.waitForTimeout(200);
    const seen = [], n3 = on.filter(k => D.Q[k] === 3).length;
    for (let j = 0; j < 40 && await t4.page.$("#qbox .opt"); j++) { seen.push(await text(t4.page, "#qbox .qmeta")); await t4.page.locator("#qbox .opt").nth(j % 5).click(); await t4.page.waitForTimeout(260) }
    const n4 = on.length;
    ok(seen.length === n3 && seen.every((m, j) => m.startsWith(`${n4 - n3 + j + 1}/${n4}`)), `niveau Complet : ${n3} nouvelles questions, numérotées à la suite, aucune reposée`, seen.join(" | "));
    ok(/Questionnaire terminé/.test(await text(t4.page, "#qbox")), "puis l'écran de fin"); await t4.close();
  }

  console.log("7. Bilan complet : moyenne des deux scores, profil avant les noms");
  {
    const A = Array(nQ).fill(null); lv1.forEach((k, j) => A[k] = [2, -1, 1, -2, 0][j % 5]);
    const VA = Array(nV).fill(null); D.VQ.forEach((l, k) => { if (l === 1) VA[k] = [1, 2, -1, 0, -2][k % 5] });
    const st = { ...mes(A), b27v: { A: VA, M: 1 } };
    const t = await open("#scand", st);
    const rows = await t.page.$$eval("#synthbox .why li", e => e.map(x => x.innerText.replace(/\s+/g, " ")));
    const pcts = await t.page.$$eval("#synthbox .podium .step b", e => e.map(x => parseInt(x.textContent)));
    const good = rows.length === 3 && rows.every((r, k) => { const m = r.match(/Valeurs (\d+) % · mesures (\d+) %/); return m && Math.round((+m[1] + +m[2]) / 2) === pcts[k] });
    ok(good, "chaque score = moyenne arrondie des deux", JSON.stringify({ rows, pcts }));
    ok(/pas indépendants/.test(await text(t.page, "#synthbox")), "le bilan explique que les deux scores ne sont pas indépendants");
    await t.close();
    const t2 = await open("#vres", st), box = await t2.page.$eval("#vresbox", e => e.innerHTML);
    ok(box.indexOf("plead") > -1 && box.indexOf("plead") < box.indexOf("podium"), "résultat valeurs : la phrase de profil vient avant le podium");
    ok(!(await t2.page.$eval("#vcand", e => e.open)) && await t2.page.$eval("#vresdeep", e => e.hidden), "résultat valeurs : les candidat·e·s restent cachés tant qu'on ne les demande pas");
    await t2.page.click("#vcand summary"); await t2.page.waitForTimeout(100);
    ok(await t2.page.$eval("#vcand", e => e.open) && !(await t2.page.$eval("#vresdeep", e => e.hidden)), "un clic les affiche (podium et détail)");
    await t2.close();
    const t3 = await open("#res", st);
    ok(/Votre bilan sur les mesures/.test(await text(t3.page, "#resbox h2")) && !(await t3.page.$eval("#rescand", e => e.open)), "résultat mesures : bilan personnel d'abord, candidats sur demande");
    await t3.close();
    const t4 = await open("#synth", st);
    ok(!(await t4.page.$eval("#scand", e => e.open)) && /Votre bilan/.test(await text(t4.page, "#synthbox h2")), "bilan complet : bilan personnel d'abord, top 3 sur demande");
    await t4.close();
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
    await t.page.click("#vbox a.btn"); await t.page.click("#vresbox .next a.btn"); await t.page.waitForTimeout(150);
    ok(/vos priorités/.test(await text(t.page, "#pribox .lab")), "après les valeurs : l'étape des priorités");
    await t.page.click("#pribox .next a.btn");
    for (let k = 0; k < nQ; k++) { const o = await t.page.$("#qbox .opt"); if (!o) break; await t.page.locator("#qbox .opt").nth((k * 2) % 5).click(); await t.page.waitForTimeout(240) }
    await t.page.click("#qbox a.btn"); await t.page.click("#rescand summary"); await t.page.click("#rescand .next a.btn"); await t.page.waitForTimeout(300);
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
    ok(saved.M === 0 && JSON.stringify(saved.T) === JSON.stringify(D.DOM.filter(d => d.k === "tr" || d.k === "la").map(d => d.k)) && saved.v === 4, "enregistré : M = 0 et les sujets choisis", JSON.stringify({ M: saved.M, T: saved.T, v: saved.v }));
    const sc = await t.page.evaluate(() => B27.score(B27.C[0]).n), docd = D.DOM.filter(d => d.k === "la" || d.k === "tr").flatMap(d => d.q).filter(k => D.C[0].v[k] != null).length;
    ok(sc === docd, `le score ne compte que les questions des sujets choisis (${sc})`);
    const p2 = await t.page.context().newPage(); await p2.goto(BASE + "#comparer"); await p2.waitForTimeout(300);
    ok(/Mes sujets/.test(await p2.$eval('#lvl2 button[aria-pressed="true"]', e => e.innerText)), "après rechargement, le tableau comparatif reste sur « Mes sujets »");
    ok(t.errors.length === 0, "aucune erreur", t.errors.join(" | ")); await t.close();
  }

  console.log("11. Priorités : des points à répartir, avant les mesures");
  {
    const t = await open("#priorites", mes(Array(nQ).fill(undefined)));
    ok(/0\s*point à répartir/.test(await text(t.page, ".pbud")), "au départ : tous les sujets « Normal », 0 point à répartir", await text(t.page, ".pbud"));
    const la = D.DOM.find(d => d.k === "la").q, before = await t.page.evaluate(() => B27.SUB().length);
    await t.page.click('#pribox [data-d="la"][data-x="2"]', { force: true });
    ok(/Plus de point/.test(await text(t.page, ".pmsg")) && await t.page.evaluate(() => !JSON.parse(localStorage.getItem("b27")||"{}").P?.la), "impossible de rendre un sujet prioritaire sans en rendre un autre secondaire");
    await t.page.click('#pribox [data-d="lo"][data-x="0"]'); await t.page.click('#pribox [data-d="la"][data-x="2"]');
    const saved = await t.page.evaluate(() => JSON.parse(localStorage.getItem("b27")).P), sub = await t.page.evaluate(() => B27.SUB());
    ok(saved.la === 2 && saved.lo === 0 && /0\s*point/.test(await text(t.page, ".pbud")), "Logement secondaire, Laïcité prioritaire : enregistré", JSON.stringify(saved));
    ok(la.every(k => sub.includes(k)) && sub.length === before + la.filter(k => D.Q[k] > 1).length, "toutes les questions du sujet prioritaire s'ajoutent au questionnaire", `${before} → ${sub.length}`);
    await t.page.click("#pribox .next a.btn"); await t.page.waitForTimeout(200);
    ok(/vos priorités \(laïcité et religions\)|Vos priorités \(laïcité et religions\)/i.test(await text(t.page, "#qnote")), "le quiz rappelle les priorités", await text(t.page, "#qnote"));
    ok(t.errors.length === 0, "aucune erreur", t.errors.join(" | ")); await t.close();
    // Ancien format : « secondaire » = 0,5 devient 0 point
    const t2 = await open("#priorites", { b27: { ...mes(Array(nQ).fill(undefined)).b27, P: { tr: 0.5, ec: 2 } } });
    ok(await t2.page.$eval('#pribox [data-d="tr"][data-x="0"]', e => e.getAttribute("aria-pressed") === "true") && await t2.page.$eval('#pribox [data-d="ec"][data-x="2"]', e => e.getAttribute("aria-pressed") === "true"), "ancien format : secondaire (0,5) lu comme 0 point, prioritaire gardé");
    await t2.close();
  }

  console.log("12. Quiz valeurs : affirmations remplacées le 11/12/2026");
  {
    const VA = Array(nV).fill(1);
    const t = await open("#valeurs", { b27v: { A: VA, M: 2 } });
    const left = await t.page.evaluate(() => JSON.parse(localStorage.getItem("b27v") || "null"));
    const meta = await text(t.page, "#vbox .qmeta");
    ok(meta.startsWith("15/"), "ancien format : les affirmations remplacées sont reposées (première : 15)", meta);
    ok(t.errors.length === 0, "aucune erreur", t.errors.join(" | ")); await t.close();
  }

  console.log("13. Transition : la question suivante arrive vierge (aucune réponse mise en avant)");
  {
    // Le survol est forcé sur la réponse placée là où l'on vient de cliquer (comme le fait un iPhone, où il reste collé sous le doigt).
    const hoverTest = async (p, ctx) => {
      const cdp = await ctx.newCDPSession(p); await cdp.send("DOM.enable"); await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument"), { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "#qbox .opt" });
      await cdp.send("CSS.forcePseudoState", { nodeId: nodeIds[4], forcedPseudoClasses: ["hover"] }); await p.waitForTimeout(300);
      return p.$$eval("#qbox .opt", e => e.map(x => getComputedStyle(x).borderColor + (x.classList.contains("on") ? " on" : "")));
    };
    const t = await open("#quiz", mes(Array(nQ).fill(undefined))), ctx1 = t.page.context();
    await t.page.locator("#qbox .opt").nth(4).click(); await t.page.waitForTimeout(600);
    const b1 = await hoverTest(t.page, ctx1);
    ok((await text(t.page, "#qbox .qmeta")).startsWith("02/") && new Set(b1).size === 1 && !b1.some(x => x.endsWith(" on")), "souris immobile : la réponse sous la souris n'est pas surlignée sur la question suivante", b1.join(" | "));
    await t.page.locator("#qbox .opt").nth(0).hover(); await t.page.waitForTimeout(100);
    ok(new Set(await hoverTest(t.page, ctx1)).size === 2, "dès que la souris bouge, le survol revient");
    await t.close();
    const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } }), p = await ctx.newPage();
    await p.goto(BASE + "#quiz"); await p.waitForTimeout(300);
    await p.locator("#qbox .opt").nth(4).tap(); await p.waitForTimeout(600);
    const b2 = await hoverTest(p, ctx);
    ok(new Set(b2).size === 1 && !b2.some(x => x.endsWith(" on")), "écran tactile : aucun effet de survol, la question suivante est vierge", b2.join(" | "));
    await ctx.close();
  }

  console.log("14. Recherche par thème dans le comparatif");
  {
    const t = await open("#comparer"), p = t.page, rows = () => p.$$eval("#ctab .qrow .rowbtn>b, #ctab .xrow td:first-child>b", e => e.map(x => x.textContent));
    const nAll = (await rows()).length;
    for (const [q, want, first] of [["retraites", ["Retraites", "Capitalisation"], 1], ["Impots", ["Impôts", "Héritage"], 1], ["IA", ["Intelligence artificielle"]], ["réseaux sociaux", ["Réseaux sociaux"], 1], ["  écologie ", ["Pesticides", "Éoliennes", "Voitures thermiques"]], ["les médecins", ["Santé"], 1], ["loyer", ["Loyers"], 1]]) {
      await p.fill("#thq", q); const r = await rows();
      ok(want.every(w => r.includes(w)) && r.length < nAll && (!first || r[0] === want[0]), `« ${q} » trouve ${want.join(", ")}`, r.join(", "));
    }
    await p.fill("#thq", "ia"); ok((await rows()).every(x => ["Intelligence artificielle", "Reconnaissance faciale"].includes(x)), "« ia » ne trouve pas les mots qui contiennent seulement ces lettres", (await rows()).join(", "));
    await p.fill("#thq", "glyphosate"); ok((await rows()).includes("Pesticides"), "mot précis : la mesure est trouvée");
    await p.click("#selall"); await p.fill("#thq", "uniforme"); ok(/page retirée de son site/.test(await text(p, "#ctab")), "page retirée par un candidat : signalée dans le tableau");
    await p.fill("#thq", "zzzz"); ok((await rows()).length === 0 && /Aucun sujet/.test(await text(p, "#divinfo")), "aucun résultat : un message l'explique");
    await p.fill("#thq", "<img src=x onerror=window.X=1>"); ok(await p.evaluate(() => !window.X), "texte tapé jamais interprété comme du code");
    await p.fill("#thq", ""); ok((await rows()).length === nAll, "recherche vidée : tout le tableau revient");
    await p.click("#thsug button >> text=Logement"); ok((await rows()).includes("Loyers") && await p.inputValue("#thq") === "Logement", "un thème proposé lance la recherche");
    const bad = await p.evaluate(() => B27.XT.flatMap(o => Object.entries(o.p).filter(([n, s]) => !B27.C.some(c => c.n === n) || !/^https:/.test(s[1])).map(([n]) => o.id + " " + n)));
    ok(!bad.length, "thèmes hors quiz : chaque position a un candidat du quiz et un lien", bad.join(", "));
    const miss = await p.evaluate(() => B27.Q.map((q, k) => !q.off && !B27.KW[k] ? k : -1).filter(k => k >= 0));
    ok(!miss.length, "chaque question a des mots-clés de recherche", miss.join(", "));
    ok(!t.errors.length, "aucune erreur", t.errors.join(" | ")); await t.close();
  }

  console.log("15. Questions à échelle : retraites, défense européenne, temps de travail");
  {
    const A = Array(nQ).fill(undefined); lv1.forEach(k => A[k] = 1);
    const t = await open("#quiz", { b27: { ...mes(A).b27, v: 3 } }), p = t.page, asked = [];
    for (let j = 0; j < 6 && await p.$("#qbox .opt"); j++) { asked.push((await text(p, "#qbox .qmeta")).replace(/^.*question /, "") + ":" + await p.$$eval("#qbox .opt", o => o.length)); if (j === 0) ok(/62 ans et 9 mois/.test(await text(p, "#qbox .opts")) && !/d'accord/.test(await text(p, "#qbox .opts")), "les réponses sont des positions, pas « d'accord »"); await p.locator("#qbox .opt").nth(2).click(); await p.waitForTimeout(300) }
    ok(asked.join() === "Retraites:5,Défense européenne:5,Travail:5", "réponses de la version 3 : seules ces 3 questions sont reposées", asked.join());
    await p.evaluate(() => location.hash = "#res"); await p.waitForTimeout(200);
    const mine = await text(p, "#resbox .mine");
    ok(/Votre choix Retraites : âge actuel/i.test(mine) && !/Sans avis ou passé/i.test(mine), "« comme aujourd'hui » est un choix, pas une absence d'avis", mine);
    const lab = await p.evaluate(() => { const c = n => B27.C.find(c => c.n === n); return [B27.PC(c("Gabriel Attal"), 0), B27.PC(c("David Lisnard"), 5), B27.PC(c("Raphaël Glucksmann"), 7)] });
    ok(lab.join() === "Hors échelle,Non documenté,35 h", "libellés : hors échelle, non documenté, position", lab.join());
    await p.evaluate(() => location.hash = "#comparer"); await p.click("#selall"); await p.fill("#thq", "retraites"); await p.click('.rowbtn[data-k="0"]');
    ok(/Gabriel Attal \(hors échelle\)/.test(await text(p, "#ctab .det")), "le détail donne la source d'une position hors échelle");
    ok(!t.errors.length, "aucune erreur", t.errors.join(" | ")); await t.close();
  }

  console.log("16. Dilemmes (essai)");
  {
    const t = await open("#dilemmes"), p = t.page, body = [];
    const R = await p.evaluate(() => ({ n: B27.DL.length, f: B27.DL.filter(d => d.f).length, per: B27.DX.map(x => B27.DL.filter(d => d.a === x.k).length), names: B27.C.flatMap(c => [c.n.split(" ").slice(-1)[0], c.p]), min: B27.DX.every((x, k) => B27.C.every(c => (B27.dC(c)[k] == null) === (x.from.filter(([j]) => c.v[j] != null).length < 3))), off: B27.DX.flatMap(x => x.from).some(([j]) => B27.Q[j].off) }));
    ok(R.n === 12 && R.f === 6 && R.per.every(n => n === 2), "12 dilemmes, 2 par axe, ordre des options équilibré (6 / 6)", JSON.stringify(R));
    ok(R.min && !R.off, "moins de 3 mesures documentées sur un axe : aucune position");
    await p.click("#dfl");
    for (let k = 0; k < 12; k++) { body.push(await text(p, "#dbox")); await p.locator("#dbox .opt").nth([0, 4, 1, 3][k % 4]).click(); await p.waitForTimeout(260) }
    ok(!R.names.some(n => body.join(" ").includes(n)), "aucun nom de candidat ni de parti dans les questions");
    ok(/Votre profil/.test(await text(p, "#dres h2")) && !(await p.$eval("#dcand", e => e.open)), "profil d'abord, candidats seulement sur demande");
    ok(/signalé 1 dilemme : n° 1/.test(await text(p, "#dres")), "un signalement apparaît à la fin");
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("b27d")).A), want = await p.evaluate(() => B27.DL.map((d, k) => ([0, 4, 1, 3][k % 4] - 2) * (d.f ? -1 : 1)));
    ok(JSON.stringify(saved) === JSON.stringify(want), "réponses enregistrées dans le sens de l'axe, quel que soit l'ordre affiché", JSON.stringify(saved));
    await p.click("#dcand > summary"); await p.waitForTimeout(100);
    ok(!/\d\s?%/.test(await text(p, "#dres")) && !(await p.$("#dres .podium")), "pas de pourcentage ni de podium");
    await p.click('#dres [data-p="ec"]'); await p.click('#dres [data-p="pl"]');
    ok(await p.$eval('#dres [data-p="de"]', b => b.disabled) && await p.$eval("#dcand", e => e.open), "2 priorités au plus, le lien reste ouvert");
    const own = await p.evaluate(() => B27.C.filter(c => B27.dC(c).filter(v => v != null).length >= 3).filter(c => !B27.dNear(B27.dC(c)).near.some(r => r.c.n === c.n)).map(c => c.n));
    ok(!own.length, "le profil exact d'un candidat le place parmi ses proches", own.join(", "));
    ok(!t.reqs.some(r => r.method() !== "GET" || !r.url().startsWith(BASE)) && !t.errors.length, "rien n'est envoyé, aucune erreur", t.errors.join(" | "));
    ok(await p.evaluate(() => !localStorage.getItem("b27") || JSON.parse(localStorage.getItem("b27")).A.every(a => a === "_")), "les réponses aux autres questionnaires ne changent pas");
    await t.close();
  }

  await browser.close(); server.close();
  console.log(`\n${passes} réussis, ${fails} échec${fails > 1 ? "s" : ""}`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); server.close(); process.exit(1) });
