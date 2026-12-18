import { tRec } from './i18n';
// Տվյալների մոդել՝ ըստ docs/SPEC.md (§2–§7)։ Նույն կառուցվածքն է supabase/migrations-ում։

export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7; // 1 = երկուշաբթի

export interface Firm {
  id: string;
  /** §117. «📋 Իմ ապրանքները». N օր մուտք չի եղել → կարմիր */
  staleDays?: number;
  /** §120, §176. ղեկավարը փակել է (warehouse_new_product, warehouse_undo, warehouse_count) */
  closed?: string[];
  /** §120. ադմինը ժամանակավոր փակել է */
  suspendedUntil?: string;
  name: string;
  code?: string; // F-12345
  /** Լոգո չլինելու դեպքում՝ գունավոր տառ */
  logoUrl?: string;
  color: { bg: string; fg: string };
  category: string;
  /** Ֆիրմայի բազա (պահեստ)՝ կանգառները մոտիկից հեռու շարելու համար */
  baseLat?: number;
  /** Պահեստի հասցեն (տեքստ) */
  baseAddress?: string;
  baseLng?: number;
  /** Վճարովի «առաջարկվող» տեղը՝ մինչև այս օրը */
  minOrderAmount?: number;
  /** 'unclaimed' = ֆիրման ինքը դեռ չի գրանցվել, աշխատում են նրա մենեջերները */
  status?: 'active' | 'unclaimed';
  /** Մեր մասին (կարճ), կոնտակտ և իրավաբանական տվյալներ՝ «Բոլոր մատակարարները» էջի համար */
  description?: string;
  phone?: string;
  address?: string;
  legalName?: string;
  taxId?: string;
  /** Ակտիվացված է բանկային փոխանցմամբ */
  verified?: boolean;
  /** Ճյուղը միացել է այլ ֆիրմայի (§64). գնորդները այլևս չեն տեսնում */
  archived?: boolean;
  /** Ինչ է մատակարարում (կատեգորիաներ) և որտեղ է առաքում (Ամբողջ Երևան / թաղամասեր / մարզեր) */
  categories?: string[];
  serviceAreas?: string[];
  district?: string;
  verificationCode?: string;
  verificationPaidAt?: string;
}

export type EmployeeRole = 'admin' | 'manager' | 'staff' | 'driver';

export interface Employee {
  id: string;
  firmId: string;
  name: string;
  role: EmployeeRole;
  /** Ազատ անվանում, որ ֆիրման ինքն է դնում («Առաքման բաժին», «Պահեստ») */
  department?: string;
  /** Մենեջերի համար՝ ում է լռելյայն փոխանցում պատվերները */
  defaultForwardToId?: string;
  phone?: string;
  /** Մենեջերի թաղամասերը (գնորդները այնտեղից գալիս են նրան) */
  districts?: string[];
  /** Հաստատում է «գումարը ստացվել է» (նշում է ղեկավարը) */
  canConfirmPayments?: boolean;
  active?: boolean;
  pending?: boolean; // մենեջերի հայտ, սպասում է ղեկավարի հաստատմանը
  /** Գրանցվել է հավելվածում (ոչ միայն հրավիրված) */
  hasAccount?: boolean;
}

export interface Shop {
  id: string;
  name: string;
  code?: string; // S-12345
  kind?: string; // Խանութ, Սրճարան, Ռեստորան…
  taxId: string; // ՀՎՀՀ
  city: string;
  district: string;
  address: string;
  phone?: string;
  lat?: number;
  lng?: number;
  /** §131. հասցեն ստուգված է առաքմամբ */
  addrCheckedAt?: string;
  /** §131. վարորդը իջեցրեց այսքան մ հեռու (⚠️, մինչև գնորդը որոշի) */
  addrOffM?: number;
  legalName?: string;
  email?: string;
  contactPerson?: string;
  logoUrl?: string;
  /** «🏢 Իմ բիզնեսը» (SPEC §46) */
  businessId?: string;
  isWarehouse?: boolean;
  /** Երևա՞լ «Բոլոր գնորդները» ցուցակում (մատակարարներին) */
  listed?: boolean;
  /** §141. ⛔ ադմինը սահմանափակել է (պատվեր չի կարող տալ) */
  blockedUntil?: string;
  blockedNote?: string;
  /** §102. «Իմ ապրանքները»՝ կարմիր, եթե այսքան օր չի պատվիրել */
  staleDays?: number;
}

