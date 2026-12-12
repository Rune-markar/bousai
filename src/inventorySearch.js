const searchText = (value) => String(value ?? '').normalize('NFKC').toLocaleLowerCase('ja');

export function findInventoryLots(rows, { query = '', category, location } = {}, descriptions) {
  const words = searchText(query).trim().split(/\s+/).filter(Boolean);
  return rows.filter((lot) => {
    if ((category && lot.category !== category) || (location !== undefined && (lot.location || '') !== location)) return false;
    if (!words.length) return true;
    let description = descriptions?.get(lot);
    if (description === undefined) {
      description = [lot.name, lot.brand, lot.barcode, lot.location, lot.expiry].map(searchText).join(' ');
      descriptions?.set(lot, description);
    }
    return words.every((word) => description.includes(word));
  });
}
