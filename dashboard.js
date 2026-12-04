// Dashboard: period stats, revenue overview chart, top services breakdown and summary cards.
const db = salonDb

let bills = []
let expenses = []
let clients = []
let staff = []
let services = []
let products = []
let revenueChart = null
let serviceChart = null

const PURPLES = ['#1e88e5', '#6ec0f7', '#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#94a3b8']

function inr(n) {
  return '₹' + (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function showToast(message, type = 'info') {
  const toast = document.createElement('div')
  toast.className = `toast toast-${type}`
  toast.textContent = message
  document.body.appendChild(toast)
  setTimeout(() => toast.classList.add('show'), 10)
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300) }, 3000)
}

function toggleNavbar() {
  const navbar = document.getElementById('mainNavbar')
  const toggle = document.getElementById('mobileToggleBtn')
  const overlay = document.getElementById('navbarOverlay')
  if (!navbar) return
  const showing = navbar.classList.contains('show')
  navbar.classList.toggle('show', !showing)
  navbar.classList.toggle('hidden', showing)
  if (toggle) toggle.classList.toggle('active', !showing)
  if (overlay) overlay.classList.toggle('active', !showing)
}

async function handleLogout() {
  await salonAuth.logout()
  window.location.replace('index.html')
  return false
}

// ---- Periods: [start, end) for the selected range and the equal-length range before it ----
function periodRange(kind) {
  const now = new Date()
  const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
  let start, end
  if (kind === 'today') {
    start = startOfDay(now); end = new Date(start); end.setDate(end.getDate() + 1)
  } else if (kind === 'last7') {
    end = new Date(startOfDay(now)); end.setDate(end.getDate() + 1)
    start = new Date(end); start.setDate(start.getDate() - 7)
  } else if (kind === 'lastmonth') {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    end = new Date(now.getFullYear(), now.getMonth(), 1)
  } else if (kind === 'year') {
    start = new Date(now.getFullYear(), 0, 1)
    end = new Date(now.getFullYear() + 1, 0, 1)
  } else { // thismonth
    start = new Date(now.getFullYear(), now.getMonth(), 1)
    end = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  }
  let prevStart, prevEnd
  if (kind === 'thismonth') {
    prevStart = new Date(start.getFullYear(), start.getMonth() - 1, 1); prevEnd = start
  } else if (kind === 'year') {
    prevStart = new Date(start.getFullYear() - 1, 0, 1); prevEnd = start
  } else if (kind === 'lastmonth') {
    prevStart = new Date(start.getFullYear(), start.getMonth() - 1, 1); prevEnd = start
  } else {
    const len = end - start
    prevEnd = start; prevStart = new Date(start.getTime() - len)
  }
  return { start, end, prevStart, prevEnd }
}

const inRange = (iso, a, b) => { const d = new Date(iso); return d >= a && d < b }

function changeBadge(cur, prev, invertGood) {
  if (!prev) return cur ? '<span class="chg up">new</span>' : '<span class="chg flat">–</span>'
  const pct = ((cur - prev) / prev) * 100
  const good = invertGood ? pct <= 0 : pct >= 0
  const arrow = pct >= 0 ? '▲' : '▼'
  return `<span class="chg ${good ? 'up' : 'down'}">${arrow} ${Math.abs(pct).toFixed(1)}%</span>`
}

// ---- Data ----
async function loadAll() {
  try {
    const [b, e, c, s, sv, p] = await Promise.all([
      db.collection('bills').get(),
      db.collection('expenses').get(),
      db.collection('clients').get(),
      db.collection('staff').get(),
      db.collection('services').get(),
      db.collection('products').get()
    ])
    const list = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }))
    bills = list(b); expenses = list(e); clients = list(c); staff = list(s); services = list(sv); products = list(p)
  } catch (err) {
    console.error(err)
    showToast('Error loading dashboard: ' + err.message, 'error')
  }
  render()
}