/** Գնորդի կապը ֆիրմայի հետ. ճիշտ մեկ մենեջեր (§2, կանոն 2) */
export interface ShopFirmLink {
  shopId: string;
  firmId: string;
  managerId: string;
  status: 'pending' | 'active' | 'paused';
  /** Գծի օրեր այս գնորդի համար; դատարկ = ամեն օր (եթե կա գիծ՝ վերցվում է գծից) */
  deliveryDays: Weekday[];
  lineId?: string;
  discountPct?: number;
  creditLimit?: number;
  /** Սահմանաչափն անցնելուց հետո չթողնել պատվիրել (որոշում է մատակարարը, SPEC §83) */
  blockOverLimit?: boolean;
  /** Վճարման ժամկետ՝ առաքումից քանի օր հետո (դատարկ՝ չկա) */
  paymentDays?: number;
  /** Խնդիր նշելու ժամկետ՝ առաքումից (օր, լռելյայն 10) */
  returnDays?: number;
  /** ⛔ Սև ցուցակ. գնորդը չի կարող պատվիրել (պատճառը՝ link_block_notes, տեսնում է միայն ֆիրման) */
  blocked?: boolean;
  /** Ով է սկսել կապը. գնորդը (հայտ) կամ ֆիրման («🤝 Առաջարկել համագործակցություն») */
  initiatedBy?: 'shop' | 'firm';
  /** Գնորդը հեռացել է մատակարարից (🗄 արխիվ, SPEC §55) */
  archived?: boolean;
}

/** Թույլտվություններ (🔐), տե՛ս SPEC §29 */
export type Perm = 'shops_new' | 'shop_terms' | 'blacklist' | 'lines' | 'products' | 'invite' | 'payments_view' | 'payments_confirm' | 'stock' | 'order_edit' | 'undo';
export const permLabel: Record<Perm, string> = tRec({
  shops_new: '🤝 Նոր գնորդներ, հայտերի ընդունում',
  shop_terms: '⚙️ Գնորդների պայմաններ (զեղչ, սահմանաչափ)',
  blacklist: '⛔ Սև ցուցակ',
  lines: '🚚 Գծեր, առաքման օրեր, վերջնաժամ',
  products: '📦 Ապրանքներ և գներ',
  invite: '👥 Աշխատողների հրավեր',
  payments_view: '📨 Վճարումներ տեսնել, փոխանցել հաշվապահին',
  payments_confirm: '💳 Վճարման վերջնական հաստատում',
  stock: '📦 Պահեստ (մուտք, դուրսգրում, գույքագրում)',
  order_edit: '✏️ Պատվերի քանակ և գին փոխել',
  undo: '↺ Սխալի ուղղում 48 ժամում (վճարում, վերադարձ, խնդիր)',
});

export interface DriverProfile {
  name: string;
  phone?: string;
  address?: string;
  licenseCategories: string[];
  vehicleType?: string;
  vehicleModel?: string;
  plate?: string;
  capacityKg?: number;
  refrigerated: boolean;
  verificationStatus: 'none' | 'pending' | 'approved' | 'rejected';
  verificationNote?: string;
}

export interface SavedList {
  id: string;
  name: string;
  items: { productId: string; qty: number }[];
}

/** Գիծ. անուն + օրեր + մշտական վարորդ */
export interface Line {
  id: string;
  firmId: string;
  name: string;
  deliveryDays: Weekday[];
  driverId?: string;
  /** «HH:MM». դրանից հետո պատվերը գնում է հաջորդ գծին */
  orderCutoff?: string;
  /** Հիշեցում վերջնաժամից քանի րոպե առաջ (չկա՝ անջատված) */
  reminderMinutes?: number;
  /** SPEC §70. Առաքման խումբ (բացի գլխավոր վարորդից) */
  crew: string[];
}

export type IssueKind = 'broken' | 'missing' | 'wrong' | 'expired';
export const issueLabel: Record<IssueKind, string> = tRec({ broken: 'Ջարդված', missing: 'Պակաս', wrong: 'Սխալ ապրանք', expired: 'Ժամկետանց' });

