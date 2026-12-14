/** "₹1,25,000" the Indian way; paise only when there are some. */
export function rupees(amount: number): string {
  const [whole, paise] = Math.abs(amount).toFixed(2).split('.');
  const last = whole.slice(-3);
  const head = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  const text = head ? `${head},${last}` : last;
  return `${amount < 0 ? '-' : ''}₹${text}${paise === '00' ? '' : `.${paise}`}`;
}
