// SPEC §131. Photon (OpenStreetMap) հասցեներ՝ Հայաստանի սահմաններում
import { districts, regions } from './districts';

export const photonUrl = (q: string) => `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8&bbox=43.4,38.8,46.7,41.4`;

export type PickedAddress = { address: string; city: string; district?: string; region?: string; lat: number; lng: number };
export type Hit = PickedAddress & { key: string; sub: string };

export type PhotonFeature = { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> };

/** Photon-ի պատասխանը՝ մեր ձևով (միայն փողոց ունեցողները) */
export function toHits(features: PhotonFeature[]): Hit[] {
  const seen = new Set<string>();
  const out: Hit[] = [];
  for (const f of features) {
    const p = f.properties;
    const street = p.street ?? (p.osm_key === 'highway' ? p.name : undefined);
    if (!street) continue;
    const address = [street, p.housenumber].filter(Boolean).join(' ');
    const city = p.city ?? p.town ?? p.village ?? p.county ?? '';
    const key = `${address}|${city}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const district = city === 'Երևան' ? districts.find((d) => d === p.district) : undefined;
    const region = city === 'Երևան' ? undefined : regions.find((r) => (p.state ?? '').startsWith(r.slice(0, -1)));
    const [lng, lat] = f.geometry.coordinates;
    out.push({ key, address, city, district, region, lat, lng, sub: [p.name && p.name !== street ? p.name : null, district ?? p.district, city].filter(Boolean).join(', ') });
  }
  return out.slice(0, 5);
}
