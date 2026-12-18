// Հավելվածի վիճակի տիպերը (store.tsx-ի և actions/*-ի ընդհանուր մասը)։
import type { Dispatch, SetStateAction } from 'react';

import type { Debt, DriverProfile, Employee, EmployeeRole, Firm, Issue, IssueKind, Line, Order, Payment, PaymentMethod, Perm, Product, SavedList, Shop, ShopFirmLink, TextOrder } from './types';

export type Session =
  | { kind: 'shop'; shopId: string }
  | { kind: 'employee'; employeeId: string; role: EmployeeRole }
  | { kind: 'driverSelf' } // անկախ վարորդ (ֆիրմայի աշխատող չէ)
  | { kind: 'free' } // ազատ հաշվետար (աշխատավայր դեռ չունի)
  | { kind: 'biz' } // բիզնեսի հաշվետար / պահեստապետ (SPEC §46)
  | { kind: 'pending' } // մենեջեր, սպասում է ղեկավարի հաստատմանը
  | { kind: 'sguest' } // §215. մատակարար՝ դեռ առանց աշխատանքային նույնականացման (նայում է, գործողության համար՝ /nowork)
  | { kind: 'guest' } // §210. գնորդ՝ դեռ առանց ֆիրմայի (տեսնում է գնորդի էջերը, գործողության համար՝ «1 քայլ»)
  | { kind: 'none' } // մուտք է գործել, բայց ոչ մի դերի կցված չէ
  | { kind: 'deleted'; until: string } // հաշիվը ջնջված է, կարելի է վերականգնել մինչև until (SPEC §55)
  | null;

/** Բազայից բեռնվող ամեն ինչը (նաև պահվում է հեռախոսում՝ առանց ինտերնետի համար) */
export interface Data {
  session: Session;
  firms: Firm[];
  employees: Employee[];
  shops: Shop[];
  links: ShopFirmLink[];
  products: Product[];
  orders: Order[];
  textOrders: TextOrder[];
  lines: Line[];
  issues: Issue[];
  debts: Debt[];
  payments: Payment[];
  savedLists: SavedList[];
  driverProfile: DriverProfile | null;
  /** Իմ թույլտվությունները (աշխատողի համար) */
  perms: Perm[];
  /** Կատեգորիաների ցանկը (կառավարում է հարթակը) */
  categories: string[];
  /** Իմ ֆիրմայի բաժինները (աշխատողի համար) */
  departments: string[];
  /** Գնորդի անհատական գները՝ ըստ ապրանքի */
  prices: Record<string, number>;
  /** Կրեդիտի սահմանաչափ և օգտագործված մասը (SPEC §83) */
  credit: { shopId: string; firmId: string; limit: number; used: number; block: boolean }[];
  /** Իմ գնորդներն ու պահեստները (⇄ փոխարկիչ, SPEC §94) */
  myPlaces: string[];
  /** Պահեստի աշխատող՝ գումարները չի տեսնում (միայն պահեստապետ/տնօրեն) */
  moneyHidden?: boolean;
}

export type Cart = Record<string, number>;

/** Այն, ինչ ստանում են գործողությունները (actions/*) */
export interface ActionCtx extends Data {
  /** Մուտք գործած աշխատողը (եթե աշխատող է) */
  me?: Employee;
  cart: Cart;
  setCart: Dispatch<SetStateAction<Cart>>;
  reload: () => Promise<void>;
  /** հետին պլանում թարմացնել (մի քանի կանչ → մեկ բեռնում), չսպասել */
  sync: () => void;
  /** փոխել էկրանը միանգամից (մինչ սերվերը կպատասխանի) */
  patch: (fn: (d: Data) => Partial<Data>) => void;
}

type Result = Promise<string | null>; // null = հաջողվեց, այլապես՝ սխալի տեքստը

