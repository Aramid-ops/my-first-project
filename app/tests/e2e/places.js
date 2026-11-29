// Բրաուզերային թեստ՝ SPEC §35 (📍 պահեստ՝ GPS / հասցեով, գրասենյակ [Երևան]/[Մարզ], պայմանների «Պահել», գծի ընտրություն, «Ավելանում է»)
// Հասցեի ծառայությունը (OpenStreetMap) թեստում փոխարինված է պատրաստի պատասխանով. Հաշիվներ՝ fixture.sh
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const [S, SQ] = process.argv.slice(2);
const BASE = 'http://localhost:8100/my-first-project';
const sql = (q) => { fs.writeFileSync(S + '/q.sql', q); const out = execSync(`bash ${SQ} -f ${S}/q.sql`).toString(); if (!out.includes('HTTP 201')) throw new Error('SQL: ' + out); return out; };
const ok = (name, cond) => { console.log(`${cond ? '✅' : '❌'} ${name}`); if (!cond) process.exitCode = 1; };
const vis = (p, t, o = {}) => p.getByText(t, o).filter({ visible: true }).first();
const F = `(select id from firms where name = 'Թեստ Ֆիրմա')`;
(async () => {
  sql(`update firms set base_lat = null, base_lng = null, base_address = null where id = ${F};`);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, geolocation: { latitude: 40.2101, longitude: 44.5302 }, permissions: ['geolocation'] });
  await ctx.route(/nominatim\.openstreetmap\.org\/search/, (r) => r.fulfill({ json: [{ lat: '40.1811', lon: '44.5136', display_name: 'Իսահակյան փողոց, 5, Կենտրոն, Երևան, 0009, Հայաստան' }] }));
  await ctx.route(/nominatim\.openstreetmap\.org\/reverse/, (r) => r.fulfill({ json: { display_name: 'Ավան, Երևան, 0062, Հայաստան' } }));
  const a = await ctx.newPage();
  const errs = []; a.on('pageerror', (e) => errs.push(e.message));
  await a.goto(BASE + '/'); await a.waitForTimeout(2500);
  await a.getByLabel('Էլ. փոստ').fill('t-boss@demo.matakarar.com');
  await a.getByRole('textbox', { name: 'Գաղտնաբառ' }).fill('Test-12345x');
  await a.getByText('Մուտք', { exact: true }).click();
  await a.waitForURL((u) => !/my-first-project\/?$/.test(u.pathname), { timeout: 25000 }).catch(() => {}); await a.waitForTimeout(2500);
  ok('8. հիշեցում «📍 Նշեք պահեստի տեղը»', (await a.getByText('📍 Նշեք պահեստի տեղը').count()) === 1);
  await vis(a, '📍 Նշեք պահեստի տեղը').click(); await a.waitForTimeout(1200);
  ok('7. «📍 Պահեստ» բաժինը', (await a.getByText('📍 Պահեստ (որտեղից են գնում ապրանքները)').count()) === 1);
  ok('7. «Գրասենյակի հասցե» առանձին', (await a.getByText('Գրասենյակի հասցե').count()) === 1);
  // GPS
  await vis(a, '📍 Ես հիմա պահեստում եմ').click(); await a.waitForTimeout(3500);
  ok('9. հաստատում «✓ Պահեստի տեղը թարմացվեց»', (await a.getByText(/✓ Պահեստի տեղը թարմացվեց/).count()) === 1);
  ok('9. GPS-ով պահվեց (հասցեով)', sql(`select base_address from firms where id = ${F}`).includes('Ավան, Երևան'));
  // Հասցեով
  await a.getByLabel('🔎 Գտնել հասցեով').fill('Իսահակյան 5');
  await vis(a, 'Գտնել', { exact: true }).click(); await a.waitForTimeout(1500);
  await vis(a, /Իսահակյան փողոց, 5, Կենտրոն/).click(); await a.waitForTimeout(3000);
  ok('7. հասցեով պահվեց', sql(`select base_lat, base_address from firms where id = ${F}`).includes('40.1811'));
  ok('7. «Բացել քարտեզում» հղում', (await a.getByText(/Բացել քարտեզում/).count()) === 1);
  // Գրասենյակ [Երևան]/[Մարզ]
  await vis(a, 'Մարզ', { exact: true }).click(); await a.waitForTimeout(400);
  // «Մալաթիա-Սեբաստիա»-ն մնում է միայն առաքման տարածքում (1 անգամ), գրասենյակում՝ մարզերը
  ok('6. «Մարզ» ընտրելիս՝ միայն մարզերը', (await a.getByText('Կոտայք', { exact: true }).filter({ visible: true }).count()) >= 1 && (await a.getByText('Մալաթիա-Սեբաստիա', { exact: true }).filter({ visible: true }).count()) === 1);
  await a.screenshot({ path: S + '/p-warehouse.png', fullPage: true });
  // Խանութի քարտ. պայմաններ և գիծ
  await vis(a, 'Խանութներ', { exact: true }).click(); await a.waitForTimeout(1000);
  await vis(a, 'Թեստ խանութ').click(); await a.waitForTimeout(2000);
  ok('4. «Պահել պայմանները» չի երևում, երբ ոչինչ չի փոխվել', (await a.getByText('Պահել պայմանները').count()) === 0 && (await a.getByText(/✓ Զեղչ 0%/).count()) === 1);
  await a.getByLabel('Զեղչ, %').fill('5'); await a.waitForTimeout(300);
  ok('4. փոխելիս երևում է', (await a.getByText('Պահել պայմանները').count()) === 1);
  await vis(a, 'Պահել պայմանները').click();
  await a.getByText(/✓ Զեղչ 5%/).waitFor({ timeout: 15000 }).catch(() => {});
  ok('4. պահվեց և ամփոփումը թարմացավ', (await a.getByText(/✓ Զեղչ 5%/).count()) === 1);
  ok('5. «Գիծ չկա (առաքում՝ ցանկացած օր)»', (await a.getByText('Գիծ չկա (առաքում՝ ցանկացած օր)').count()) === 1);
  ok('5. ընտրված գծի օրերը', (await a.getByText(/✓ Թեստ գիծ · երկ, հնգ/).count()) === 1);
  await a.screenshot({ path: S + '/p-shopcard.png', fullPage: true });
  // Ապրանք. «Ավելանում է»
  await a.goto(BASE + '/firm/products'); await a.waitForTimeout(2500);
  await vis(a, 'Թեստ ձու', { exact: true }).click(); await a.waitForTimeout(1000);
  ok('1. «Ավելանում է՝ քանի-քանի» + օրինակ', (await a.getByText('Ավելանում է՝ քանի-քանի').count()) === 1 && (await a.getByText(/Խանութը կպատվիրի՝ 10, 20, 30/).count()) === 1);
  ok('JS սխալ չկա', errs.length === 0 || (console.log(errs), false));
  await b.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