function render() {
  const kind = document.getElementById('periodSelect').value
  const { start, end, prevStart, prevEnd } = periodRange(kind)

  const periodBills = bills.filter(x => inRange(x.date, start, end))
  const prevBills = bills.filter(x => inRange(x.date, prevStart, prevEnd))
  const sum = (arr, f) => arr.reduce((t, x) => t + (Number(f(x)) || 0), 0)

  const revenue = sum(periodBills, x => x.total)
  const prevRevenue = sum(prevBills, x => x.total)

  const spent = sum(expenses.filter(x => inRange(x.date, start, end)), x => x.amount)
  const prevSpent = sum(expenses.filter(x => inRange(x.date, prevStart, prevEnd)), x => x.amount)

  // A customer is "new" in the period when their first ever bill falls in it
  const firstVisit = new Map()
  bills.forEach(x => {
    const key = x.clientMobile || x.clientName
    if (!key) return
    const d = new Date(x.date)
    if (!firstVisit.has(key) || d < firstVisit.get(key)) firstVisit.set(key, d)
  })
  const newCust = [...firstVisit.values()].filter(d => d >= start && d < end).length
  const prevNewCust = [...firstVisit.values()].filter(d => d >= prevStart && d < prevEnd).length

  const cards = [
    { icon: 'fa-wallet', label: 'Total Revenue', value: inr(revenue), chg: changeBadge(revenue, prevRevenue) },
    { icon: 'fa-receipt', label: 'Total Bills', value: periodBills.length.toLocaleString('en-IN'), chg: changeBadge(periodBills.length, prevBills.length) },
    { icon: 'fa-user-plus', label: 'New Customers', value: newCust.toLocaleString('en-IN'), chg: changeBadge(newCust, prevNewCust) },
    { icon: 'fa-money-bill-wave', label: 'Total Expenses', value: inr(spent), chg: changeBadge(spent, prevSpent, true) }
  ]
  document.getElementById('topCards').innerHTML = cards.map(c => `
    <div class="stat-card">
      <div class="stat-icon"><i class="fas ${c.icon}"></i></div>
      <div class="stat-content">
        <p class="stat-label">${c.label}</p>
        <h3 class="stat-value">${c.value}</h3>
        <p class="stat-subtext">${c.chg} <span style="color:#94a3b8;">vs previous period</span></p>
      </div>
    </div>`).join('')

  const customerCount = firstVisit.size
  const activeStaff = staff.filter(s => String(s.status || 'Active').toLowerCase() !== 'inactive').length
  // Tracked products at or below their alert level (sold-out included)
  const lowStock = products.filter(p => p.stock !== undefined && p.stock !== null && Number(p.stock) <= (p.lowStockLevel == null || p.lowStockLevel === '' ? 5 : Number(p.lowStockLevel))).length
  const bottom = [
    { icon: 'fa-user-tie', label: 'Active Staff', value: activeStaff },
    { icon: 'fa-users', label: 'Total Customers', value: customerCount.toLocaleString('en-IN') },
    { icon: 'fa-cut', label: 'Active Services', value: services.length },
    { icon: 'fa-exclamation-triangle', label: 'Low Stock Items', value: lowStock }
  ]
  document.getElementById('bottomCards').innerHTML = bottom.map(c => `
    <div class="stat-card">
      <div class="stat-icon"><i class="fas ${c.icon}"></i></div>
      <div class="stat-content">
        <p class="stat-label">${c.label}</p>
        <h3 class="stat-value">${c.value}</h3>
      </div>
    </div>`).join('')

  renderRevenueChart()
  renderServiceChart(periodBills)
}

