// Both budget views use the same priority order. Carry only unspent cash.
export function installments(lines, months) {
  const queue = lines.map((line) => ({ ...line }));
  let carry = 0;
  const schedule = months.map((m) => {
    const available = m.allowance + carry;
    const start = Math.max(0, available - m.cost);
    let left = start;
    const purchases = [];
    while (queue.length) {
      const line = queue[0];
      if (!line.count) {
        queue.shift();
        continue;
      }
      if (!(line.price > 0)) break;
      const count = Math.min(line.count, Math.floor(left / line.price));
      if (!count) break;
      purchases.push({ ...line, count });
      line.count -= count;
      left -= line.price * count;
      if (!line.count) queue.shift();
    }
    const result = { ...m, available, carry, purchases, planned: start - left, balance: left };
    carry = left;
    return result;
  });
  return { months: schedule, remaining: queue };
}
