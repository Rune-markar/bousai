import { rooms } from './missions.js';
import { packingVolumeForItem } from './packing.js';

export function roomLayout(state, rows) {
  const saved = state.plans.rooms;
  const locations = [
    ...new Set(
      [
        ...rows.map((r) => r.location),
        ...state.householdTools.photos.map((p) => p.place),
        ...saved.flatMap((r) => r.places),
      ].filter(Boolean),
    ),
  ];
  const defaults = rooms.map(([id, label]) => ({
    id,
    name: label,
    floor: '',
    capacity: 0,
    places: [],
    hidden: false,
  }));
  const all = [...defaults, ...saved.filter((r) => r.id.startsWith('custom-'))].map(
    (d) => saved.find((r) => r.id === d.id) || d,
  );
  if (saved.length === all.length) all.sort((a, b) => saved.indexOf(a) - saved.indexOf(b));
  const used = new Set();
  const layout = all.map((s) => {
    const [, label, ids] = rooms.find((r) => r[0] === s.id) || [s.id, s.name, ['distributed-stock']];
    const places = (
      saved.includes(s)
        ? s.places
        : locations.filter((p) => p.includes(label) && !saved.some((v) => v.places.includes(p)))
    ).filter((p) => !used.has(p));
    for (const p of places) used.add(p);
    const stock = rows.filter((r) => r.quantity > 0 && places.includes(r.location));
    const ml = stock.reduce((sum, r) => sum + packingVolumeForItem(r).ml * r.quantity, 0);
    return { ...s, places, label, ids, name: s.name || label, stock, ml };
  });
  return { layout, locations, used };
}
export function previewMove(room, lot, count) {
  const volume = packingVolumeForItem(lot);
  const after = room.ml + (room.places.includes(lot.location) ? 0 : volume.ml * count);
  const remaining = room.capacity ? room.capacity * 1000 - after : null;
  return {
    after,
    volume,
    remaining,
    allowed:
      count > 0 && count <= lot.quantity && (remaining === null || remaining >= 0 || after === room.ml),
  };
}
