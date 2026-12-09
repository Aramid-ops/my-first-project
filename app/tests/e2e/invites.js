// Բրաուզերային թեստ՝ SPEC §84 (հրավերներ). Հաշիվներ՝ t-inv-owner (խանութ + պահեստ), t-inv-worker, t-inv-acc
// Գործարկում. node tests/e2e/invites.js <նկարների պանակ> <worker-ի P- կոդ>   (կայքը՝ localhost:8100)
const { chromium } = require('playwright');
const [S, P] = process.argv.slice(2);
const BASE = 'http://localhost:8100/my-first-project';
const ok = (n, c) => { console.log(`${c ? '✅' : '❌'} ${n}`); if (!c) process.exitCode = 1; };
const vis = (p, t, o = {}) => p.getByText(t, o).filter({ visible: true }).first();
const errs = [];
async function login(b, email) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const a = await ctx.newPage();
  a.on('pageerror', (e) => errs.push(e.message)); a.on('dialog', (d) => d.accept());
  await a.goto(BASE + '/'); await a.waitForTimeout(2500);
  await a.getByLabel('Էլ. փոստ').fill(email);
  await a.getByRole('textbox', { name: 'Գաղտնաբառ' }).fill('Test-12345x');
  await a.getByText('Մուտք', { exact: true }).click();
  await a.waitForTimeout(6000);
  return a;
}
const codeIn = async (p) => (await vis(p, /Հրավերի կոդ՝/).innerText()).match(/\d{6}/)?.[0];
(async () => {
  const b = await chromium.launch();
  // 1. Տնօրեն. պահեստի աշխատող՝ կոդ, կրկին՝ նույն կոդը, ուղարկել P- կոդով
  const o = await login(b, 't-inv-owner@demo.matakarar.com');
  ok('2. ⇄ երևում է (խանութ + պահեստ)', (await o.getByLabel('Փոխել տեղը').count()) > 0);
  await o.goto(BASE + '/business'); await o.waitForTimeout(4000);
  await o.getByText('Հրավիրել աշխատող', { exact: true }).nth(1).click(); await o.waitForTimeout(3500);
  const c1 = await codeIn(o);
  await o.getByText('Հրավիրել աշխատող', { exact: true }).nth(1).click(); await o.waitForTimeout(3500);
  const c2 = await codeIn(o);
  ok(`5. կրկին «Հրավիրել»՝ նույն կոդը (${c1})`, !!c1 && c1 === c2);
  await o.getByLabel('Մարդու կոդ').filter({ visible: true }).first().fill(P);
  await o.getByLabel('📨 Ուղարկել').filter({ visible: true }).first().click(); await o.waitForTimeout(3000);
  ok('3. ուղարկված է P- կոդով', (await o.getByText(/Ուղարկված է՝ Թեստ Աշխատող/).count()) > 0);
  await o.reload(); await o.waitForTimeout(4500);
  ok('8. ⏳ Սպասում է', (await o.getByText('⏳ Սպասում է').count()) > 0);
  // հաշվետարի կոդը՝ հղումով ստուգելու համար
  await o.getByText('Հրավիրել', { exact: true }).first().click(); await o.waitForTimeout(3500);
  const acc = (await o.getByText(/Հրավերի կոդ՝/).allInnerTexts()).map((t) => t.match(/\d{6}/)?.[0]).find((x) => x && x !== c1);
  ok(`հաշվետարի կոդ (${acc})`, !!acc);
  await o.screenshot({ path: S + '/inv-owner.png', fullPage: true });

  // 2. Աշխատող. «📨 Հրավերներ» → Ընդունել → բացվում է պահեստը
  const w = await login(b, 't-inv-worker@demo.matakarar.com');
  ok('3. 📨 քարտը երևում է', (await w.getByText('📨 ՀՐԱՎԵՐ').count()) > 0 && (await w.getByText(/Թեստ Պահեստ Հրավեր/).count()) > 0);
  await w.screenshot({ path: S + '/inv-worker-card.png', fullPage: true });
  await vis(w, '✓ Ընդունել').click(); await w.waitForTimeout(7000);
  ok('1. ընդունելուց հետո՝ պահեստի էջը', /\/shop/.test(w.url()));
  await w.screenshot({ path: S + '/inv-worker-home.png', fullPage: true });
  // 7. «🔑 Կոդ»՝ սխալ կոդ → կարմիր սխալ
  await w.goto(BASE + '/work'); await w.waitForTimeout(3000);
  await w.getByLabel('Կոդ', { exact: true }).fill('12345');
  ok('4. 5 թիվ՝ «6 թիվ է»', (await w.getByText('Հրավերի կոդը 6 թիվ է').count()) > 0);
  await w.getByLabel('Կոդ', { exact: true }).fill('999999');
  await vis(w, 'Միանալ', { exact: true }).click(); await w.waitForTimeout(2500);
  ok('4. սխալ կոդ → կարմիր սխալ', (await w.getByText(/⚠ Կոդը սխալ է կամ արդեն օգտագործված/).count()) > 0);
  await w.getByLabel('Կոդ', { exact: true }).fill(P);
  await w.waitForTimeout(2500);
  ok('7. P- կոդ → մարդը գտնվում է', (await w.getByText(P).count()) > 0);

  // 3. Տնօրեն. ✓ Միացավ; ⇄ → պահեստ
  await o.goto(BASE + '/business'); await o.waitForTimeout(4500);
  ok('8. ✓ Միացավ', (await o.getByText('✓ Միացավ').count()) > 0);
  await o.goto(BASE + '/shop'); await o.waitForTimeout(4000);
  await o.getByLabel('Փոխել տեղը').first().click(); await o.waitForTimeout(800);
  await vis(o, 'Թեստ Պահեստ Հրավեր').click(); await o.waitForTimeout(6000);
  ok('2. ⇄ անցավ պահեստ', (await o.getByText('📦 Թեստ Պահեստ Հրավեր').count()) > 0);
  await o.getByLabel('Փոխել տեղը').first().click(); await o.waitForTimeout(800);
  await o.screenshot({ path: S + '/inv-switch.png' });

  // 4. Հղում. մուտք չգործած → գրանցում կոդով; մուտք գործած → միանում է
  const n = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await n.goto(BASE + '/join?code=' + acc); await n.waitForTimeout(5000);
  ok('6. նորը → գրանցում, կոդը լրացված', /\/signup/.test(n.url()) && (await n.locator(`input[value="${acc}"]`).count()) > 0);
  const h = await login(b, 't-inv-acc@demo.matakarar.com');
  await h.goto(BASE + '/join?code=' + acc); await h.waitForTimeout(4000);
  ok('6. մուտք գործածը միանում է հղումով', (await h.getByText(/Դուք միացաք՝ .*հաշվետար/).count()) > 0);
  await h.screenshot({ path: S + '/inv-join.png' });
  await h.waitForTimeout(3000);
  ok('6. → «Իմ բիզնեսը»', /\/business/.test(h.url()));
  ok('JS սխալ չկա', errs.length === 0);
  if (errs.length) console.log(errs.slice(0, 5));
  await b.close();
})();
