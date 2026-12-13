// Բազայի տողերից → հավելվածի տիպեր (snake_case → camelCase)։
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Debt, DriverProfile, Employee, Firm, Issue, Line, Order, OrderStatus, Payment, Product, SavedList, Shop, ShopFirmLink, TextOrder, Unit, Weekday } from './types';

const palette = [
  { bg: '#E2E8F4', fg: '#2C4A8A' },
  { bg: '#E3EEF0', fg: '#1D4E5A' },
  { bg: '#F3E9D8', fg: '#7A5214' },
  { bg: '#EFE3D6', fg: '#7A3E14' },
  { bg: '#E6EDE4', fg: '#2F5A2A' },
];
/** Ֆիրմայի մշտական գույնը (լոգո չունենալու դեպքում) */
export function colorFor(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}

const num = (v: any) => (v == null ? undefined : Number(v));

export const mapFirm = (r: any): Firm => ({
  id: r.id,
  staleDays: r.stale_days ?? 0,
  closed: r.closed ?? [],
  suspendedUntil: r.suspended_until ?? undefined,
  code: r.code ?? undefined,
  name: r.name,
  category: r.category ?? '',
  logoUrl: r.logo_url ?? undefined,
  color: colorFor(r.id),
  baseLat: r.base_lat ?? undefined,
  baseAddress: r.base_address ?? undefined,
  baseLng: r.base_lng ?? undefined,
  minOrderAmount: num(r.min_order_amount),
  status: r.status ?? 'active',
  description: r.description ?? undefined,
  phone: r.phone ?? undefined,
  address: r.address ?? undefined,
  legalName: r.legal_name ?? undefined,
  taxId: r.tax_id ?? undefined,
  verified: r.verified ?? true,
  categories: r.categories ?? [],
  serviceAreas: r.service_areas ?? [],
  district: r.district ?? undefined,
  verificationCode: r.verification_code ?? undefined,
  verificationPaidAt: r.verification_paid_at ?? undefined,
  archived: !!r.archived_at,
});

export const mapEmployee = (r: any): Employee => ({
  id: r.id,
  firmId: r.firm_id,
  // ֆիրմայից դուրս եկածը՝ պատմության մեջ «(նախկին)» (SPEC §55)
  name: r.left_at ? `${r.name} (նախկին)` : r.name,
  role: r.role,
  department: r.department ?? undefined,
  defaultForwardToId: r.default_forward_to ?? undefined,
  phone: r.phone ?? undefined,
  districts: r.districts ?? [],
  canConfirmPayments: !!r.can_confirm_payments,
  active: r.active ?? true,
  pending: !!r.pending,
  hasAccount: !!(r.user_id || r.parked_user_id),   // կայանված՝ իր մյուս ճյուղում է (§62)
});

export const mapShop = (r: any): Shop => ({
  id: r.id,
  name: r.name,
  code: r.code ?? undefined,
  kind: r.kind ?? undefined,
  taxId: r.tax_id,
  city: r.city,
  district: r.district ?? '',
  address: r.address ?? '',
  phone: r.phone ?? undefined,
  lat: r.lat ?? undefined,
  lng: r.lng ?? undefined,
  addrCheckedAt: r.addr_checked_at ?? undefined,
  addrOffM: r.addr_off_m ?? undefined,
  legalName: r.legal_name ?? undefined,
  email: r.email ?? undefined,
  contactPerson: r.contact_person ?? undefined,
  logoUrl: r.logo_url ?? undefined,
  businessId: r.business_id ?? undefined,
  isWarehouse: !!r.is_warehouse,
  listed: r.listed ?? true,
  blockedUntil: r.blocked_until ?? undefined,
  blockedNote: r.blocked_note ?? undefined,
  staleDays: r.stale_days ?? 0,
});

export const mapLink = (r: any): ShopFirmLink => ({
  archived: !!r.archived_at,
  shopId: r.shop_id,
  firmId: r.firm_id,
  managerId: r.manager_id,
  status: r.status,
  deliveryDays: (r.delivery_days ?? []) as Weekday[],
  lineId: r.line_id ?? undefined,
  discountPct: Number(r.discount_pct ?? 0),
  creditLimit: num(r.credit_limit),
  blockOverLimit: !!r.block_over_limit,
  paymentDays: num(r.payment_days),
  returnDays: num(r.return_days),
  blocked: !!r.blocked,
  initiatedBy: r.initiated_by ?? 'shop',
});

export const mapLine = (r: any): Line => ({
  id: r.id,
  firmId: r.firm_id,
  name: r.name,
  deliveryDays: (r.delivery_days ?? []) as Weekday[],
  driverId: r.driver_id ?? undefined,
  orderCutoff: r.order_cutoff ? String(r.order_cutoff).slice(0, 5) : undefined,
  reminderMinutes: r.reminder_minutes ?? undefined,
  crew: (r.line_crew ?? []).map((x: { employee_id: string }) => x.employee_id),
});

