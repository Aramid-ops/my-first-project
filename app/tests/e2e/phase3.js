// Բրաուզերային թեստ՝ SPEC §45 (Փուլ 3). 👍/👎, լևել և վահանի ցանկ, ❤ թուղթ → ադմին → ❤ էջ, բողոք արտիկուլով, ադմին՝ կոդով որոնում
// Գործարկում. node tests/e2e/phase3.js <scratchpad> <q.py>  (կայքը՝ localhost:8100/my-first-project)
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const [S, Q] = process.argv.slice(2);
const BASE = 'http://localhost:8100/my-first-project';
const sql = (q) => { fs.writeFileSync(S + '/q.sql', q); return execSync(`python3 ${Q} ${S}/q.sql`).toString().trim(); };
const ok = (name, cond) => { console.log(`${cond ? '✅' : '❌'} ${name}`); if (!cond) process.exitCode = 1; };
async function login(b, email, dark) {
  const m = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, colorScheme: dark ? 'dark' : 'light' });
  m.errs = []; m.on('pageerror', (e) => m.errs.push(e.message));
  if (dark) await m.addInitScript(() => localStorage.setItem('matakarar.theme', 'dark'));
  await m.goto(BASE + '/'); await m.waitForTimeout(2500);
  await m.getByLabel('Էլ. փոստ').fill(email);
  await m.getByRole('textbox', { name: 'Գաղտնաբառ' }).fill('Test-12345x');
  await m.getByText('Մուտք', { exact: true }).click();
  await m.waitForURL((u) => !/my-first-project\/?$/.test(u.pathname), { timeout: 25000 }).catch(() => {}); await m.waitForTimeout(3000);
  return m;
}
const go = async (m, path) => { await m.evaluate((p) => window.history.pushState({}, '', p), BASE + path); await m.goto(BASE + path); await m.waitForTimeout(3500); };
(async () => {
  const order = sql(`select o.id from orders o join shops s on s.id = o.shop_id where s.name = 'Թեստ խանութ' and o.status = 'delivered' limit 1`);
  const b = await chromium.launch();
  // 1. Խանութ. 👍 մենեջերին, Ես էջում՝ լևել և ցանկ (մուգ թեմա)
  const s = await login(b, 't-shop@demo.matakarar.com', true);
  await go(s, `/shop/order/${order}`);
  ok('խանութ՝ «Գնահատեք» քարտ', (await s.getByText('Գնահատեք').count()) === 1);
  await s.getByLabel('Լավ').first().click(); await s.waitForTimeout(2500);
  ok('👍 պահված', (await s.getByText('👍 Լավ').count()) === 1);
  ok('մենեջերի միավոր 1045', sql(`select points from scores where kind = 'user' and id = (select id from auth.users where email = 't-man@demo.matakarar.com')`) === '1045');
  await go(s, '/shop/profile');
  ok('Ես՝ Լևել 1 և ցանկ', (await s.getByText('📈 Լևել 1').count()) === 1 && (await s.getByText(/Ստացեք «Ստուգված» նշանը/).count()) === 1);
  await s.screenshot({ path: S + '/p3-shop-profile-dark.png' });
  // 2. ❤ էջ՝ բողոք արտիկուլով
  await go(s, '/healthy');
  await s.getByText(/Բողոք որակից/).click();
  await s.getByLabel('Արտիկուլ').fill('TQ0001');
  await s.getByLabel('Պատճառ').fill('Թեստ բողոք');
  await s.getByText('Ուղարկել', { exact: true }).click(); await s.waitForTimeout(2500);
  ok('բողոքն ուղարկված', (await s.getByText(/Բողոքն ուղարկված է/).count()) === 1);
  ok('խանութ՝ JS սխալ չկա', s.errs.length === 0 || (console.log(s.errs), false));
  // 3. Ֆիրմա. ապրանքի տողում ❤ (թուղթը՝ SQL-ով, ֆայլ ընտրելը բրաուզերում չենք ստուգում)
  const f = await login(b, 't-boss@demo.matakarar.com', false);
  await go(f, '/firm/products');
  ok('ապրանքի տողում ❤ ներբեռնել', (await f.getByText(/Առողջ սնունդ՝ ներբեռնել/).count()) === 1);
  sql(`insert into health_certs (product_id, firm_id, photo_url) select id, firm_id, 'https://example.com/t.jpg' from products where sku = 'TQ0001'`);
  await go(f, '/account');
  ok('ղեկավար՝ ֆիրմայի լևել', (await f.getByText(/📈 Լևել/).count()) === 1);
  // 4. Ադմին. հաստատել թուղթը, տեսնել բողոքը, գտնել խանութը կոդով
  await go(f, '/platform');
  await f.getByText(/Թղթեր, բողոքներ/).click(); await f.waitForTimeout(2000);
  ok('ադմին՝ բողոքը երևում է', (await f.getByText('«Թեստ բողոք»').count()) === 1);
  await f.getByText('Հաստատել ❤').click(); await f.waitForTimeout(2500);
  ok('❤ հաստատված', sql(`select is_healthy(id) from products where sku = 'TQ0001'`) === 'True');
  await f.screenshot({ path: S + '/p3-admin-heart.png', fullPage: true });
  await f.getByText('👤 Մարդիկ').click();
  await f.getByLabel('Կոդ').fill(sql(`select code from shops where name = 'Թեստ խանութ'`));
  await f.getByText('Գտնել', { exact: true }).click(); await f.waitForTimeout(2500);
  ok('ադմին՝ խանութը գտնվեց', (await f.getByText(/Լևել 1 · 1010 միավոր · 👍/).count()) === 0 && (await f.getByText(/Լևել 1 ·/).count()) >= 1);
  await f.getByText('⚙️ Միավորներ').click(); await f.waitForTimeout(1500);
  ok('ադմին՝ կարգավորումներ', (await f.getByText('Պահել լևելները').count()) === 1);
  await f.screenshot({ path: S + '/p3-admin-settings.png' });
  await go(f, '/healthy');
  ok('❤ էջում՝ Թեստ Կաթ', (await f.getByText(/Թեստ Կաթ/).count()) === 1);
  ok('ֆիրմա՝ JS սխալ չկա', f.errs.length === 0 || (console.log(f.errs), false));
  await b.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
