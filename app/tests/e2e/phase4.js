// Բրաուզերային թեստ՝ SPEC §46 (Փուլ 4). «🏢 Իմ բիզնեսը» → պահեստ + 2-րդ խանութ → մուտք դրսից → ներքին պատվեր → «✓ Տվեցի»
// → գույքագրում → հաշվետարը (հրավերի կոդով) փակում է։ Գործարկում. node tests/e2e/phase4.js <scratchpad> <q.py>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const [S, Q] = process.argv.slice(2);
const BASE = 'http://localhost:8100/my-first-project';
const sql = (q) => { fs.writeFileSync(S + '/q.sql', q); return execSync(`python3 ${Q} ${S}/q.sql`).toString().trim(); };
const ok = (name, cond) => { console.log(`${cond ? '✅' : '❌'} ${name}`); if (!cond) process.exitCode = 1; };
async function login(b, email, dark) {
  const m = await b.newPage({ viewport: { width: 390, height: 844 }, colorScheme: dark ? 'dark' : 'light' });
  m.errs = []; m.on('pageerror', (e) => m.errs.push(e.message));
  if (dark) await m.addInitScript(() => localStorage.setItem('matakarar.theme', 'dark'));
  await m.goto(BASE + '/'); await m.waitForTimeout(2500);
  await m.getByLabel('Էլ. փոստ').fill(email);
  await m.getByRole('textbox', { name: 'Գաղտնաբառ' }).fill('Test-12345x');
  await m.getByText('Մուտք', { exact: true }).click();
  await m.waitForURL((u) => !/my-first-project\/?$/.test(u.pathname), { timeout: 25000 }).catch(() => {}); await m.waitForTimeout(3000);
  return m;
}
const go = async (m, path) => { await m.goto(BASE + path); await m.waitForTimeout(3500); };
const tap = async (m, text) => { await m.locator(`text="${text}" >> visible=true`).first().click(); await m.waitForTimeout(2000); };
(async () => {
  const b = await chromium.launch();
  const s = await login(b, 't-shop@demo.matakarar.com', false);
  ok('մեկ խանութ՝ բիզնեսի սալիկ չկա', (await s.getByText('Մուտքեր, թափոն').count()) === 0);
  await go(s, '/shop/profile');
  await tap(s, '🏢 Իմ բիզնեսը ›');
  await tap(s, '🏢 Միացնել');
  await tap(s, '+ Պահեստ');
  await s.locator('input[aria-label="Պահեստի անուն"] >> visible=true').fill('Թեստ պահեստ');
  await tap(s, 'Ավելացնել');
  await tap(s, '+ Ավելացնել խանութ');
  await s.locator('input[aria-label="Խանութի անուն"] >> visible=true').fill('Թեստ խանութ 2');
  await tap(s, 'Ավելացնել');
  ok('պահեստ և 2 խանութ', (await s.getByText(/📦 Թեստ պահեստ · W-/).count()) === 1 && (await s.getByText(/🏪 Թեստ խանութ 2/).count()) === 1);
  await tap(s, '🔗 Հրավիրել');
  const code = sql(`select invite_code from business_staff where role = 'accountant' and user_id is null and business_id = (select business_id from shops where name = 'Թեստ պահեստ')`);
  ok('հրավերի կոդ (6 նիշ)', /^\d{6}$/.test(code));
  await s.screenshot({ path: S + '/p4-business.png', fullPage: true });
  const wh = sql(`select id from shops where name = 'Թեստ պահեստ'`);
  await go(s, `/place/${wh}`);
  await tap(s, '➕ Մուտք դրսից');
  await s.getByLabel('Ապրանք').fill('Թեստ Կարտոֆիլ');
  await s.getByLabel('Քանակ', { exact: true }).fill('100');
  await s.getByLabel('Միավոր').fill('կգ');
  await s.getByLabel('Գին').fill('200');
  await tap(s, '✓ Մուտք');
  ok('մուտքը գրանցված', (await s.getByText('+100 կգ').count()) === 1);
  // 2-րդ խանութը. բացել → պատվիրել պահեստից
  await go(s, '/business');
  await tap(s, 'Բացել →');
  await s.waitForTimeout(4000);
  ok('2-րդ խանութը բաց է', (await s.getByText('Մուտքեր, թափոն').count()) >= 1 && (await s.getByText(/Թեստ խանութ 2/).count()) >= 1);
  await tap(s, 'Մուտքեր, թափոն');
  await tap(s, '📦 Պատվիրել պահեստից');
  await s.getByLabel('Քանակ՝ Թեստ Կարտոֆիլ').fill('30');
  await tap(s, '📦 Ուղարկել պահեստին');
  ok('ներքին պատվերը ուղարկված', (await s.getByText(/Ուղարկված է պահեստին/).count()) === 1);
  await go(s, `/place/${wh}`);
  await s.getByLabel('Տալ՝ Թեստ Կարտոֆիլ').fill('25');
  await tap(s, '✓ Տվեցի');
  await tap(s, '📦 Մնացորդ');
  ok('պահեստի մնացորդ՝ 75', (await s.getByText('75 կգ').count()) === 1);
  // գույքագրում (առաջինը՝ սկզբնակետ)
  await tap(s, '📋 Գույքագրում');
  await tap(s, '📋 Նոր գույքագրում');
  await s.getByLabel('Փաստացի՝ Թեստ Կարտոֆիլ').fill('74');
  await tap(s, '💾 Պահպանել');
  ok('պահպանված, տնօրենը չի փակում, եթե հաշվետար կա՝ դեռ կարող է', (await s.getByText(/Պահպանված է/).count()) === 1);
  ok('տնօրեն՝ JS սխալ չկա', s.errs.length === 0 || (console.log(s.errs), false));
  // հաշվետար. կոդով միանում է → տեսնում է պահեստը → փակում գույքագրումը (մուգ թեմա)
  const a = await login(b, 't-acc@demo.matakarar.com', true);
  await tap(a, '🔑 Կոդ');
  await a.getByLabel('Կոդ', { exact: true }).fill(code);
  await tap(a, 'Ընդունել');
  await a.waitForTimeout(3000);
  await go(a, '/');
  ok('հաշվետարի գլխավոր՝ Իմ բիզնեսը', (await a.getByText('🏢 Իմ բիզնեսը').count()) === 1 && (await a.getByText(/🧮 Հաշվետար/).count()) >= 1);
  await go(a, `/place/${wh}`);
  await tap(a, '📋 Գույքագրում');
  await a.getByText(/Սպասում է հաշվետարին/).first().click(); await a.waitForTimeout(3000);
  await tap(a, '✓ Փակել');
  ok('հաշվետարը փակեց', sql(`select status from stock_counts where place_id = '${wh}' order by created_at desc limit 1`) === 'closed');
  await a.screenshot({ path: S + '/p4-count-dark.png', fullPage: true });
  ok('հաշվետար՝ JS սխալ չկա', a.errs.length === 0 || (console.log(a.errs), false));
  await b.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
