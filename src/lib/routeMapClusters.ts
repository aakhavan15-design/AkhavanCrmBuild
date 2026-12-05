import type { GeoPoint } from '../types';

export const ROUTE_CLUSTER_ZOOM = 13;
export const CUSTOMER_PIN_ZOOM = 15;

/** Group visible map records by a stable 64 CSS pixel grid at the given zoom. */
export function groupMapPoints<T extends { point: GeoPoint }>(items: readonly T[], zoom: number) {
  const cellScale = 4 * 2 ** zoom;
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const { longitude, latitude } = item.point;
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || Math.abs(longitude) > 180 || Math.abs(latitude) > 90) continue;
    const mercatorLatitude = Math.max(-85.05112878, Math.min(85.05112878, latitude));
    const sin = Math.sin(mercatorLatitude * Math.PI / 180);
    const x = Math.floor(cellScale * ((longitude + 180) / 360));
    const y = Math.floor(cellScale * (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)));
    const id = `${zoom}:${x}:${y}`;
    const group = groups.get(id);
    if (group) group.push(item);
    else groups.set(id, [item]);
  }
  return [...groups].map(([id, members]) => ({
    id,
    members,
    point: {
      longitude: members.reduce((sum, item) => sum + item.point.longitude, 0) / members.length,
      latitude: members.reduce((sum, item) => sum + item.point.latitude, 0) / members.length,
    },
  }));
}

/** A partially covered cluster cannot be reported as a complete sum or rate. */
export function aggregatePointMetric<T>(items: readonly T[], read: (item: T) => number | null, average = false): number | null {
  if (!items.length) return null;
  let total = 0;
  for (const item of items) {
    const value = read(item);
    if (value === null || !Number.isFinite(value)) return null;
    total += value;
  }
  return Number.isFinite(total) ? total / (average ? items.length : 1) : null;
}
