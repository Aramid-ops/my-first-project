// Նույն «կմախքը», ինչ բազայում (supabase/migrations/0006_search_and_sku.sql → search_skeleton).
// Հայերեն / ռուսերեն / լատինատառ → մեկ պարզեցված լատինատառ ձև։
// Եթե փոխում ես այստեղ, փոխիր նաև SQL-ում (և հակառակը)։

const pairs: [string, string][] = [
  // հայերեն երկտառեր
  ['ու', 'u'],
  ['և', 'ev'],
];

const armSingle: Record<string, string> = {
  ա: 'a', բ: 'b', գ: 'g', դ: 'd', ե: 'e', զ: 'z', է: 'e', ը: 'e', թ: 't', ի: 'i', լ: 'l', կ: 'k', հ: 'h',
  մ: 'm', յ: 'y', ն: 'n', ո: 'o', պ: 'p', ռ: 'r', ս: 's', վ: 'v', տ: 't', ր: 'r', փ: 'p', ք: 'k', օ: 'o', ֆ: 'f',
  ժ: 'zh', խ: 'kh', ծ: 'ts', ձ: 'dz', ղ: 'gh', ճ: 'ch', շ: 'sh', չ: 'ch', ջ: 'j', ց: 'ts',
};

const rus: Record<string, string> = {
  ж: 'zh', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ю: 'yu', я: 'ya', ё: 'e',
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n',
  о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', ы: 'y', э: 'e', ъ: '', ь: '',
};

const fold: [string, string][] = [
  ['zh', 'j'],
  ['kh', 'x'],
  ['gh', 'x'],
  ['ch', 'c'],
  ['sh', 's'],
  ['ts', 'c'],
  ['dz', 'z'],
  ['ou', 'u'],
];

export function searchSkeleton(input: string): string {
  let s = (input ?? '').toLowerCase();
  for (const [a, b] of pairs) s = s.split(a).join(b);
  s = Array.from(s)
    .map((ch) => armSingle[ch] ?? ch)
    .join('');
  s = Array.from(s)
    .map((ch) => (ch in rus ? rus[ch] : ch))
    .join('');
  for (const [a, b] of fold) s = s.split(a).join(b);
  s = s.replace(/q/g, 'k').replace(/w/g, 'v').replace(/y/g, 'i').replace(/h/g, '');
  return s.replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Համընկնո՞ւմ է արդյոք տեքստը որոնման հետ (սկզբից կամ ցանկացած բառի մեջ) */
export function matches(text: string, query: string): boolean {
  const q = searchSkeleton(query);
  if (!q) return true;
  return searchSkeleton(text).includes(q);
}

/** Համընկնում բառի սկզբից (անունների համար՝ «աթ» → «Աթենք», բայց ոչ «Կաթնաշխարհ») */
export function startsWithWord(text: string, query: string): boolean {
  const q = searchSkeleton(query);
  if (!q) return true;
  const t = searchSkeleton(text);
  return t.startsWith(q) || t.includes(` ${q}`);
}

/** Երկու բառի տարբերությունը (քանի տառ փոխել, ավելացնել կամ ջնջել) */
function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** §107. Խելացի համընկնում (կատեգորիաներ, անուններ). բառի սկզբով, բառի մասով կամ 1–2 տառի սխալով («ավտոպայեստ» → «Ավտոպահեստամասեր») */
export function fuzzyMatch(text: string, query: string): boolean {
  const q = searchSkeleton(query).replace(/ /g, '');
  if (!q) return true;
  const t = searchSkeleton(text);
  if (t.replace(/ /g, '').includes(q)) return true;
  const allowed = q.length >= 7 ? 2 : q.length >= 4 ? 1 : 0;
  return !!allowed && t.split(' ').some((w) => distance(q, w.slice(0, q.length)) <= allowed || distance(q, w) <= allowed);
}
