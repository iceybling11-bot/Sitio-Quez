// Guest categories shared by POS, reservation check-in / billing, sales history, receipts, dashboard and reports.
// The database (guest_prices / calc_guest_bill / checkout / final_billing) is the source of truth for money;
// the helpers here only PREVIEW the same arithmetic in the browser (whole centavos, so sums never drift).
import { num, peso, esc } from './core.js';

export const CATS = [
  { key: 'adult',    label: 'Adult',              sale: 'buffet_adult',     res: 'actual_adult',    rate: 599.0 },
  { key: 'senior',   label: 'Senior Citizen',     sale: 'buffet_senior',    res: 'actual_senior',   rate: 479.2 },
  { key: 'pwd',      label: 'PWD',                sale: 'buffet_pwd',       res: 'actual_pwd',      rate: 479.2 },
  { key: 'kids',     label: 'Kids',               sale: 'buffet_kids',      res: 'actual_kids',     rate: 449.0 },
  { key: 'kids_pwd', label: 'Kids PWD',           sale: 'buffet_kids_pwd',  res: 'actual_kids_pwd', rate: 359.2 },
  { key: 'birthday', label: 'Birthday Celebrant', sale: 'buffet_birthday',  res: 'actual_birthday', rate: 0, free: true },
  { key: 'free',     label: 'Free',               sale: 'buffet_free',      res: 'actual_free',     rate: 0, free: true },
];
export const catLabel = (k) => CATS.find((c) => c.key === k)?.label || k;
export const cents = (n) => Math.round((num(n) + Number.EPSILON) * 100);

// buffet_tiers rows [{tier, price}] -> { adult: 599, ... }. Birthday Celebrant and Free are never charged.
export function priceMap(tiers = []) {
  const m = {};
  CATS.forEach((c) => { m[c.key] = c.free ? 0 : num(tiers.find((t) => t.tier === c.key)?.price); });
  return m;
}
// sale_items row -> { adult, ... }
export const saleCounts = (it) => Object.fromEntries(CATS.map((c) => [c.key, Math.max(0, parseInt(it?.[c.sale], 10) || 0)]));
// reservations row -> counts, or null when no breakdown was recorded (older check-ins; nothing is guessed)
export const resCounts = (r) => (CATS.some((c) => r?.[c.res] == null) ? null : Object.fromEntries(CATS.map((c) => [c.key, +r[c.res]])));
export const sumCounts = (c) => CATS.reduce((a, x) => a + (+c?.[x.key] || 0), 0);

// Preview of the server calculation. prices in pesos, result in centavos.
export function bill(prices, counts) {
  const lines = CATS.map((c) => {
    const unit = cents(prices[c.key]); const qty = +counts[c.key] || 0;
    return { ...c, unit, qty, sub: unit * qty };
  });
  const subC = lines.reduce((a, l) => a + l.sub, 0);
  const g = (k) => +counts[k] || 0;
  const savC = (cents(prices.adult) - cents(prices.senior)) * g('senior') + (cents(prices.adult) - cents(prices.pwd)) * g('pwd')
             + (cents(prices.kids) - cents(prices.kids_pwd)) * g('kids_pwd');
  return { lines, subC, savC, pax: sumCounts(counts) };
}

// "Adult 2 · Senior Citizen 1 · ..." (non-zero only)
export const countsText = (c) => CATS.filter((x) => +c?.[x.key] > 0).map((x) => `${x.label} ${c[x.key]}`).join(' · ') || '—';

// Number inputs for the 7 categories (used by the check-in modal)
export function guestInputs(values = {}, prices = null) {
  return `<div class="row g-2">${CATS.map((c) => `<div class="col-6"><label class="form-label small mb-0">${c.label}${prices ? ` <span class="text-muted">(${peso(prices[c.key])})</span>` : ''}</label>
    <input type="number" inputmode="numeric" min="0" step="1" name="${c.key}" value="${+values[c.key] || 0}" class="form-control" data-gi></div>`).join('')}</div>
    <div class="alert alert-light border mt-3 mb-0 py-2" data-gtotal></div>`;
}
// Keeps the "Total actual pax" line live while the user types.
export function wireGuestTotal(root, reserved) {
  const upd = () => {
    const c = Object.fromEntries([...root.querySelectorAll('[data-gi]')].map((i) => [i.name, Math.max(0, parseInt(i.value || '0', 10) || 0)]));
    const t = sumCounts(c); const box = root.querySelector('[data-gtotal]');
    box.innerHTML = `Total actual pax: <strong>${t}</strong>${reserved ? ` <span class="text-muted">· reserved ${reserved}</span>` : ''}` +
      (reserved && t > reserved ? ` <span class="text-warning">(${t - reserved} more than reserved)</span>` : reserved && t && t < reserved ? ` <span class="text-muted">(${reserved - t} fewer than reserved)</span>` : '');
  };
  root.addEventListener('input', upd); upd();
}
export const countsFromForm = (f) => Object.fromEntries(CATS.map((c) => [c.key, Math.max(0, parseInt(f[c.key] || '0', 10) || 0)]));