export interface Issue {
  id: string;
  orderId: string;
  productId?: string;
  kind: IssueKind;
  qty?: number;
  note?: string;
  photoUrl?: string;
  createdAt: string;
  /** «✓ Լուծված է» (մատակարարը) */
  resolvedAt?: string;
  resolvedBy?: string;
  /** Փուլ 5 (SPEC §47). open → return → picked | rejected | replace_next → replaced | replaced | resolved */
  status: IssueStatus;
  rejectReason?: string;
  driverId?: string;
  /** Պարտքից հանված գումարը (վարորդը վերցրեց) */
  amount?: number;
  replaceOrderId?: string;
}

export type IssueStatus = 'open' | 'return' | 'rejected' | 'picked' | 'replace_next' | 'replaced' | 'resolved' | 'cancelled';

export interface Debt {
  shopId: string;
  firmId: string;
  delivered: number;
  paid: number;
  pending: number;
  debt: number;
  /** Ժամկետանց մասը (վճարման ժամկետով գնորդների համար) */
  overdue?: number;
  daysLate?: number;
}

export interface Payment {
  id: string;
  shopId: string;
  firmId: string;
  amount: number;
  confirmed: boolean;
  /** §125. երբ և ով (employee id) գրանցեց՝ հաշվապահի քարտ, 👍 */
  confirmedAt?: string;
  confirmedBy?: string;
  markedAt?: string;
  note?: string;
  method: PaymentMethod;
  /** Չեկի նկարը (փակ պահոց «receipts») */
  receiptPath?: string;
  /** Ում է փոխանցել մենեջերը (հաշվապահ) */
  forwardedTo?: string;
}

/** admin՝ §141, հարթակի ադմինի ուղղումը (ընտրել չի կարելի, միայն երևում է պատմության մեջ) */
export type PaymentMethod = 'transfer' | 'cash_driver' | 'cash_manager' | 'admin';
export const paymentMethodLabel: Record<PaymentMethod, string> = tRec({
  transfer: '💳 Փոխանցում քարտին / հաշվին',
  cash_driver: '💵 Կանխիկ վարորդին',
  cash_manager: '💵 Կանխիկ մենեջերին',
  admin: '🛡 Ադմինի ուղղում',
});

export type Unit = 'հատ' | 'կգ' | 'գ' | 'լ' | 'մլ' | 'մ' | 'տուփ' | 'բլոկ' | 'արկղ';
export const units: Unit[] = ['հատ', 'կգ', 'գ', 'լ', 'մլ', 'մ', 'տուփ', 'բլոկ', 'արկղ'];

export interface Product {
  /** Կատեգորիա (համակարգը ընտրում է ըստ անվան, մատակարարը կարող է փոխել) */
  category?: string;
  categoryAuto?: boolean;
  id: string;
  /** Արտիկուլ, օր.՝ AT0012 */
  sku?: string;
  firmId: string;
  name: string;
  imageUrl?: string;
  unit: Unit;
  /** Օր.՝ «1 բլոկ = 30 հատ» */
  packNote?: string;
  /** Գինը մեկ `unit`-ի համար, դրամ */
  price: number;
  minQty: number;
  step: number;
  /** Կշռվող ապրանք. պատվիրվում է մոտավոր քանակ, իրականը գրվում է կշռելուց հետո */
  weighed?: boolean;
  inStock: boolean;
  /** 🗄 արխիվում է / ջնջված (SPEC §55). գնորդներին չի երևում, պատմության համար մնում է */
  archived?: boolean;
  /** §103. քանակով է (պահեստ). false՝ «Կա» առանց քանակի */
  trackStock?: boolean;
  /** վերջին մուտքից/ուղղումից հետո մնացորդը. 10%-ից ցածր՝ «պակասում է» */
  stockBase?: number;
  /** §145. ⏳ նոր գին՝ ուժի մեջ 18:00-ին */
  nextPrice?: number;
  /** §145. 🏷 զեղչի գին բոլորի համար՝ մինչև saleUntil */
  salePrice?: number;
  saleUntil?: string;
  createdAt?: string;
}

