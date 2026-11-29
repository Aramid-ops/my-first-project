// Բրաուզերային թեստ՝ SPEC §33 (բաժիններ, տարածքներ, թույլտվությունների էջ). Հաշիվներ՝ fixture.sh (t-boss, t-man, t-acc)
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
  const b = await chromium.launch();
  const a = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errs = []; a.on('pageerror', (e) => errs.push(e.message)); a.on('dialog', (d) => d.accept());
  await a.goto(BASE + '/'); await a.waitForTimeout(2500);
  await a.getByLabel('Էլ. փոստ').fill('t-boss@demo.matakarar.com');
  await a.getByRole('textbox', { name: 'Գաղտնաբառ' }).fill('Test-12345x');
  await a.getByText('Մուտք', { exact: true }).click();
  await a.waitForURL((u) => !/my-first-project\/?$/.test(u.pathname), { timeout: 25000 }).catch(() => {}); await a.waitForTimeout(2500);
  ok('«Խմբեր» ներդիրը չկա', (await a.getByText('Խմբեր', { exact: true }).count()) === 0);
  // Բաժիններ
  await vis(a, 'Աշխատողներ', { exact: true }).click(); await a.waitForTimeout(1000);
  ok('բաժինը ցուցակում է', (await a.getByText(/^Հաշվապահություն · 1/).count()) === 1);
  await a.getByLabel('Անվանափոխել՝ Հաշվապահություն').click();
  await a.getByLabel('Բաժնի անունը').fill('Հաշվապահություն և ֆինանսներ');
  await vis(a, 'Պահել', { exact: true }).click(); await a.waitForTimeout(2500);
  ok('անվանափոխվեց (աշխատողն էլ)', sql(`select department from employees where name = 'Թեստ Հաշվապահ' and firm_id = ${F}`).includes('Հաշվապահություն և ֆինանսներ'));
  await a.getByLabel('➕ Նոր բաժին').fill('պահեստ'); await vis(a, 'Ավելացնել', { exact: true }).click(); await a.waitForTimeout(2000);
  await a.getByLabel('➕ Նոր բաժին').fill('ՊԱՀԵՍՏ'); await vis(a, 'Ավելացնել', { exact: true }).click(); await a.waitForTimeout(1500);
  ok('կրկնօրինակ բաժին չի բացվում', (await a.getByText('Այդ բաժինը արդեն կա').count()) === 1);
  await vis(a, /Թեստ Հաշվապահ · փոխել բաժինը/).click(); await a.waitForTimeout(500);
  await vis(a, 'Պահեստ', { exact: true }).click(); await a.waitForTimeout(2500);
  ok('աշխատողի բաժինը փոխվեց', sql(`select department from employees where name = 'Թեստ Հաշվապահ' and firm_id = ${F}`).includes('Պահեստ'));
  await a.screenshot({ path: S + '/t-departments.png', fullPage: true });
  // Տարածքներ
  await vis(a, 'Խանութներ', { exact: true }).click(); await a.waitForTimeout(1000);
  await vis(a, /^Ավան · 1 խանութ/).click(); await a.waitForTimeout(500);
  await vis(a, 'Թեստ Մենեջեր', { exact: true }).click(); await a.waitForTimeout(2500);
  ok('Ավանը՝ Թեստ Մենեջերին', sql(`select districts from employees where name = 'Թեստ Մենեջեր' and firm_id = ${F}`).includes('Ավան'));
  await a.screenshot({ path: S + '/t-territories.png', fullPage: true });
  // Թույլտվություններ
  await vis(a, 'Աշխատողներ', { exact: true }).click(); await a.waitForTimeout(800);
  await vis(a, /Թույլտվություններ \(ում/).click(); await a.waitForTimeout(2000);
  ok('մարդիկ՝ իրենց խմբի տակ', (await a.getByText('👔 Մենեջերներ').count()) === 1 && (await a.getByText('Պահեստ բաժին').count()) === 1);
  await vis(a, 'Թեստ Հաշվապահ', { exact: true }).click(); await a.waitForTimeout(800);
  ok('«ժառանգված»-ի փոխարեն պարզ գրություն', (await a.getByText('ժառանգված').count()) === 0 && (await a.getByText(/ինչպես բոլոր ներքին աշխատողները/).count()) >= 1);
  await a.getByLabel('⛔ Սև ցուցակ').click(); await a.waitForTimeout(2000);
  ok('նշված է միայն նրա համար', (await a.getByText(/✋ նշված է միայն նրա համար/).count()) === 1);
  await a.screenshot({ path: S + '/t-perms.png', fullPage: true });
  ok('JS սխալ չկա', errs.length === 0 || (console.log(errs), false));
  await b.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
