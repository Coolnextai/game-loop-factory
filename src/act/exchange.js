// Preview a transfer without owning either side of it. price(index) and
// fits(quantity) are pure. Money is in whole units. Only partial=true may
// return a shorter prefix. The caller commits the result once, synchronously.
export function quoteTrade({ quantity = 1, stock = Infinity, funds = Infinity, price, fits = () => true, partial = false }) {
  let n = 0, total = 0;
  const stop = reason => ({ n: partial ? n : 0, total: partial ? total : 0, reason });
  const valid = v => Number.isSafeInteger(v) && v >= 0;
  if (!valid(quantity) || !quantity || (stock !== Infinity && !valid(stock)) ||
      (funds !== Infinity && !valid(funds)) || typeof fits !== 'function') return stop('invalid');
  if (!partial && quantity > stock) return stop('stock');
  if (!partial && typeof price !== 'function') {
    total = price * quantity;
    if (!valid(price) || !valid(total)) return stop('invalid');
    if (total > funds) return stop('funds');
    if (!fits(quantity)) return stop('capacity');
    return { n: quantity, total, reason: null };
  }
  while (n < quantity) {
    if (n >= stock) return stop('stock');
    const unit = typeof price === 'function' ? price(n) : price;
    if (!valid(unit) || !valid(total + unit)) return { n: 0, total: 0, reason: 'invalid' };
    if (total + unit > funds) return stop('funds');
    if (!fits(n + 1)) return stop('capacity');
    n++;
    total += unit;
  }
  return { n, total, reason: null };
}
