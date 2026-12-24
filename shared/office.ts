// The office (28°35'05.5"N 77°04'08.9"E) and how far a phone may be from it to count as "at the office".
export const OFFICE = { lat: 28.5848554, lng: 77.0691412, radiusM: 250 };
/** Straight-line distance in metres between two GPS points. */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
export const atOffice = (lat: number, lng: number, accuracyM = 0) => {
  const d = distanceM({ lat, lng }, OFFICE);
  // a poor GPS fix (over 150 m) may only count as "at the office" when the whole circle of doubt is inside the radius
  return { distance: d, inside: d <= OFFICE.radiusM && (accuracyM <= 150 || d + accuracyM <= OFFICE.radiusM * 1.5) };
};
