import { rpc, run, sb, esc, peso, dt, num, saleBadge, today } from '../core.js';

export default async function (el) {
  const [s, recent] = await Promise.all([
    rpc('dashboard_stats'),
    run(sb.from('sales').select('id,sale_number,customer_name,total,status,created_at').order('created_at', { ascending: false }).limit(8)),
  ]);
  if (!s.today_customers) {
    el.innerHTML = '<div class="alert alert-warning"><strong>Database update needed.</strong> The website is updated but the database is not. In Supabase open <em>SQL Editor</em>, paste and run <code>supabase/migrations/2026-12-04_guest_categories.sql</code>, then reload this page. Your existing data is not touched.</div>';
    return;
  }
  // "today" comes from the server (Philippine time) so the upcoming list can't drift with the device's clock
  const upcoming = await run(sb.from('reservations').select('id,customer_name,pax,date,time,status,event_type').in('status', ['Reserved', 'Confirmed'])
    .gte('date', s.today).order('date').order('time').limit(6));

  const stat = (label, val, icon) => `<div class="col-6 col-md-4 col-xl-2"><div class="card card-stat h-100"><div class="card-body py-3">
    <div class="text-muted small"><i class="bi bi-${icon}"></i> ${label}</div><div class="fs-5 fw-bold">${val}</div></div></div></div>`;

  // ---- Today's customers: people who actually entered (walk-in POS + checked-in reservations), not bookings ----
  const c = s.today_customers;
  const tile = (label, n, cls = '') => `<div class="col-6 col-md-4"><div class="guest-tile ${cls}"><div class="small text-muted">${label}</div><div class="fs-4 fw-bold">${num(n)}</div></div></div>`;
  const seniorPwd = num(c.senior) + num(c.pwd);
  const dayLabel = new Date(s.today + 'T00:00:00').toLocaleDateString('en-PH', { dateStyle: 'full' });

  el.innerHTML = `<h4 class="mb-3">Dashboard</h4>
  <div class="row g-3 mb-4">
    ${stat("Today's Sales (paid)", peso(s.today_sales), 'cash-coin')}${stat('This Month', peso(s.monthly), 'calendar3')}
    ${stat("Today's Reservations", s.today_reservations, 'calendar-check')}
    ${stat('Upcoming', s.upcoming, 'clock-history')}${stat('Low Stock Items', s.low_stock, 'exclamation-triangle')}
  </div>

  <div class="card mb-4" id="todays-customers"><div class="card-header d-flex justify-content-between flex-wrap gap-1">
    <span><i class="bi bi-people"></i> <strong>Today's Customers</strong> — actual pax who entered</span>
    <span class="small text-muted">${esc(dayLabel)} · Philippine time</span></div>
    <div class="card-body"><div class="row g-3">
      <div class="col-lg-6"><div class="row g-2">
        ${tile('Adult', c.adult)}${tile('Senior / PWD', seniorPwd)}${tile('Kids', c.kids)}
        ${tile('Kids PWD', c.kids_pwd)}${tile('Birthday', c.birthday)}${tile('Free', c.free)}
        <div class="col-12"><div class="guest-tile guest-total d-flex justify-content-between align-items-center"><span class="fw-semibold">Total Actual Pax</span><span class="fs-3 fw-bold" id="tc-total">${num(c.total)}</span></div></div>
      </div>
      <div class="small text-muted mt-2">Senior ${num(c.senior)} · PWD ${num(c.pwd)} &nbsp;|&nbsp; Walk-in POS: <strong>${num(c.walkin_total)}</strong> · Checked-in reservations: <strong>${num(c.reservation_total)}</strong> (${num(c.reservation_arrivals)} ${num(c.reservation_arrivals) === 1 ? 'party' : 'parties'})</div>
      ${num(c.unclassified) ? `<div class="small text-warning mt-1"><i class="bi bi-info-circle"></i> ${num(c.unclassified)} guest(s) from older check-ins are included in the total but were checked in before categories existed, so they have no breakdown.</div>` : ''}
      <div class="small text-muted mt-1">Reservations that have not arrived are not counted. A reservation's guests are counted once, at check-in — final billing does not add them again. Voided sales are excluded.</div></div>
      <div class="col-lg-6"><canvas id="c3" height="170" aria-label="Guest distribution today"></canvas></div>
    </div>
    <hr>
    <div class="row g-2 text-center">
      <div class="col-6 col-md-3"><div class="small text-muted">Customers entered</div><div class="fs-5 fw-bold">${num(c.total)}</div></div>
      <div class="col-6 col-md-3"><div class="small text-muted">Today's sales (paid)</div><div class="fs-5 fw-bold">${peso(s.today_sales)}</div></div>
      <div class="col-6 col-md-2"><div class="small text-muted">Paid transactions</div><div class="fs-5 fw-bold">${num(s.today_paid_transactions)}</div></div>
      <div class="col-6 col-md-2"><div class="small text-muted">Checked in, not yet billed</div><div class="fs-5 fw-bold">${num(s.today_checked_in_unbilled)}</div></div>
      <div class="col-6 col-md-1"><div class="small text-muted">Awaiting approval</div><div class="fs-5 fw-bold">${num(s.today_pending_approval)}</div></div>
      <div class="col-6 col-md-1"><div class="small text-muted">Voided</div><div class="fs-5 fw-bold">${num(s.today_voided)}</div></div>
    </div></div></div>

  <p class="text-muted">Best seller this month: <strong>${esc(s.best_seller)}</strong></p>
  <div class="row g-3 mb-4">
    <div class="col-lg-8"><div class="card"><div class="card-header">Sales — last 7 days (paid)</div><div class="card-body"><canvas id="c1" height="110"></canvas></div></div></div>
    <div class="col-lg-4"><div class="card"><div class="card-header">Reservation bookings by status <small class="text-muted">(bookings, not customers)</small></div><div class="card-body"><canvas id="c2"></canvas></div></div></div>
  </div>
  <div class="row g-3">
    <div class="col-lg-7"><div class="card"><div class="card-header">Recent sales</div><div class="table-responsive"><table class="table table-sm mb-0">
      <thead><tr><th>#</th><th>Customer</th><th>Total</th><th>Status</th><th>When</th></tr></thead><tbody>
      ${recent.map((r) => `<tr><td><a href="#/sale/${r.id}">${esc(r.sale_number)}</a></td><td>${esc(r.customer_name)}</td><td>${peso(r.total)}</td><td>${saleBadge(r.status)}</td><td>${dt(r.created_at)}</td></tr>`).join('') || '<tr><td colspan=5 class="text-muted">No sales yet.</td></tr>'}
      </tbody></table></div></div></div>
    <div class="col-lg-5"><div class="card"><div class="card-header">Upcoming reservations</div><ul class="list-group list-group-flush">
      ${upcoming.map((r) => `<li class="list-group-item"><a href="#/reservation/${r.id}">${esc(r.customer_name)}</a> · ${r.pax} pax<br><small class="text-muted">${r.date} ${esc(r.time.slice(0, 5))} ${esc(r.event_type || '')}</small></li>`).join('') || '<li class="list-group-item text-muted">None scheduled.</li>'}
    </ul></div></div></div>`;

  new Chart(el.querySelector('#c1'), { type: 'bar', data: { labels: s.sales_chart.map((x) => x.label), datasets: [{ label: 'PHP', data: s.sales_chart.map((x) => num(x.total)), backgroundColor: '#2f7a4f' }] }, options: { plugins: { legend: { display: false } } } });
  new Chart(el.querySelector('#c2'), { type: 'doughnut', data: { labels: s.reservation_chart.map((x) => x.label), datasets: [{ data: s.reservation_chart.map((x) => x.count), backgroundColor: ['#f0ad4e', '#2f7a4f', '#0d6efd', '#198754', '#6c757d', '#dc3545'] }] } });
  const dist = [['Adult', c.adult, '#2f7a4f'], ['Senior', c.senior, '#0d6efd'], ['PWD', c.pwd, '#6610f2'], ['Kids', c.kids, '#f0ad4e'], ['Kids PWD', c.kids_pwd, '#d63384'], ['Birthday', c.birthday, '#0dcaf0'], ['Free', c.free, '#6c757d']];
  if (num(c.unclassified)) dist.push(['No breakdown', c.unclassified, '#adb5bd']);
  new Chart(el.querySelector('#c3'), { type: 'bar', data: { labels: dist.map((d) => d[0]), datasets: [{ label: 'Guests', data: dist.map((d) => num(d[1])), backgroundColor: dist.map((d) => d[2]) }] },
    options: { plugins: { legend: { display: false }, title: { display: true, text: 'Guest distribution today' } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } } });
}
