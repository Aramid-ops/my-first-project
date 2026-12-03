// Բրաուզերային թեստ՝ SPEC §47 (Փուլ 5). խանութ ⚠️ Խնդիր × 2 → մենեջեր ↩️ Վերադարձ + 🔄 Հաջորդ պատվերին → վարորդ «✓ Վերցրի» → պարտքը նվազեց
// Գործարկում. node tests/e2e/phase5.js <scratchpad> <order_id>  (տվյալները՝ «Թեստ …», պատվեր 10 × 500 ֏, առաքված այսօր)
const { chromium } = require('playwright');
const [S, ORDER] = process.argv.slice(2);
const BASE = 'http://localhost:8100/my-first-project';
const ok = (name, cond) => { console.log(`${cond ? '✅' : '❌'} ${name}`); if (!cond) process.exitCode = 1; };
async function login(b, email, dark) {
  const m = await b.newPage({ viewport: { width: 390, height: 844 }, colorScheme: dark ? 'dark' : 'light' });
  m.errs = []; m.on('pageerror', (e) => m.errs.push(e.message));
  if (dark) await m.addInitScript(() => localStorage.setItem('matakarar.theme', 'dark'));
  await m.goto(BASE + '/'); await m.waitForTimeout(2500);
  await m.getByLabel('Էլ. փոստ').fill(email);
  await m.getByRole('textbox', { name: 'Գաղտնաբառ' }).fill('Test-12345x');
  await m.getByText('Մուտք', { exact: true }).click();
  await m.waitForURL((u) => !/my-first-project\/?$/.test(u.pathname), { timeout: 25000 }).catch(() => {}); await m.waitForTimeout(3500);
  return m;
}
const vis = (m, t) => m.locator(`text=${t} >> visible=true`);
const tap = async (m, t) => { await vis(m, `"${t}"`).first().click(); await m.waitForTimeout(2200); };
(async () => {
  const b = await chromium.launch();
  const s = await login(b, 't-shop@demo.matakarar.com', false);
  await s.goto(`${BASE}/shop/order/${ORDER}`); await s.waitForTimeout(3500);
  ok('ժամկետի նշում', (await vis(s, '/կարող եք նշել մինչև/').count()) === 1);
  for (const q of ['3', '2']) {
    await tap(s, 'Խնդիր');
    await s.locator('input[aria-label="Քանակ"] >> visible=true').fill(q);
    await tap(s, 'Ուղարկել մենեջերին և վարորդին');
  }
  ok('2 խնդիր՝ սպասում է', (await vis(s, '/Սպասում է մատակարարին/').count()) === 2);
  const m = await login(b, 't-man@demo.matakarar.com', true);
  await vis(m, '/Խնդիրներ/').first().click(); await m.waitForTimeout(2000);
  await tap(m, '↩️ Վերադարձ');
  await tap(m, '🚗 Թեստ Վարորդ');
  await tap(m, '↩️ Ընդունել վերադարձը');
  await tap(m, '🔄 Հաջորդ պատվերին');
  ok('մենեջեր՝ վիճակները', (await vis(m, '/վարորդը կվերցնի/').count()) === 1 && (await vis(m, '/հաջորդ պատվերով/').count()) === 1);
  await m.screenshot({ path: S + '/p5-manager-dark.png', fullPage: true });
  ok('մենեջեր՝ JS սխալ չկա', m.errs.length === 0 || (console.log(m.errs), false));
  const d = await login(b, 't-drv@demo.matakarar.com', false);
  ok('վարորդ՝ վերցնելու բան կա', (await vis(d, '/Վերցնել վերադարձ · 1/').count()) === 1);
  await tap(d, '✓ Վերցրի');
  ok('վարորդ՝ պարտքը նվազեց', (await vis(d, '/պարտքը նվազեց/').count()) === 1);
  ok('վարորդ՝ JS սխալ չկա', d.errs.length === 0 || (console.log(d.errs), false));
  await s.goto(`${BASE}/`); await s.waitForTimeout(3000);
  await s.goto(`${BASE}/shop/order/${ORDER}`); await s.waitForTimeout(3500);
  ok('խանութ՝ վերցված և հաջորդ պատվերով', (await vis(s, '/Վերադարձը վերցված է/').count()) === 1 && (await vis(s, '/Կբերեն հաջորդ պատվերով/').count()) === 1);
  await s.screenshot({ path: S + '/p5-shop.png', fullPage: true });
  ok('խանութ՝ JS սխալ չկա', s.errs.length === 0 || (console.log(s.errs), false));
  await b.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
