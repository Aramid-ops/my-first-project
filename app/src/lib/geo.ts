// Տեղորոշում միայն գործողության պահին («Մեկնեցի» / «Առաքված»)։ Անընդհատ հետևում չկա։
import * as Location from 'expo-location';

import type { Point } from './distance';

export { estimateKm, haversineKm, type Point } from './distance';


let permission: boolean | null = null;

/** Ներկա տեղը կամ null (եթե թույլտվություն չկա կամ 6 վայրկյանում չստացվեց) */
export async function currentPoint(): Promise<Point | null> {
  try {
    if (permission === null) {
      const r = await Location.requestForegroundPermissionsAsync();
      permission = r.granted;
    }
    if (!permission) return null;
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((res) => setTimeout(() => res(null), 6000)),
    ]);
    if (!pos) {
      const last = await Location.getLastKnownPositionAsync();
      return last ? { lat: last.coords.latitude, lng: last.coords.longitude } : null;
    }
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    return null;
  }
}

// ── Հասցե ↔ կոորդինատներ (OpenStreetMap Nominatim, անվճար; հարցում՝ միայն սեղմելիս) ──
const NOMINATIM = 'https://nominatim.openstreetmap.org';
export type Place = Point & { label: string };

/** Հասցեով որոնում Հայաստանում (մինչև 5 արդյունք) */
export async function searchAddress(q: string): Promise<Place[]> {
  try {
    const r = await fetch(`${NOMINATIM}/search?format=json&countrycodes=am&accept-language=hy&limit=5&q=${encodeURIComponent(q)}`);
    const d = (await r.json()) as { lat: string; lon: string; display_name: string }[];
    return d.map((x) => ({ lat: Number(x.lat), lng: Number(x.lon), label: shortLabel(x.display_name) }));
  } catch {
    return [];
  }
}

/** Կոորդինատներ → կարճ հասցե (կամ null) */
export async function addressOf(p: Point): Promise<string | null> {
  try {
    const r = await fetch(`${NOMINATIM}/reverse?format=json&accept-language=hy&lat=${p.lat}&lon=${p.lng}`);
    const d = (await r.json()) as { display_name?: string };
    return d.display_name ? shortLabel(d.display_name) : null;
  } catch {
    return null;
  }
}

/** «Իսահակյան 5, Կենտրոն, Երևան, 0009, Հայաստան» → առաջին 3 մասը */
const shortLabel = (s: string) => s.split(', ').filter((x) => !/^\d{4}$/.test(x) && x !== 'Հայաստան').slice(0, 3).join(', ');

/** OpenStreetMap-ում բացելու հղում */
export const mapLink = (p: Point) => `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}`;
