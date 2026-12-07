import { sb, esc, peso, dt, dOnly, tm, num, run, rpc, on, modal, confirmBox, badge, saleBadge, pager, isAdmin, toast, uploadProof, signedUrl, hashParams, today, state } from '../core.js';
import { CATS, priceMap, bill, resCounts, sumCounts, guestInputs, wireGuestTotal, countsFromForm, breakdownTable, lineBreakdown } from '../guests.js';

const METHODS = ['Cash', 'GCash', 'Bank Transfer', 'Card'];
const opt = (list, sel) => list.map((m) => `<option ${m === sel ? 'selected' : ''}>${m}</option>`).join('');

export async function list(el) {
  const p = hashParams(); const status = p.get('status') || ''; const page = Math.max(1, +p.get('page') || 1);
  const q = (p.get('q') || '').replace(/[,()%*]/g, ' ').trim();
  let qb = sb.from('reservations').select('id,reservation_number,customer_name,phone,date,time,pax,actual_pax,status,event_type', { count: 'exact' }).order('date', { ascending: false }).order('time', { ascending: false });
  if (status) qb = qb.eq('status', status);
  if (q) qb = qb.or(`customer_name.ilike.%${q}%,reservation_number.ilike.%${q}%,phone.ilike.%${q}%`);
  const { data, count, error } = await qb.range((page - 1) * 25, page * 25 - 1);
  if (error) throw new Error(error.message);
  el.innerHTML = `<div class="d-flex justify-content-between mb-3"><h4>Reservations</h4><div class="d-flex gap-2"><a class="btn btn-outline-success" href="#/reservations/calendar">Calendar</a><a class="btn btn-sv" href="#/reservations/new">+ New</a></div></div>
  <form class="row g-2 mb-3" onsubmit="location.hash='#/reservations?status='+encodeURIComponent(this.status.value)+'&q='+encodeURIComponent(this.q.value);return false">
    <div class="col-md-3"><select name="status" class="form-select"><option value="">All statuses</option>${['Reserved', 'Confirmed', 'Checked In', 'Completed', 'Cancelled', 'No Show'].map((s) => `<option ${s === status ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
    <div class="col-md-6"><input name="q" value="${esc(q)}" class="form-control" placeholder="Name, phone or reservation #"></div><div class="col-md-3"><button class="btn btn-sv">Filter</button></div></form>
  <div class="card"><div class="table-responsive"><table class="table table-hover mb-0"><thead><tr><th>#</th><th>Customer</th><th>Date</th><th>Pax</th><th>Event</th><th>Status</th></tr></thead><tbody>
  ${data.map((r) => `<tr class="clickable" onclick="location.hash='#/reservation/${r.id}'"><td>${esc(r.reservation_number)}</td><td>${esc(r.customer_name)}<br><small class="text-muted">${esc(r.phone || '')}</small></td><td>${dOnly(r.date)} ${tm(r.time)}</td><td>${r.pax}${r.actual_pax ? ` <small class="text-muted">(actual ${r.actual_pax})</small>` : ''}</td><td>${esc(r.event_type || '')}</td><td>${badge(r.status)}</td></tr>`).join('') || '<tr><td colspan=6 class="p-3 text-muted">No reservations.</td></tr>'}
  </tbody></table></div></div>${pager(count || 0, page, 25, `#/reservations?status=${encodeURIComponent(status)}&q=${encodeURIComponent(q)}&page=`)}`;
}

export async function calendar(el) {
  const month = hashParams().get('m') || today().slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate();
  const data = await run(sb.from('reservations').select('id,customer_name,pax,date,time,status').gte('date', `${month}-01`).lte('date', `${month}-${String(days).padStart(2, '0')}`).order('time'));
  const col = { Reserved: 'warning', Confirmed: 'success', 'Checked In': 'primary', Completed: 'success', Cancelled: 'secondary', 'No Show': 'danger' };
  const shift = (d) => { const n = new Date(y, m - 1 + d, 1); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`; };
  let cells = ''.padStart(first.getDay(), ' ').split('').map(() => '<td class="bg-light"></td>');
  for (let d = 1; d <= days; d++) {
    const key = `${month}-${String(d).padStart(2, '0')}`;
    cells.push(`<td style="vertical-align:top;height:90px"><div class="small fw-bold">${d}</div>${data.filter((r) => r.date === key).map((r) => `<a class="badge bg-${col[r.status]} d-block text-start text-wrap mb-1" href="#/reservation/${r.id}">${tm(r.time)} ${esc(r.customer_name)} (${r.pax})</a>`).join('')}</td>`);
  }
  while (cells.length % 7) cells.push('<td class="bg-light"></td>');
  const rows = []; for (let i = 0; i < cells.length; i += 7) rows.push(`<tr>${cells.slice(i, i + 7).join('')}</tr>`);
  el.innerHTML = `<div class="d-flex justify-content-between mb-3"><h4>${first.toLocaleString('en', { month: 'long', year: 'numeric' })}</h4><div class="btn-group">
    <a class="btn btn-outline-success" href="#/reservations/calendar?m=${shift(-1)}">‹</a><a class="btn btn-outline-success" href="#/reservations/calendar?m=${shift(1)}">›</a><a class="btn btn-outline-secondary" href="#/reservations">List</a></div></div>
    <div class="card"><table class="table table-bordered mb-0" style="table-layout:fixed"><thead><tr>${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<th>${d}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

// Rates currently used to bill reservations: the first available buffet package (the same one final_billing() uses).
async function buffetPrices() {
  const rows = await run(sb.from('products').select('id,available,buffet_tiers(tier,price)').eq('is_buffet', true).order('id'));
  const p = rows.find((x) => x.available) || rows[0];
  return p ? priceMap(p.buffet_tiers) : null;
}

// Staff names for "Assigned staff": active login accounts + names an admin/staff added without an account
async function staffNames() {
  const [accts, extra] = await Promise.all([
    run(sb.from('profiles').select('name,username').eq('active', true)).catch(() => []),
    run(sb.from('staff_names').select('name').eq('active', true)).catch(() => []),
  ]);
  const seen = new Map();
  [...accts.map((x) => x.name || x.username), ...extra.map((x) => x.name)].filter(Boolean).forEach((n) => { if (!seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n); });
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}
const NEW_STAFF = '__new__';

export async function create(el) {
  const staff = await staffNames();
  const req = '<span class="text-danger" title="Required">*</span>';
  const staffField = `<select name="assigned_staff" id="staffSel" class="form-select" required><option value="" disabled selected>Select staff…</option>${opt(staff)}<option value="${NEW_STAFF}">+ Add new staff name…</option></select>
    <div id="newStaff" class="input-group mt-2 d-none"><input id="newStaffName" class="form-control" placeholder="New staff name" maxlength="80" autocomplete="off"><button type="button" class="btn btn-outline-success" id="newStaffAdd">Add</button></div>
    <div class="form-text">No login account needed. Admins can rename or hide names under Staff.</div>`;
  el.innerHTML = `<h4 class="mb-1">New reservation</h4><p class="text-muted small mb-3">Fields marked ${req} are required.</p><form id="f" class="card card-body" novalidate><div class="row g-3">
    <div class="col-md-6"><label class="form-label">Customer name ${req}</label><input name="customer_name" class="form-control" required></div>
    <div class="col-md-3"><label class="form-label">Phone number ${req}</label><input name="phone" type="tel" class="form-control" required></div><div class="col-md-3"><label class="form-label">Email</label><input name="email" type="email" class="form-control"></div>
    <div class="col-md-3"><label class="form-label">Date ${req}</label><input name="date" type="date" min="${today()}" class="form-control" required></div>
    <div class="col-md-3"><label class="form-label">Time ${req}</label><input name="time" type="time" class="form-control" required></div>
    <div class="col-md-3"><label class="form-label">Guests (pax) ${req}</label><input name="pax" type="number" min="1" step="1" class="form-control" required></div>
    <div class="col-md-3"><label class="form-label">Event</label><input name="event_type" class="form-control" placeholder="Birthday, wedding…"></div>
    <div class="col-md-3"><label class="form-label">Down payment ${req}</label><input name="down_payment" type="number" min="0.01" step="0.01" class="form-control" required></div>
    <div class="col-md-3"><label class="form-label">Payment method ${req}</label><select name="payment_method" class="form-select" required><option value="" disabled selected>Select method…</option>${opt(METHODS)}</select></div>
    <div class="col-md-3"><label class="form-label">Reference #</label><input name="reference_number" class="form-control"></div>
    <div class="col-md-3"><label class="form-label">Proof of payment</label><input id="proof" type="file" accept="image/*,.pdf" class="form-control"></div>
    <div class="col-md-6"><label class="form-label">Inquiry #</label><input name="inquiry_number" class="form-control"></div><div class="col-md-6"><label class="form-label">Assigned staff ${req}</label>${staffField}</div>
    <div class="col-12"><label class="form-label">Special requests</label><textarea name="special_requests" class="form-control" rows="2"></textarea></div></div>
    <button class="btn btn-sv mt-3 align-self-start">Create reservation</button></form>`;
  const form = el.querySelector('#f');
  const sel = el.querySelector('#staffSel'), box = el.querySelector('#newStaff'), nameIn = el.querySelector('#newStaffName');

  // "+ Add new staff name…" -> type a name -> it is saved (staff_names table) and selected right away
  sel.addEventListener('change', () => { const adding = sel.value === NEW_STAFF; box.classList.toggle('d-none', !adding); if (adding) nameIn.focus(); });
  const addStaff = async () => {
    const btn = el.querySelector('#newStaffAdd'); const name = nameIn.value.trim();
    if (!name) { toast('Enter a staff name.', 'danger'); nameIn.focus(); return; }
    btn.disabled = true;
    try {
      const r = await rpc('add_staff_name', { p_name: name });
      let o = [...sel.options].find((x) => x.value.toLowerCase() === r.name.toLowerCase());
      if (!o) { o = new Option(r.name, r.name); sel.insertBefore(o, sel.querySelector(`[value="${NEW_STAFF}"]`)); }
      sel.value = o.value; sel.classList.remove('is-invalid'); box.classList.add('d-none'); nameIn.value = '';
      toast(`"${r.name}" added and assigned.`);
    } catch (err) { toast(err.message, 'danger'); } finally { btn.disabled = false; }
  };
  el.querySelector('#newStaffAdd').onclick = addStaff;
  nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addStaff(); } });

  const LABELS = { customer_name: 'Customer name', phone: 'Phone number', date: 'Reservation date', time: 'Reservation time', pax: 'Number of guests', down_payment: 'Down payment', payment_method: 'Payment method', assigned_staff: 'Assigned staff' };
  // Returns the first problem found (and highlights every offending field), or null when the form is good.
  const validate = (f) => {
    const bad = {};
    ['customer_name', 'phone', 'date', 'time', 'assigned_staff', 'payment_method'].forEach((k) => { if (!String(f[k] ?? '').trim()) bad[k] = `${LABELS[k]} is required.`; });
    if (f.assigned_staff === NEW_STAFF) bad.assigned_staff = 'Type the new staff name and press Add (or pick an existing name).';
    if (!bad.phone && String(f.phone).replace(/\D/g, '').length < 7) bad.phone = 'Enter a valid phone number.';
    if (!bad.date && f.date < today()) bad.date = 'Reservation date cannot be in the past.';
    if (!(Number.isInteger(+f.pax) && +f.pax >= 1)) bad.pax = f.pax === '' ? `${LABELS.pax} is required.` : 'Number of guests must be a whole number of at least 1.';
    if (String(f.down_payment).trim() === '') bad.down_payment = `${LABELS.down_payment} is required.`;
    else if (!(num(f.down_payment) > 0)) bad.down_payment = 'Down payment must be greater than zero.';
    form.querySelectorAll('.form-control,.form-select').forEach((i) => i.classList.toggle('is-invalid', !!bad[i.name]));
    const first = Object.keys(bad)[0];
    if (first) form.querySelector(`[name=${first}]`)?.focus();
    return first ? bad[first] : null;
  };
  form.onsubmit = async (e) => {
    e.preventDefault(); const btn = e.submitter || form.querySelector('button'); if (btn.disabled) return;
    const f = Object.fromEntries(new FormData(form));
    const problem = validate(f);
    if (problem) { toast(problem, 'danger'); return; }
    btn.disabled = true;
    try {
      ['customer_name', 'phone', 'assigned_staff'].forEach((k) => (f[k] = f[k].trim()));
      f.pax = +f.pax; f.down_payment = num(f.down_payment);
      const id = await rpc('create_reservation', { p: f });
      const file = el.querySelector('#proof').files[0];
      if (file) { const path = await uploadProof(file, 'reservations'); await run(sb.from('reservation_attachments').insert({ reservation_id: id, file_path: path })); }
      toast('Reservation created.'); location.hash = '#/reservation/' + id;
    } catch (err) { toast(err.message, 'danger'); btn.disabled = false; }
  };
}

// Check-in / edit-guests modal: the seven categories with a live "Total actual pax"
async function guestModal(r, { title, okText, fn, counts }) {
  const prices = await buffetPrices();
  const w = modal({ title, okText, size: 'modal-lg',
    body: `<p class="small text-muted mb-2">Reserved: <strong>${r.pax}</strong> guests. Enter the people who actually arrived, by category. Birthday Celebrant and Free guests are counted in the total but not charged.</p>${guestInputs(counts || {}, prices)}`,
    onOk: async (f) => {
      const c = countsFromForm(f);
      if (sumCounts(c) < 1) throw new Error('Enter at least 1 guest.');
      const res = await rpc(fn, { p_id: r.id, p: c });
      toast(`${okText === 'Check in' ? 'Checked in' : 'Saved'} — ${res.actual_pax} of ${res.reserved_pax} reserved guests.`);
    } });
  wireGuestTotal(w, r.pax);
  return w;
}

export async function detail(el, { id }) {
  const r = await run(sb.from('reservations').select('*, reservation_payments(*), reservation_attachments(*), sales(id,sale_number,status,total,subtotal,discount,created_at,sale_items(*))').eq('id', id).maybeSingle());
  if (!r) { el.innerHTML = '<h4>Reservation not found</h4>'; return; }
  const verified = r.reservation_payments.filter((p) => p.status === 'Verified' && p.payment_type === 'down_payment').reduce((a, p) => a + num(p.amount), 0);
  const verifiedAll = r.reservation_payments.filter((p) => p.status === 'Verified').reduce((a, p) => a + num(p.amount), 0);
  const act = (a, label, cls, show) => (show ? `<button class="btn btn-${cls}" data-act="${a}">${label}</button>` : '');
  const counts = resCounts(r);
  const arrived = r.status === 'Checked In' || r.status === 'Completed';
  const sale = (r.sales || []).filter((x) => x.status !== 'voided').sort((a, b) => b.id - a.id)[0];
  const line = sale?.sale_items?.find((i) => i.is_buffet);
  const lb = line ? lineBreakdown(line) : null;          // prices exactly as they were when the bill was made
  const livePrices = r.status === 'Checked In' && counts ? await buffetPrices() : null;

  const guestsCard = !arrived ? '' : `<div class="card mt-3"><div class="card-header d-flex justify-content-between align-items-center"><span>Guests who arrived</span>
      ${r.status === 'Checked In' && !r.billing_requires_approval ? `<button class="btn btn-sm btn-outline-success" data-act="guests">${counts ? 'Edit guest breakdown' : 'Record guest breakdown'}</button>` : ''}</div>
    <div class="card-body">
      <div class="d-flex justify-content-between"><span>Reserved pax</span><strong>${r.pax}</strong></div>
      <div class="d-flex justify-content-between mb-2"><span>Total actual pax</span><strong>${r.actual_pax ?? '—'}</strong></div>
      ${lb && lb.pax ? breakdownTable(lb.counts, lb.prices || null)
        : counts ? breakdownTable(counts, livePrices)
        : `<div class="alert alert-warning mb-0 py-2 small">No category breakdown was recorded for this check-in (it happened before categories existed). ${r.status === 'Checked In' ? 'Record the breakdown before final billing — nothing is assumed.' : 'The total above is the head count that was saved.'}</div>`}
    </div></div>`;

  el.innerHTML = `<div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2"><h4 class="mb-0">${esc(r.reservation_number)} ${badge(r.status)}</h4><div class="d-flex gap-2 flex-wrap">
    ${act('confirm', 'Confirm', 'success', r.status === 'Reserved')}${act('checkin', 'Check in', 'primary', r.status === 'Confirmed')}
    ${r.status === 'Checked In' ? `<a class="btn btn-sv" href="#/reservation/${r.id}/billing">Final billing</a>` : ''}
    ${sale ? `<a class="btn btn-outline-secondary" href="#/sale/${sale.id}"><i class="bi bi-receipt"></i> Sale / receipt</a>` : ''}
    ${act('no_show', 'No show', 'outline-danger', ['Reserved', 'Confirmed'].includes(r.status))}${act('cancel', 'Cancel', 'outline-secondary', ['Reserved', 'Confirmed'].includes(r.status))}</div></div>
  ${r.billing_requires_approval ? '<div class="alert alert-warning">Final bill is waiting for admin approval (see Approvals).</div>' : ''}
  <div class="row g-3"><div class="col-lg-6"><div class="card"><div class="card-body">
    <div><strong>${esc(r.customer_name)}</strong> · ${esc(r.phone || '')} ${esc(r.email || '')}</div><div>${dOnly(r.date)} at ${tm(r.time)} · ${r.pax} reserved${r.actual_pax ? ` · <strong>${r.actual_pax} actual</strong>` : ''}</div>
    <div>Event: ${esc(r.event_type || '—')}</div><div>Assigned staff: ${esc(r.assigned_staff || '—')}</div><div>Inquiry #: ${esc(r.inquiry_number || '—')}</div>
    ${r.confirmed_by ? `<div>Confirmed by ${esc(r.confirmed_by)} on ${dt(r.date_confirmed)}</div>` : ''}${r.arrival_time ? `<div>Arrived ${dt(r.arrival_time)}</div>` : ''}
    <div class="mt-2"><em>${esc(r.special_requests || '')}</em></div>
    ${r.status === 'Completed' ? `<hr><div>Total bill: <strong>${peso(r.total_bill)}</strong></div><div>Down payment deducted: ${peso(Math.min(verified, num(r.total_bill)))}</div><div>Remaining balance: ${peso(r.remaining_balance)}</div>` : ''}</div></div>${guestsCard}</div>
  <div class="col-lg-6"><div class="card"><div class="card-header">Payments <span class="float-end">Verified: ${peso(verifiedAll)}</span></div><table class="table mb-0"><tbody>
    ${r.reservation_payments.map((p) => `<tr><td>${esc(p.payment_type.replace('_', ' '))}<br><small class="text-muted">${esc(p.method)} ${esc(p.reference_number || '')}</small></td><td>${peso(p.amount)}</td><td>${badge(p.status)}</td>
      <td>${isAdmin() && p.status === 'Pending' ? `<button class="btn btn-sm btn-success" data-pay="${p.id}|Verified">Verify</button> <button class="btn btn-sm btn-outline-danger" data-pay="${p.id}|Rejected">Reject</button>` : ''}</td></tr>`).join('') || '<tr><td class="text-muted p-3">No payments recorded.</td></tr>'}
    </tbody></table>
    <div class="card-body border-top"><strong>Attachments</strong>${r.reservation_attachments.map((a) => `<div><a href="#" data-proof="${esc(a.file_path)}">View proof</a></div>`).join('') || '<div class="text-muted small">None</div>'}
    <input type="file" id="up" accept="image/*,.pdf" class="form-control form-control-sm mt-2"></div></div></div></div>`;
  on(el, 'click', '[data-act]', async (e, t) => {
    const a = t.dataset.act;
    if (a === 'checkin') { await guestModal(r, { title: `Check in — ${r.customer_name}`, okText: 'Check in', fn: 'reservation_checkin' }).then((w) => w.addEventListener('hidden.bs.modal', () => detail(el, { id }))); return; }
    if (a === 'guests') { await guestModal(r, { title: counts ? 'Edit guest breakdown' : 'Record guest breakdown', okText: 'Save', fn: 'update_checkin_guests', counts }).then((w) => w.addEventListener('hidden.bs.modal', () => detail(el, { id }))); return; }
    if (['cancel', 'no_show'].includes(a)) return confirmBox(`Mark this reservation as ${a.replace('_', ' ')}?`, async () => { await rpc('reservation_action', { p_id: r.id, p_action: a }); detail(el, { id }); });
    await rpc('reservation_action', { p_id: r.id, p_action: a }); toast('Updated.'); detail(el, { id });
  });
  on(el, 'click', '[data-pay]', async (e, t) => { const [pid, st] = t.dataset.pay.split('|'); await rpc('verify_reservation_payment', { p_payment: +pid, p_status: st }); detail(el, { id }); });
  on(el, 'click', '[data-proof]', async (e, t) => { e.preventDefault(); window.open(await signedUrl(t.dataset.proof), '_blank', 'noopener'); });
  on(el, 'change', '#up', async (e, t) => { const path = await uploadProof(t.files[0], 'reservations'); if (path) { await run(sb.from('reservation_attachments').insert({ reservation_id: r.id, file_path: path })); toast('Uploaded.'); detail(el, { id }); } });
}

export async function billing(el, { id }) {
  const r = await run(sb.from('reservations').select('*, reservation_payments(*)').eq('id', id).maybeSingle());
  if (!r || r.status !== 'Checked In') { el.innerHTML = '<div class="alert alert-warning">Only a Checked In reservation can be billed.</div><a href="#/reservations">Back</a>'; return; }
  const counts = resCounts(r);
  if (!counts) {
    el.innerHTML = `<h4 class="mb-3">Final billing — ${esc(r.reservation_number)}</h4><div class="alert alert-warning" style="max-width:560px">This reservation was checked in before guest categories existed, so there is no breakdown to bill from.
      Open the reservation and use <strong>Record guest breakdown</strong> first.</div><a class="btn btn-sv" href="#/reservation/${r.id}">Open reservation</a>`;
    return;
  }
  const prices = await buffetPrices();
  if (!prices) { el.innerHTML = '<div class="alert alert-warning">No buffet package is set up, so the bill cannot be calculated. An admin can add one under Menu / Products.</div>'; return; }
  const dp = r.reservation_payments.filter((p) => p.status === 'Verified').reduce((a, p) => a + num(p.amount), 0);
  const pend = r.reservation_payments.filter((p) => p.status === 'Pending').reduce((a, p) => a + num(p.amount), 0);
  const b = bill(prices, counts); const calc = b.subC / 100;
  el.innerHTML = `<h4 class="mb-3">Final billing — ${esc(r.reservation_number)}</h4><div class="card card-body" style="max-width:640px">
    <div><strong>${esc(r.customer_name)}</strong> · reserved ${r.pax} · <strong>actual ${b.pax}</strong></div>
    <div class="table-responsive mt-2"><table class="table table-sm mb-2"><thead><tr><th>Category</th><th class="text-end">Rate</th><th class="text-end">Qty</th><th class="text-end">Amount</th></tr></thead><tbody>
      ${b.lines.filter((l) => l.qty > 0).map((l) => `<tr><td>${l.label}</td><td class="text-end">${peso(l.unit / 100)}</td><td class="text-end">${l.qty}</td><td class="text-end">${peso(l.sub / 100)}</td></tr>`).join('')}
      <tr class="fw-semibold"><td colspan="2">Total actual pax</td><td class="text-end">${b.pax}</td><td class="text-end">${peso(calc)}</td></tr></tbody></table></div>
    <div class="d-flex justify-content-between"><span>Total bill (calculated)</span><strong>${peso(calc)}</strong></div>
    <div class="d-flex justify-content-between"><span>Less: verified down payment</span><strong>− ${peso(Math.min(dp, calc))}</strong></div>
    <div class="d-flex justify-content-between border-top pt-1 mt-1 fs-5"><span>Balance due</span><strong id="bal">${peso(Math.max(0, calc - dp))}</strong></div>
    ${pend ? `<div class="text-warning small">+${peso(pend)} down payment still pending verification — not deducted.</div>` : ''}
    <form id="f" class="mt-3"><label class="form-label">Discount <small class="text-muted">(optional — percentage or peso amount; staff discounts over half the bill need admin approval)</small></label>
    <div class="input-group mb-2"><select id="dtype" class="form-select" style="max-width:5.5rem"><option value="pct">%</option><option value="amt">₱</option></select><input id="dval" type="number" min="0" step="0.01" value="0" class="form-control"></div>
    <label class="form-label">Total bill</label>
    <input name="total" type="number" step="0.01" min="0" value="${calc.toFixed(2)}" class="form-control mb-2" readonly>
    <label class="form-label">Amount paid now</label><input name="paid" type="number" step="0.01" min="0" value="${Math.max(0, calc - dp).toFixed(2)}" class="form-control mb-1" required>
    <div class="small mb-2" id="chg"></div>
    <label class="form-label">Method</label><select name="method" class="form-select mb-2">${opt([...METHODS, 'Mixed Payment'])}</select>
    <label class="form-label">Reference # (GCash / bank transfer)</label><input name="ref" class="form-control mb-3"><button class="btn btn-sv">Complete & bill</button></form></div>`;
  const totalIn = el.querySelector('[name=total]'), paidIn = el.querySelector('[name=paid]');
  let paidTouched = false; paidIn.addEventListener('input', () => { paidTouched = true; upd(); });
  function upd() {
    const t = num(totalIn.value), due = Math.max(0, t - dp);
    el.querySelector('#bal').textContent = peso(due);
    if (!paidTouched) paidIn.value = due.toFixed(2);
    const diff = num(paidIn.value) - due;
    el.querySelector('#chg').textContent = diff > 0.004 ? `Change: ${peso(diff)}` : diff < -0.004 ? `Short by ${peso(-diff)}` : '';
  }
  const dtype = el.querySelector('#dtype'), dval = el.querySelector('#dval');
  function applyDiscount() {   // total = calculated bill - discount (never below 0)
    const v = Math.max(0, num(dval.value)); const d = dtype.value === 'amt' ? Math.min(calc, v) : calc * Math.min(100, v) / 100;
    totalIn.value = Math.max(0, Math.round((calc - d) * 100) / 100).toFixed(2); upd();
  }
  dtype.addEventListener('change', applyDiscount); dval.addEventListener('input', applyDiscount); upd();
  el.querySelector('#f').onsubmit = async (e) => {
    e.preventDefault(); const btn = e.submitter; btn.disabled = true;
    try {
      const f = Object.fromEntries(new FormData(e.target));
      // unchanged total -> let the server calculate it from the guest breakdown (never trust the browser's arithmetic)
      const same = Math.round(num(f.total) * 100) === b.subC;
      const res = await rpc('final_billing', { p_id: r.id, p_total: same ? null : num(f.total), p_paid: num(f.paid), p_method: f.method, p_ref: f.ref });
      toast(res.requires_approval ? 'Total looks low — sent to an admin for approval.' : 'Reservation completed.', res.requires_approval ? 'warning' : 'success');
      location.hash = '#/sale/' + res.sale_id;
    } catch (err) { toast(err.message, 'danger'); btn.disabled = false; }
  };
}
