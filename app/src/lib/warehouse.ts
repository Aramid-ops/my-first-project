// Պահեստի կատեգորիաները (SPEC §81). նույնը, ինչ բազայում՝ _wh_categories_ok
// ամեն մեկին՝ ապրանքի կատեգորիաները (lib/categories.ts), որ առաջարկենք ճիշտ պահեստը
export const WH_CATS: { key: string; emoji: string; products: string[] }[] = [
  { key: 'Բանջարեղեն-միրգ', emoji: '🥬', products: ['Մրգեր և բանջարեղեն'] },
  { key: 'Մսամթերք', emoji: '🥩', products: ['Միս և երշիկեղեն', 'Ձուկ'] },
  { key: 'Կաթնամթերք', emoji: '🧀', products: ['Կաթնամթերք', 'Ձու'] },
  { key: 'Տնտեսական', emoji: '🧴', products: ['Տնտեսական ապրանքներ', 'Ավտոապրանքներ'] },
  { key: 'Ըմպելիք', emoji: '🥤', products: ['Ըմպելիքներ', 'Ալկոհոլ', 'Սուրճ և թեյ'] },
  { key: 'Չոր ապրանք', emoji: '🌾', products: ['Ձավարեղեն և մակարոն', 'Պահածոներ', 'Ձեթ, համեմունք, սոուս', 'Հացաբուլկեղեն', 'Խմորեղեն և քաղցրավենիք'] },
  { key: 'Սառեցված', emoji: '❄️', products: ['Սառեցված մթերք'] },
  { key: 'Ընդհանուր', emoji: '📦', products: [] },
];

export type WhPlace = { id: string; name: string; categories?: string[] };

/** «🥩 Մսամթերք · ❄️ Սառեցված» */
export function whCatsLabel(cats: string[] | undefined): string {
  return (cats ?? []).map((c) => `${WH_CATS.find((w) => w.key === c)?.emoji ?? '📦'} ${c}`).join(' · ');
}

/** քանի ապրանքի կատեգորիա է համապատասխանում պահեստին */
export function whScore(w: WhPlace, productCats: string[]): number {
  return (w.categories ?? []).reduce((n, c) => n + productCats.filter((p) => WH_CATS.find((x) => x.key === c)?.products.includes(p)).length, 0);
}

const general = (w: WhPlace) => !w.categories?.length || w.categories.includes('Ընդհանուր');

/** Մատակարարի ապրանքների կատեգորիաներով՝ ամենահարմար պահեստը. չկա՝ «Ընդհանուր» (կամ առանց կատեգորիայի), ապա առաջինը */
export function suggestWarehouse<T extends WhPlace>(warehouses: T[], productCats: string[]): T | undefined {
  const score = (w: T) => whScore(w, productCats);
  const best = [...warehouses].sort((a, b) => score(b) - score(a))[0];
  if (best && score(best) > 0) return best;
  return warehouses.find(general) ?? warehouses[0];
}