export type OrderStatus =
  | 'sent' // գնորդը ուղարկեց մենեջերին
  | 'accepted' // մենեջերը ընդունեց
  | 'preparing' // փոխանցվել է ներս (օֆիս, պահեստ...)
  | 'on_the_way' // վարորդը մեկնեց
  | 'delivered' // առաքված
  | 'returned'; // մենեջերը վերադարձրեց

export interface OrderItem {
  id?: string;
  productId: string;
  /** Պատվիրված քանակը */
  qty: number;
  /** Մատակարարի ուղարկած քանակը (դատարկ՝ ինչպես պատվիրված) */
  sentQty?: number;
  /** Այս պատվերի համար փոխված գինը (դատարկ՝ պատվերի պահի գինը) */
  finalPrice?: number;
  /** Փոխարինող ապրանքի առաջարկ */
  subProductId?: string;
  subQty?: number;
  subStatus?: 'proposed' | 'accepted' | 'rejected';
  /** Կշռվող ապրանքի իրական քանակը */
  actualQty?: number;
  /** Գինը պատվերի պահին */
  price?: number;
  /** 🔄 Փոխարինում (0 ֏)՝ այս խնդրի համար (SPEC §47) */
  replacementOf?: string;
}

/** Տողի իրական քանակը և գինը (կշռված → ուղարկված → պատվիրված) */
export const lineQty = (i: OrderItem) => i.actualQty ?? i.sentQty ?? i.qty;
export const linePrice = (i: OrderItem) => i.finalPrice ?? i.price ?? 0;

export interface OrderEvent {
  at: string; // ISO
  byName: string;
  text: string;
  lat?: number;
  lng?: number;
}

/** Տեքստային (թելադրված) պատվեր. գնորդը գրում է ազատ տեքստով, մենեջերը ստեղծում է իսկական պատվերը */
export interface TextOrder {
  id: string;
  shopId: string;
  firmId: string;
  managerId?: string;
  text: string;
  status: 'new' | 'done';
  createdAt: string;
}

export interface Order {
  id: string;
  /** SPEC §104. № (ամեն մատակարարի մեջ՝ 1, 2, 3…) */
  orderNo: number;
  shopId: string;
  firmId: string;
  managerId: string;
  /** Ներսում ում մոտ է հիմա */
  assigneeId: string;
  /** SPEC §69. 📥 ում է ինքնաբերաբար գնացել «Ընդունել»-ից հետո */
  recipients: string[];
  /** SPEC §70. 📦 հավաքված (auto՝ ⏱ ինքնաբերաբար) */
  packedAt?: string;
  packedAuto?: boolean;
  /** SPEC §115. 🔵 պահեստը փոխել է՝ սպասում է մենեջերին / ↩ մենեջերը վերադարձրել է (packNote՝ պատճառը) */
  packState?: 'review' | 'returned';
  packNote?: string;
  invoicedAt?: string;
  packedBy?: string;
  /** Առաքման խումբը (վարորդ, առաքիչ, բանվոր) */
  crew: string[];
  /** SPEC §127. 💪 բարձված (loadNote՝ «↩ Սխալ է բարձված»-ի պատճառը) → ✓ ստուգված */
  loadedAt?: string;
  loadedBy?: string;
  loadNote?: string;
  checkedAt?: string;
  checkedBy?: string;
  driverId?: string;
  invoiceNumber?: string;
  /** SPEC §68. 🔁 ավտոմատ պատվերից */
  autoOrderId?: string;
  status: OrderStatus;
  deliveryDate: string; // YYYY-MM-DD
  items: OrderItem[];
  events: OrderEvent[];
  createdAt: string;
}

/** Գնորդի պարզ կարգավիճակները (§5 «Ինչ է տեսնում գնորդը») */
export const shopStatusLabel: Record<OrderStatus, string> = tRec({
  sent: 'Ուղարկված',
  accepted: 'Մենեջերը ընդունեց',
  preparing: 'Պատրաստվում է',
  on_the_way: 'Ճանապարհին է',
  delivered: 'Առաքված',
  returned: 'Վերադարձված',
});

/** §147. գնորդի տեսակը (տվյալ, ոչ դեր)՝ գրանցում և «Բացել ֆիրմա» */
export const shopKinds = ['Խանութ', 'Սուպերմարկետ', 'Ռեստորան', 'Սրճարան', 'Ճաշարան', 'Ընկերություն', 'Այլ'];
