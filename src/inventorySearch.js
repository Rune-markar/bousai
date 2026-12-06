const searchText = (value) => String(value ?? '').normalize('NFKC').toLocaleLowerCase('ja');

export function findInventoryLots(rows, { query = '', category, location } = {}) {
  const words = searchText(query).trim().split(/\s+/).filter(Boolean);
  return rows.filter((lot) => {
    if ((category && lot.category !== category) || (location !== undefined && (lot.location || '') !== location)) return false;
    if (!words.length) return true;
    const description = [lot.name, lot.brand, lot.barcode, lot.location, lot.expiry].map(searchText).join(' ');
    return words.every((word) => description.includes(word));
  });
}
