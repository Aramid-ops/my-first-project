// Բրաուզերային թեստ՝ SPEC §73 (📣 գովազդ). Հաշիվներ՝ t-adfirm (ակտիվացված ֆիրմա + սպասող լիցքավորում 20 000), t-adshop, t-adplat (հարթակի ադմին)
const { chromium } = require('playwright');
const S = process.argv[2];
const BASE = 'http://localhost:8099/my-first-project';
const ok = (n, c) => { console.log(`${c ? '✅' : '❌'} ${n}`); if (!c) process.exitCode = 1; };
const vis = (p, t, o = {}) => p.getByText(t, o).filter({ visible: true }).first();
async function login(b, email) {
  const a = await b.newPage({ viewport: { width: 390, height: 844 } });
  a.on('pageerror', (e) => console.log('PAGEERR', e.message)); a.on('dialog', (d) => d.accept());
  await a.goto(BASE + '/'); await a.waitForTimeout(2500);
  await a.getByLabel('Էլ. փոստ').fill(email);
  await a.getByRole('textbox', { name: 'Գաղտնաբառ' }).fill('Test-12345x');
  await a.getByText('Մուտք', { exact: true }).click();
  await a.waitForTimeout(5000);
  return a;
}
(async () => {
  const b = await chromium.launch();
  // ղեկավար
  const a = await login(b, 't-adfirm@demo.matakarar.com');
  await a.goto(BASE + '/firm/ads'); await a.waitForTimeout(4000);
  ok('լիցքավորումը՝ սպասում', (await a.getByText(/ստուգում ենք փոխանցումը/).count()) === 1);
  ok('արդեն միացված', (await a.getByText(/Միացված է մինչև/).count()) === 1);
  await a.screenshot({ path: S + '/ads-firm.png', fullPage: true });
  // խանութ՝ առաջինը ցանկում
  const c = await login(b, 't-adshop@demo.matakarar.com');
  await c.goto(BASE + '/shop/suppliers'); await c.waitForTimeout(5000);
  const names = await c.locator('text=/^(Թեստ Գովազդ Ֆիրմա|Կաթնաշխարհ|Հացատուն)$/').allInnerTexts();
  console.log('order:', names.slice(0, 4));
  ok('գովազդվողը՝ չգովազդվողներից առաջ', names[0] === 'Թեստ Գովազդ Ֆիրմա');
  ok('«Գովազդ» նշան չկա', (await c.getByText('Գովազդ', { exact: true }).count()) === 0);
  // հարթակի ադմին՝ հաստատել լիցքավորումը
  const p = await login(b, 't-adplat@demo.matakarar.com');
  await p.goto(BASE + '/platform'); await p.waitForTimeout(4000);
  await vis(p, /^Ֆիրմաներ/).click(); await p.waitForTimeout(1000);
  ok('ադմինը տեսնում է լիցքավորումը', (await p.getByText(/Գովազդի լիցքավորում/).count()) >= 1);
  await vis(p, '✓ Հաստատել', { exact: true }).click(); await p.waitForTimeout(3000);
  await vis(p, /^⚙️ Կարգավորումներ/).click(); await p.waitForTimeout(1500);
  ok('կարգավորումներում՝ ակտիվացում', (await p.getByText('Ակտիվացում (մեկ անգամ)').count()) === 1);
  await p.screenshot({ path: S + '/ads-platform.png', fullPage: true });
  await a.reload(); await a.waitForTimeout(4000);
  ok('բալանս 45 000', (await a.getByText(/45[\s ,.]?000/).count()) > 0);
  await a.screenshot({ path: S + '/ads-firm2.png', fullPage: true });
  await b.close();
})();
