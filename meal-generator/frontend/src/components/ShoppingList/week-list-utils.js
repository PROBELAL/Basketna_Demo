export function readWeekTicks(storage, userId) {
  if (!userId) return { week: '', items: [] };
  try {
    const saved = JSON.parse(storage.getItem(`week-ticks:${userId}`));
    if (saved && typeof saved.week === 'string' && Array.isArray(saved.items)
        && saved.items.every((item) => typeof item === 'string')) return saved;
  } catch {
    // Corrupt or unavailable browser storage should not prevent shopping.
  }
  return { week: '', items: [] };
}

export function writeWeekTicks(storage, value, userId) {
  if (!userId) return;
  try {
    storage.setItem(`week-ticks:${userId}`, JSON.stringify(value));
  } catch {
    // Keep the current session usable when browser storage is unavailable.
  }
}

export function buildWeekListMessage({ list, shopName, stapleName, formatPacks, tr }) {
  const bread = list.outside.find((item) => item.staple === 'bread_baladi');
  return [
    `🛒 Budget Meals · ${shopName(list.shop)}`,
    ...list.aisles.flatMap((aisle) => [
      '',
      tr(`aisle_${aisle.aisle}`),
      ...aisle.lines.map((line) => `☐ ${stapleName(line.staple)}: ${formatPacks(line)}`),
    ]),
    ...(bread ? ['', tr('bakery'), `☐ ${tr('loaves', { n: Math.ceil(bread.qty) })}`] : []),
    ...(list.missing.length ? ['', tr('missing_at_shop', { items: list.missing.map(stapleName).join(' · ') })] : []),
    '',
    `${tr(list.missing.length ? 'known_subtotal' : 'checkout_total')}: ${list.total} ${tr('egp')}`,
  ].join('\n');
}
