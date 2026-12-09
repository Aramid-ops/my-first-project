// Բրաուզերային թեստ՝ SPEC §90 (նոր ադմին, համակարգիչ) և §89 (AI Հետախույզ)
// Գործարկում. node tests/e2e/admin.js <նկարների պանակ> [հասցե]. Հաշիվներ՝ t-admin@ (platform_admins) և t-ai@ (ֆիրմայի տեր)
const { chromium } = require('playwright');
const S = process.argv[2], URL = process.argv[3] || 'http://localhost:8100/my-first-project/';
const ok = (name, cond) => { console.log(`${cond ? '✅' : '❌'} ${name}`); if (!cond) process.exitCode = 1; };
async function login(b, email, viewport) {
  const p = await b.newPage({ viewport, deviceScaleFactor: 1 });
  p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto(URL); await p.waitForTimeout(2500);
  await p.getByLabel('Էլ. փոստ').fill(email);
  await p.getByRole('textbox', { name: 'Գաղտնաբառ' }).fill('Test-12345x');
  await p.getByText('Մուտք', { exact: true }).click(); await p.waitForTimeout(5000);
  return p;
}
const menu = async (p, t) => { await p.getByRole('menuitem', { name: t }).click(); await p.waitForTimeout(2500); };
(async () => {
  const b = await chromium.launch();
  // §90. Ադմին՝ համակարգչում
  const a = await login(b, 't-admin@demo.matakarar.com', { width: 1440, height: 900 });
  ok('ադմինը բացվում է /platform-ում', a.url().includes('/platform'));
  ok('ձախ մենյու (համակարգիչ)', (await a.getByRole('menuitem').count()) === 12);
  ok('📊 Ընդհանուր՝ շրջանառություն և մարդիկ', (await a.getByText('Շրջանառություն', { exact: true }).count()) === 1 && (await a.getByText('Գրանցված մարդիկ').count()) === 1);
  ok('📊 օրական գրաֆիկ', (await a.getByText('Շրջանառությունը ըստ օրերի').count()) === 1);
  await a.screenshot({ path: S + '/a1-overview.png' });
  await menu(a, '👥 Մարդիկ');
  await a.getByLabel(/Որոնել՝ անուն/).fill('t-ai@'); await a.waitForTimeout(2500);
  ok('👥 որոնում՝ t-ai@ գտնվեց', (await a.getByText('t-ai@demo.matakarar.com').count()) === 1);
  ok('👥 դերը՝ ֆիրմա · տնօրեն', (await a.getByText('ֆիրմա · տնօրեն').count()) === 1);
  await a.getByRole('button', { name: '⛔ Արգելափակել' }).click(); await a.getByText('Այո', { exact: true }).click(); await a.waitForTimeout(2500);
  ok('⛔ արգելափակվեց', (await a.getByText(/արգելափակված/).count()) >= 1 && (await a.getByRole('button', { name: '✓ Բացել' }).count()) === 1);
  await a.screenshot({ path: S + '/a2-users.png' });
  // արգելափակվածը չի կարող մտնել
  const blocked = await login(b, 't-ai@demo.matakarar.com', { width: 390, height: 844 });
  ok('⛔ արգելափակվածը չի մտնում', !(await blocked.getByText('Հետախույզ', { exact: false }).count()) && blocked.url().endsWith('/my-first-project/'));
  await blocked.close();
  await a.getByRole('button', { name: '✓ Բացել' }).click(); await a.getByText('Այո', { exact: true }).click(); await a.waitForTimeout(2500);
  ok('✓ բացվեց', (await a.getByRole('button', { name: '⛔ Արգելափակել' }).count()) === 1);
  await menu(a, '🏭 Ֆիրմաներ');
  ok('🏭 ֆիրմաների աղյուսակ', (await a.getByText('ՀՎՀՀ', { exact: true }).count()) === 1);
  await menu(a, '🏪 Խանութներ');
  ok('🏪 խանութների աղյուսակ', (await a.getByText('Ցուցակում', { exact: true }).count()) === 1);
  await menu(a, '📦 Պատվերներ');
  ok('📦 պատվերներ', (await a.getByText('Վերջին 300 պատվերը').count()) === 1);
  await menu(a, '📜 Մատյան');
  ok('📜 մատյանում՝ արգելափակումը անունով', (await a.getByText('⛔ Արգելափակել է').count()) >= 1 && (await a.getByText('Թեստ AI Տեր').count()) >= 1);
  await a.screenshot({ path: S + '/a3-log.png' });
  await menu(a, '🪪 Վարորդների ստուգում');
  ok('հին հերթերը տեղում են', (await a.getByText(/վարորդ չկա|Հաստատել/).count()) >= 1);
  ok('ադմինում JS սխալ չկա', a.errs.length === 0);
  if (a.errs.length) console.log(a.errs);
  // հեռախոսում՝ չիպեր
  const m = await login(b, 't-admin@demo.matakarar.com', { width: 390, height: 844 });
  ok('հեռախոսում՝ առանց ձախ մենյուի', (await m.getByRole('menuitem').count()) === 0 && (await m.getByText('👥 Մարդիկ').count()) >= 1);
  await m.screenshot({ path: S + '/a4-mobile.png' });
  await m.close();

  // §89. AI Հետախույզ (բանալին դեռ չկա → «շուտով»)
  const f = await login(b, 't-ai@demo.matakarar.com', { width: 390, height: 844 });
  await f.goto(URL + 'firm/shops'); await f.waitForTimeout(3500);
  ok('🕵️ AI Հետախույզ կոճակը', (await f.getByRole('button', { name: '🕵️ AI Հետախույզ' }).count()) === 1);
  await f.getByRole('button', { name: '🕵️ AI Հետախույզ' }).click(); await f.waitForTimeout(2500);
  await f.getByLabel('AI Հետախույզի խնդիրը').fill('ձու');
  await f.getByRole('button', { name: '🕵️ Գտնել' }).click(); await f.waitForTimeout(5000);
  ok('AI՝ «շուտով» (բանալին դեռ չկա)', (await f.getByText(/շուտով կաշխատի/).count()) === 1);
  await f.screenshot({ path: S + '/a5-ai.png' });
  ok('AI էջում JS սխալ չկա', f.errs.length === 0);
  await b.close();
})();