export interface OrderActions {
  setInvoice: (orderId: string, num: string) => Result;
  /** Մենեջերը ինքն է առաքում (երբ ֆիրման վարորդներ չունի հավելվածում) */
  setStatus: (orderId: string, status: 'on_the_way' | 'delivered') => Result;
  /** SPEC §115. 📦 Հավաքված է. պահեստի փոփոխությունը՝ նախ մենեջերին (🔵) */
  packOrder: (orderId: string) => Result;
  /** SPEC §115. մենեջեր՝ ✓ Ընդունել / ↩ Հետ պահեստ (պատճառով) */
  reviewPack: (orderId: string, accept: boolean, note?: string) => Result;
  placeOrderForShop: (shopId: string, items: { productId: string; qty: number }[]) => Result;
  reportIssue: (orderId: string, productId: string, kind: IssueKind, qty: number | null, note: string, photoUrl?: string) => Result;
  /** Առաքման հաջորդ օրը՝ գծի օրերով և վերջնաժամով */
  deliveryDate: (link: ShopFirmLink) => Date;
  cutoffOf: (link: ShopFirmLink) => string | undefined;
  /** «Վաղը» / «Երկ, 14.12» կամ «ըստ պայմանավորվածության» (գծում օրեր/ժամ չկան). date՝ պատվերի առաքման օրը */
  deliveryText: (shopId: string, firmId: string, date?: string) => string;
  /** Փոխանցման թեկնածուներ. իմ խմբերի անդամները (ներքին աշխատողներ և վարորդներ), առաջարկվողները՝ առաջինը */
  forwardCandidates: (order: Order) => { employee: Employee; suggested: boolean }[];
  accept: (orderId: string) => Promise<void>;
  forward: (orderId: string, toEmployeeId: string) => Promise<void>;
  returnOrder: (orderId: string, reason: string) => Promise<void>;
}

export interface CartActions {
  cart: Cart;
  setQty: (productId: string, qty: number) => void;
  sendCart: () => Result;
  /** Ավելացնում է զամբյուղ, վերադարձնում՝ քանի ապրանք ավելացավ */
  repeatOrder: (order: Order) => number;
  applyList: (list: SavedList) => number;
  saveList: (name: string) => Result;
  deleteList: (id: string) => Promise<void>;
  /** Գնորդի իրական գինը (զեղչով / անհատական) */
  priceOf: (p: Product) => number;
}

export interface ShopActions {
  requestJoin: (firmId: string) => Result;
  updateShop: (patch: Record<string, unknown>) => Result;
  /** shop՝ ուրիշ կետի համար (§212. բիզնեսի հաշվետար) */
  markPaid: (firmId: string, amount: number, note: string, method: PaymentMethod, receiptPath?: string, shop?: string) => Result;
  answerPartnership: (firmId: string, accept: boolean) => Result;
  /** Գրված կամ թելադրված պատվեր՝ մենեջերին */
  sendTextOrder: (firmId: string, text: string) => Result;
}

export interface FirmActions {
  saveProduct: (p: Partial<Product> & { firmId: string }) => Result;
  inviteEmployee: (name: string, role: EmployeeRole, department: string, phone: string) => Promise<{ code?: string; error?: string }>;
  updateFirm: (patch: Record<string, unknown>) => Result;
  acceptRequest: (shopId: string, lineId: string | null) => Result;
  confirmPayment: (paymentId: string) => Result;
  setLinkTerms: (shopId: string, firmId: string, discountPct: number, creditLimit: number | null, paymentDays: number | null, returnDays?: number | null, blockOverLimit?: boolean) => Result;
  setLinkLine: (shopId: string, firmId: string, lineId: string | null) => Result;
  setLinkManager: (shopId: string, firmId: string, managerId: string) => Result;
  setLinkBlocked: (shopId: string, firmId: string, blocked: boolean, reason: string | null) => Result;
  offerPartnership: (shopId: string) => Result;
  setLineDriver: (lineId: string, driverId: string | null) => Result;
  setLineCutoff: (lineId: string, cutoff: string | null) => Result;
  setLineReminder: (lineId: string, minutes: number | null) => Result;
  forwardPayment: (paymentId: string, toEmployeeId: string) => Result;
  markVerificationPaid: () => Result;
  finishTextOrder: (id: string) => Result;
}

export interface Store extends Omit<Data, 'prices'>, OrderActions, CartActions, ShopActions, FirmActions {
  ready: boolean;
  userEmail?: string;
  /** §125. իմ user id-ն (դիրքի քարտ) */
  userId?: string;
  signIn: (email: string, password: string) => Result;
  signOut: () => Promise<void>;
  reload: () => Promise<void>;
  /** հետին պլանում թարմացնել (մի քանի կանչ → մեկ բեռնում), չսպասել */
  sync: () => void;
  /** փոխել էկրանը միանգամից (մինչ սերվերը կպատասխանի) */
  patch: (fn: (d: Data) => Partial<Data>) => void;
  /** §198. թեման փոխվեց՝ բոլոր էջերը վերաներկել (առանց նորից կառուցելու) */
  repaint: () => void;
  /** թեմայի տարբերակը (փոխվում է `repaint`-ով, որ useStore-ի բոլոր օգտագործողները նորից նկարվեն) */
  paint: number;
  acceptInvite: (code: string) => Promise<{ firm?: string; error?: string }>;
}