// Small read-only table of a breakdown, optionally with unit prices
export function breakdownTable(counts, prices = null) {
  const rows = CATS.filter((c) => +counts[c.key] > 0).map((c) => `<tr><td>${c.label}</td>${prices ? `<td class="text-end">${peso(prices[c.key])}</td>` : ''}<td class="text-end">${+counts[c.key] || 0}</td>${prices ? `<td class="text-end">${peso(prices[c.key] * (+counts[c.key] || 0))}</td>` : ''}</tr>`).join('');
  return `<table class="table table-sm mb-0"><thead><tr><th>Category</th>${prices ? '<th class="text-end">Rate</th>' : ''}<th class="text-end">Qty</th>${prices ? '<th class="text-end">Amount</th>' : ''}</tr></thead><tbody>${rows}
    <tr class="fw-semibold"><td>Total pax</td>${prices ? '<td></td>' : ''}<td class="text-end">${sumCounts(counts)}</td>${prices ? '<td></td>' : ''}</tr></tbody></table>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Sale lines, receipts, CSV
// ---------------------------------------------------------------------------------------------------------------
export const SALE_ITEM_COLS = 'quantity,line_total,is_buffet,buffet_adult,buffet_senior,buffet_pwd,buffet_kids,buffet_kids_pwd,buffet_birthday,buffet_free,buffet_prices';

// One buffet sale line -> { counts, pax, prices, source }.
//  prices come from the snapshot saved WITH the sale (source 'saved'). Older sales have no snapshot; for those the
//  package's current prices are used only when they reproduce the amount that was really charged (source 'current'),
//  otherwise prices stay null and only the head counts are shown. Nothing is guessed.
export function lineBreakdown(it, fallbackPrices = null) {
  const counts = saleCounts(it); const pax = sumCounts(counts);
  if (it?.buffet_prices) return { counts, pax, source: 'saved', prices: Object.fromEntries(CATS.map((c) => [c.key, c.free ? 0 : num(it.buffet_prices[c.key])])) };
  if (fallbackPrices && pax) {
    const t = CATS.reduce((a, c) => a + cents(fallbackPrices[c.key]) * counts[c.key], 0);
    if (Math.abs(t - cents(it.line_total)) <= 1) return { counts, pax, source: 'current', prices: fallbackPrices };
  }
  return { counts, pax, source: null, prices: null };
}

// Guests on a sale for reports / CSV. Reservation bills made before categories existed only know a head count
// ("unclassified"); it is counted in the total but never assigned to a category.
export function saleGuests(items = []) {
  const c = Object.fromEntries(CATS.map((x) => [x.key, 0])); let unclassified = 0;
  for (const it of items) {
    if (it.is_buffet) CATS.forEach((x) => { c[x.key] += Math.max(0, parseInt(it[x.sale], 10) || 0); });
    else unclassified += Math.max(0, parseInt(it.quantity, 10) || 0);
  }
  return { ...c, unclassified, total: sumCounts(c) + unclassified };
}
export const GUEST_CSV_HEADERS = ['Total pax', ...CATS.map((c) => c.label), 'No breakdown (older record)', 'Rates used (per guest)'];
export function guestCsvCols(items = []) {
  const g = saleGuests(items);
  const snap = items.find((i) => i.is_buffet && i.buffet_prices)?.buffet_prices;
  const rates = snap ? CATS.filter((c) => !c.free).map((c) => `${c.label} ${num(snap[c.key]).toFixed(2)}`).join(' | ') : '';
  return [g.total, ...CATS.map((c) => g[c.key]), g.unclassified, rates];
}
export const countsOrNull = resCounts;
export const UNCLASSIFIED_LABEL = 'No breakdown (older records)';
