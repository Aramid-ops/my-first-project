// Միավորների պատճառների անունները (նույնը, ինչ հավելվածում)
export const pointLabel: Record<string, string> = {
  start: 'Սկզբնական (գրանցվելիս)', shop_order: '🏪 Սպառող՝ առաքված պատվեր', shop_payment: '🏪 Սպառող՝ վճարում', shop_late_day: '🏪 Սպառող՝ վճարման ուշացում (օրը)',
  manager_order: '👔 Մենեջեր՝ առաքված պատվեր', manager_new_shop: '👔 Մենեջեր՝ նոր սպառող', up: '👍 Լավ գնահատական', down: '👎 Վատ գնահատական',
  shield_item: '✓ Վահանի ցանկի ամեն կետ', accept_order: '👔 «Ընդունել» պատվերը', packed: '📦 Հավաքված է', invoice: '🧾 Ֆակտուրա', payment_confirm: '💳 Վճարման հաստատում',
  stock_count: '📋 Գույքագրում', return_received: '↩️ Վերադարձի ընդունում', driver_delivered: '🚗 Վարորդ՝ առաքված', crew_done: '🚶 Առաքում՝ բարձել / ստուգել', shop_received: '🏪 Սպառող՝ «📥 Ստացա»',
};

export const reasonLabel: Record<string, string> = { ...pointLabel, shield: '✓ Ցանկի կետ', admin: '🛡 Ադմին', brought: '📥 Բերած դիրք', reset: '↺ ՀՎՀՀ փոխվեց՝ զրոյից' };
export const adStatus: Record<string, string> = { active: 'Գործում է', done: 'Ավարտված', blocked: 'Արգելափակված' };

export const adMoveLabel: Record<string, string> = { topup: '💳 Լիցքավորում (հայտով)', admin: '🛡 Ադմին', ad: '📣 Գովազդ', star: '⭐ Առաջադրում', activation: '✓ Ակտիվացում' };
