// SPEC §70. Պատվերի հոսքը թիմում. 📦 Հավաքված → 🧾 Ֆակտուրա → 🚚 առաքման խումբ
import type { Employee, Order } from './types';
import { t } from './i18n';

/** Առաքման խմբի պաշտոնը (role = driver). բաժինը՝ «Առաքիչ» / «Բանվոր», այլապես՝ վարորդ */
export const crewTitle = (e?: Employee) => t(e?.department === 'Առաքիչ' ? 'առաքիչ' : e?.department === 'Բանվոր' ? 'բանվոր' : 'վարորդ');

/** SPEC §127. բանվորը բարձում է, վարորդը/առաքիչը ստուգում և տանում */
export const isLoader = (e?: Employee) => e?.role === 'driver' && e.department === 'Բանվոր';

/** Ֆիրմայում կա՞ այդ բաժնի ակտիվ ներքին աշխատող */
export const hasDept = (employees: Employee[], firmId: string, dept: string) =>
  employees.some((e) => e.firmId === firmId && e.role === 'staff' && e.department === dept && e.active !== false);

/** «📦 ✓ · 🧾 № 12 · 🚚 Արթուր ✓, Գագիկ». թիմում չեղած քայլը չի երևում */
export function flowLine(o: Order, employees: Employee[]): string {
  const parts: string[] = [];
  if (hasDept(employees, o.firmId, 'Պահեստ') || o.packedAt) parts.push(o.packedAt ? (o.packedAuto ? '📦 ⏱' : '📦 ✓') : '📦 …');
  if (hasDept(employees, o.firmId, 'Հաշվապահություն') || o.invoiceNumber) parts.push(o.invoiceNumber ? `🧾 № ${o.invoiceNumber}` : '🧾 …');
  const crew = o.crew.length ? o.crew : o.driverId ? [o.driverId] : [];
  if (crew.length) {
    const names = crew.map((id) => `${employees.find((e) => e.id === id)?.name ?? '…'}${o.loadedAt && o.loadedBy === id ? ' 💪' : ''}${o.checkedAt && o.checkedBy === id ? ' ✓' : ''}`);
    parts.push(`🚚 ${names.join(', ')}${o.loadNote ? t(' · ↩ սխալ է բարձված') : ''}`);
  }
  return parts.join(' · ');
}

/** SPEC §74. Ներքին աշխատողի գործը՝ ըստ բաժնի. հաշվապահ / պահեստ / այլ */
export const staffKind = (department?: string | null): 'accounting' | 'warehouse' | 'other' =>
  /հաշվ|ֆինանս/i.test(department ?? '') ? 'accounting' : /պահեստ/i.test(department ?? '') ? 'warehouse' : 'other';