function renderRevenueChart() {
  const mode = document.getElementById('monthsSelect').value
  const now = new Date()
  const labels = []
  const revenue = []
  const spend = []
  const sumTotal = (list, a, b) => list.filter(x => inRange(x.date, a, b)).reduce((t, x) => t + (Number(x.total ?? x.amount) || 0), 0)

  if (mode === 'thismonth' || mode === 'lastmonth') {
    // Day-by-day view of one month (this month stops at today)
    const base = new Date(now.getFullYear(), now.getMonth() - (mode === 'lastmonth' ? 1 : 0), 1)
    const daysInMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()
    const lastDay = mode === 'thismonth' ? now.getDate() : daysInMonth
    for (let d = 1; d <= lastDay; d++) {
      const s = new Date(base.getFullYear(), base.getMonth(), d)
      const e = new Date(base.getFullYear(), base.getMonth(), d + 1)
      labels.push(String(d))
      revenue.push(sumTotal(bills, s, e))
      spend.push(sumTotal(expenses, s, e))
    }
    document.getElementById('revenueRange').textContent =
      base.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  } else {
    const months = Number(mode)
    for (let i = months - 1; i >= 0; i--) {
      const s = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const e = new Date(now.getFullYear(), now.getMonth() - i + 1, 1)
      labels.push(s.toLocaleDateString('en-US', { month: 'short', year: months > 6 ? '2-digit' : undefined }))
      revenue.push(sumTotal(bills, s, e))
      spend.push(sumTotal(expenses, s, e))
    }
    document.getElementById('revenueRange').textContent = `Last ${months} months`
  }
  const total = revenue.reduce((a, b) => a + b, 0)
  document.getElementById('revenueTotal').textContent = inr(total)

  if (revenueChart) revenueChart.destroy()
  revenueChart = new Chart(document.getElementById('revenueChart'), {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Revenue', data: revenue, borderColor: '#1e88e5', backgroundColor: 'rgba(30, 136, 229, 0.12)', fill: true, tension: 0.4, pointRadius: 3, pointBackgroundColor: '#1e88e5' },
        { label: 'Expenses', data: spend, borderColor: '#f472b6', backgroundColor: 'transparent', borderDash: [5, 4], tension: 0.4, pointRadius: 0 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8 } },
        tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${inr(c.parsed.y)}` } }
      },
      scales: {
        y: { beginAtZero: true, grid: { color: 'rgba(30, 136, 229,0.08)' }, ticks: { callback: (v) => '₹' + Number(v).toLocaleString('en-IN') } },
        x: { grid: { display: false } }
      }
    }
  })
}

function renderServiceChart(periodBills) {
  // Revenue per category in the selected period. A service line takes its category from the
  // service list (by id, then by name); product lines are grouped as "Products".
  const catOf = (line) => {
    if (line.type === 'product') return 'Products'
    const svc = services.find(s => s.id === line.id) || services.find(s => s.name === line.name)
    return (svc && svc.category) || 'Others'
  }
  const byCat = new Map()
  let lineCount = 0
  periodBills.forEach(b => (b.services || []).forEach(line => {
    const cat = catOf(line)
    byCat.set(cat, (byCat.get(cat) || 0) + (Number(line.total) || 0))
    lineCount += Number(line.qty) || 1
  }))
  // Top 5 named categories; everything else (including a category literally called "Others") is one "Others" slice
  const named = [...byCat.entries()].filter(x => x[0] !== 'Others').sort((a, b) => b[1] - a[1])
  const top = named.slice(0, 5)
  const other = named.slice(5).reduce((t, x) => t + x[1], 0) + (byCat.get('Others') || 0)
  if (other > 0) top.push(['Others', other])

  const canvas = document.getElementById('serviceChart')
  const empty = document.getElementById('serviceEmpty')
  if (serviceChart) { serviceChart.destroy(); serviceChart = null }
  if (top.length === 0) {
    canvas.style.display = 'none'; empty.style.display = 'block'
    document.getElementById('serviceLegend').innerHTML = ''
    return
  }
  canvas.style.display = 'block'; empty.style.display = 'none'
  const total = top.reduce((t, x) => t + x[1], 0)
  // Draws the number of items sold in the middle of the donut
  const centerText = {
    id: 'centerText',
    afterDraw(chart) {
      const { ctx, chartArea } = chart
      const x = (chartArea.left + chartArea.right) / 2
      const y = (chartArea.top + chartArea.bottom) / 2
      ctx.save()
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillStyle = '#0f2238'; ctx.font = '700 22px Inter, sans-serif'
      ctx.fillText(String(lineCount), x, y - 8)
      ctx.fillStyle = '#94a3b8'; ctx.font = '12px Inter, sans-serif'
      ctx.fillText('Items sold', x, y + 12)
      ctx.restore()
    }
  }
  serviceChart = new Chart(canvas, {
    type: 'doughnut',
    data: { labels: top.map(x => x[0]), datasets: [{ data: top.map(x => x[1]), backgroundColor: PURPLES.slice(0, top.length), borderColor: '#fff', borderWidth: 3 }] },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: '64%',
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.label}: ${inr(c.parsed)}` } } }
    },
    plugins: [centerText]
  })
  document.getElementById('serviceLegend').innerHTML = top.map((x, i) => `
    <div style="display:flex; align-items:center; gap:8px; font-size:0.85rem; margin:4px 0;">
      <span style="width:10px; height:10px; border-radius:50%; background:${PURPLES[i]}; flex-shrink:0;"></span>
      <span style="flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(x[0])}</span>
      <strong>${Math.round((x[1] / total) * 100)}%</strong>
    </div>`).join('')
}
window.addEventListener('DOMContentLoaded', () => {
  salonAuth.guard().then(() => {
    const btn = document.getElementById('staffManagementBtn')
    if (btn) btn.style.display = sessionStorage.getItem('salon_user_role') === 'admin' ? 'block' : 'none'
    loadAll()
  })
})

Object.assign(window, { render, renderRevenueChart, loadAll, toggleNavbar, handleLogout })