export const mapProduct = (r: any): Product => ({
  archived: !!(r.archived_at || r.deleted_at),
  id: r.id,
  sku: r.sku ?? undefined,
  firmId: r.firm_id,
  name: r.name,
  imageUrl: r.image_url ?? undefined,
  unit: r.unit as Unit,
  packNote: r.pack_note ?? undefined,
  price: Number(r.price),
  minQty: Number(r.min_qty),
  step: Number(r.step),
  weighed: r.weighed,
  inStock: r.in_stock,
  trackStock: !!r.track_stock,
  stockBase: r.stock_base == null ? undefined : Number(r.stock_base),
  category: r.category ?? undefined,
  categoryAuto: r.category_auto ?? true,
  nextPrice: r.next_price == null ? undefined : Number(r.next_price),
  salePrice: r.sale_price == null ? undefined : Number(r.sale_price),
  saleUntil: r.sale_until ?? undefined,
  createdAt: r.created_at ?? undefined,
});

export const mapOrder = (r: any): Order => ({
  id: r.id,
  orderNo: r.order_no ?? 0,
  shopId: r.shop_id,
  firmId: r.firm_id,
  managerId: r.manager_id,
  assigneeId: r.assignee_id ?? r.manager_id,
  recipients: r.recipients ?? [],
  packedAt: r.packed_at ?? undefined,
  packedAuto: !!r.packed_auto,
  packState: r.pack_state ?? undefined,
  packNote: r.pack_state ? r.pack_note ?? undefined : undefined,
  invoicedAt: r.invoiced_at ?? undefined,
  packedBy: r.packed_by ?? undefined,
  crew: r.crew ?? [],
  loadedAt: r.loaded_at ?? undefined,
  loadedBy: r.loaded_by ?? undefined,
  loadNote: r.load_note ?? undefined,
  checkedAt: r.checked_at ?? undefined,
  checkedBy: r.checked_by ?? undefined,
  driverId: r.driver_id ?? undefined,
  invoiceNumber: r.invoice_number ?? undefined,
  autoOrderId: r.auto_order_id ?? undefined,
  status: r.status as OrderStatus,
  deliveryDate: r.delivery_date,
  createdAt: r.created_at,
  items: (r.order_items ?? []).map((i: any) => ({
      id: i.id, productId: i.product_id, qty: Number(i.qty), actualQty: num(i.actual_qty), price: num(i.price),
      sentQty: num(i.sent_qty), finalPrice: num(i.final_price), subProductId: i.sub_product_id ?? undefined, subQty: num(i.sub_qty), subStatus: i.sub_status ?? undefined,
      replacementOf: i.replacement_of ?? undefined,
    })),
  events: (r.order_events ?? [])
    .map((e: any) => ({ at: e.at, byName: e.actor_name, text: e.text, lat: e.lat ?? undefined, lng: e.lng ?? undefined }))
    .sort((a: any, b: any) => a.at.localeCompare(b.at)),
});

export const mapIssue = (r: any): Issue => ({
  id: r.id,
  orderId: r.order_id,
  productId: r.product_id ?? undefined,
  kind: r.kind,
  qty: num(r.qty),
  note: r.note ?? undefined,
  photoUrl: r.photo_url ?? undefined,
  createdAt: r.created_at,
  resolvedAt: r.resolved_at ?? undefined,
  resolvedBy: r.resolved_by ?? undefined,
  status: r.status ?? (r.resolved_at ? 'resolved' : 'open'),
  rejectReason: r.reject_reason ?? undefined,
  driverId: r.driver_id ?? undefined,
  amount: num(r.amount),
  replaceOrderId: r.replace_order_id ?? undefined,
});

export const mapDebt = (r: any): Debt => ({
  shopId: r.shop_id,
  firmId: r.firm_id,
  delivered: Number(r.delivered),
  paid: Number(r.paid),
  pending: Number(r.pending),
  debt: Number(r.debt),
});

export const mapPayment = (r: any): Payment => ({
  id: r.id,
  shopId: r.shop_id,
  firmId: r.firm_id,
  amount: Number(r.amount),
  confirmed: !!r.confirmed_at,
  confirmedAt: r.confirmed_at ?? undefined,
  confirmedBy: r.confirmed_by ?? undefined,
  markedAt: r.marked_paid_by_shop_at ?? undefined,
  note: r.note ?? undefined,
  method: r.method ?? 'transfer',
  receiptPath: r.receipt_path ?? undefined,
  forwardedTo: r.forwarded_to ?? undefined,
});

export const mapSavedList = (r: any): SavedList => ({
  id: r.id,
  name: r.name,
  items: (r.items ?? []).map((i: any) => ({ productId: i.product_id, qty: Number(i.qty) })),
});

export const mapDriverProfile = (r: any): DriverProfile => ({
  name: r.name,
  phone: r.phone ?? undefined,
  address: r.address ?? undefined,
  licenseCategories: r.license_categories ?? [],
  vehicleType: r.vehicle_type ?? undefined,
  vehicleModel: r.vehicle_model ?? undefined,
  plate: r.plate ?? undefined,
  capacityKg: num(r.capacity_kg),
  refrigerated: !!r.refrigerated,
  verificationStatus: r.verification_status ?? 'none',
  verificationNote: r.verification_note ?? undefined,
});

export const mapTextOrder = (r: any): TextOrder => ({
  id: r.id,
  shopId: r.shop_id,
  firmId: r.firm_id,
  managerId: r.manager_id ?? undefined,
  text: r.text,
  status: r.status,
  createdAt: r.created_at,
});
