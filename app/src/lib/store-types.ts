// Հավելվածի վիճակի տիպերը (store.tsx-ի և actions/*-ի ընդհանուր մասը)։
import type { Dispatch, SetStateAction } from 'react';

import type { JoinInfo } from './invites';

import type { PaymentMethod, Perm } from './types';
import type { Debt, DriverProfile, Employee, EmployeeRole, Firm, Issue, IssueKind, Line, Order, Payment, Product, SavedList, Shop, ShopFirmLink, TextOrder } from './types';

export type Session =
  | { kind: 'shop'; shopId: string }
  | { kind: 'employee'; employeeId: string; role: EmployeeRole }
  | { kind: 'driverSelf' } // անկախ վարորդ (ֆիրմայի աշխատող չէ)
  | { kind: 'free' } // ազատ հաշվետար (աշխատավայր դեռ չունի)
  | { kind: 'biz' } // բիզնեսի հաշվետար / պահեստապետ (SPEC §46)
  | { kind: 'pending' } // մենեջեր, սպասում է ղեկավարի հաստատմանը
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
  isPlatformAdmin: boolean;
  /** Իմ թույլտվությունները (աշխատողի համար) */
  perms: Perm[];
  /** Կատեգորիաների ցանկը (կառավարում է հարթակը) */
  categories: string[];
  /** Իմ ֆիրմայի բաժինները (աշխատողի համար) */
  departments: string[];
  /** Խանութի անհատական գները՝ ըստ ապրանքի */
  prices: Record<string, number>;
  /** Կրեդիտի սահմանաչափ և օգտագործված մասը (SPEC §83) */
  credit: { shopId: string; firmId: string; limit: number; used: number; block: boolean }[];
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
  /** Փոխում է տվյալները միայն էկրանին (առանց սերվերի). տե՛ս actions/common.ts `optimistic` */
  patch: Patch;
}

export type Patch = (f: (d: Data) => Partial<Data>) => void;
export type LinePatch = Partial<Pick<Line, 'name' | 'deliveryDays' | 'driverId' | 'orderCutoff' | 'reminderMinutes'>>;

type Result = Promise<string | null>; // null = հաջողվեց, այլապես՝ սխալի տեքստը

export interface OrderActions {
  setInvoice: (orderId: string, num: string) => Result;
  /** Մենեջերը ինքն է առաքում (երբ ֆիրման վարորդներ չունի հավելվածում) */
  setStatus: (orderId: string, status: 'on_the_way' | 'delivered') => Result;
  placeOrderForShop: (shopId: string, items: { productId: string; qty: number }[]) => Result;
  reportIssue: (orderId: string, productId: string, kind: IssueKind, qty: number | null, note: string, photoUrl?: string) => Result;
  /** Առաքման հաջորդ օրը՝ գծի օրերով և վերջնաժամով */
  deliveryDate: (link: ShopFirmLink) => Date;
  cutoffOf: (link: ShopFirmLink) => string | undefined;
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
  /** Խանութի իրական գինը (զեղչով / անհատական) */
  priceOf: (p: Product) => number;
}

export interface ShopActions {
  requestJoin: (firmId: string) => Result;
  updateShop: (patch: Record<string, unknown>) => Result;
  markPaid: (firmId: string, amount: number, note: string, method: PaymentMethod, receiptPath?: string) => Result;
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
  /** Գծի դաշտեր (անուն, օրեր, վարորդ, վերջնաժամ, հիշեցում)՝ ակնթարթորեն (SPEC §87) */
  updateLine: (lineId: string, patch: LinePatch) => Result;
  setLineCrew: (lineId: string, employeeId: string, on: boolean) => Result;
  forwardPayment: (paymentId: string, toEmployeeId: string) => Result;
  markVerificationPaid: () => Result;
  finishTextOrder: (id: string) => Result;
}

export interface Store extends Omit<Data, 'prices'>, OrderActions, CartActions, ShopActions, FirmActions {
  ready: boolean;
  userEmail?: string;
  signIn: (email: string, password: string) => Result;
  signOut: () => Promise<void>;
  reload: () => Promise<void>;
  patch: Patch;
  /** SPEC §84. Հրավերի կոդով միանալ → բացվում է այդ տեղը */
  joinByCode: (code: string) => Promise<{ info?: JoinInfo; error?: string }>;
}
