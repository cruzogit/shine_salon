// Monthly WhatsApp message page.
// Lists customers (built from bills), and each "Send" button opens WhatsApp with the message ready
// (https://wa.me link). WhatsApp cannot be sent automatically from a browser, so the person presses
// Send in WhatsApp. Sent customers are remembered per month in the monthly_messages table.
const db = salonDb
const OVERDUE_DAYS = 90
const TEMPLATE_KEY = 'salon_monthly_template_id'
const DEFAULT_TEMPLATE =
  'Hello {name}! 👋\n\n' +
  'Thank you for choosing Silk & Shine Unisex Salon! 💇‍♀️✨\n' +
  'Your last visit was on {lastVisit}. Book your next appointment this month and enjoy a special offer on your next service! 🎁\n\n' +
  'We look forward to seeing you again. 🙏'

let customers = []          // { name, mobile, lastVisit(Date), visits, spent, overdue }
let sentIds = new Set()     // ids "<YYYY-MM>_<mobile>" already sent this month
let monthKey = ''
let audience = 'all'
let searchTerm = ''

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

function currentMonthKey() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// Last 10 digits, must look like an Indian mobile number; otherwise null
function cleanMobile(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(-10)
  return /^[6-9]\d{9}$/.test(digits) ? digits : null
}

async function loadData() {
  monthKey = currentMonthKey()
  document.getElementById('monthLabel').textContent =
    new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  try {
    const [billSnap, sentSnap] = await Promise.all([
      db.collection('bills').get(),
      db.collection('monthly_messages').where('month', '==', monthKey).get()
    ])
    sentIds = new Set(sentSnap.docs.map(d => d.id))

    const map = new Map()
    billSnap.docs.forEach(doc => {
      const b = doc.data()
      const mobile = cleanMobile(b.clientMobile)
      if (!mobile) return
      const date = new Date(b.date)
      let c = map.get(mobile)
      if (!c) {
        c = { name: b.clientName || 'Customer', mobile, lastVisit: date, visits: 0, spent: 0 }
        map.set(mobile, c)
      }
      c.visits += 1
      c.spent += Number(b.total) || 0
      if (date > c.lastVisit) { c.lastVisit = date; c.name = b.clientName || c.name }
    })
    const now = Date.now()
    customers = [...map.values()].map(c => ({
      ...c,
      overdue: (now - c.lastVisit.getTime()) / 86400000 > OVERDUE_DAYS
    })).sort((a, b) => b.lastVisit - a.lastVisit)
  } catch (e) {
    console.error(e)
    showToast('Error loading customers: ' + e.message, 'error')
    customers = []
  }
  render()
}

function getTemplate() {
  return document.getElementById('messageTemplate').value
}

function buildMessage(c) {
  return getTemplate()
    .replace(/\{name\}/g, c.name)
    .replace(/\{lastVisit\}/g, c.lastVisit.toLocaleDateString('en-IN'))
}

function visibleCustomers() {
  const term = searchTerm.toLowerCase()
  return customers.filter(c => {
    if (audience === 'overdue' && !c.overdue) return false
    if (audience === 'active' && c.overdue) return false
    return !term || c.name.toLowerCase().includes(term) || c.mobile.includes(term)
  })
}

function isSent(c) {
  return sentIds.has(`${monthKey}_${c.mobile}`)
}

function render() {
  const list = visibleCustomers()
  const sent = list.filter(isSent).length
  document.getElementById('summary').textContent =
    `${list.length} customers · ${sent} sent · ${list.length - sent} pending`
  const nextBtn = document.getElementById('sendNextBtn')
  nextBtn.disabled = list.length - sent === 0

  const body = document.getElementById('customerBody')
  if (list.length === 0) {
    body.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 2rem; color:#64748b;">No customers found.</td></tr>'
    return
  }
  body.innerHTML = list.map(c => {
    const done = isSent(c)
    return `
    <tr>
      <td><strong>${escapeHtml(c.name)}</strong><div style="color:#64748b; font-size:0.85rem;">${c.mobile}</div></td>
      <td>${c.lastVisit.toLocaleDateString('en-IN')}${c.overdue ? ' <span style="color:#dc2626; font-size:0.8rem;">(overdue)</span>' : ''}</td>
      <td>${c.visits}</td>
      <td>${done ? '<span style="color:#16a34a; font-weight:600;"><i class="fas fa-check-circle"></i> Sent</span>' : '<span style="color:#64748b;">Pending</span>'}</td>
      <td>
        <button class="btn btn-sm ${done ? 'btn-secondary' : 'btn-success'}" onclick="sendTo('${c.mobile}')">
          <i class="fab fa-whatsapp"></i> ${done ? 'Send again' : 'Send'}
        </button>
      </td>
    </tr>`
  }).join('')
}

async function markSent(c) {
  const id = `${monthKey}_${c.mobile}`
  sentIds.add(id)
  render()
  try {
    await db.collection('monthly_messages').doc(id).set({
      month: monthKey, mobile: c.mobile, name: c.name, sentAt: new Date().toISOString()
    })
  } catch (e) {
    console.error(e)
    showToast('Opened WhatsApp, but could not save the sent status: ' + e.message, 'error')
  }
}

function sendTo(mobile) {
  const c = customers.find(x => x.mobile === mobile)
  if (!c) return
  if (!getTemplate().trim()) { showToast('Write a message first', 'error'); return }
  const url = `https://wa.me/91${c.mobile}?text=${encodeURIComponent(buildMessage(c))}`
  window.open(url, '_blank', 'noopener')
  markSent(c)
}

// One click = next pending customer in the current list (the browser only allows one window per click)
function sendNext() {
  const next = visibleCustomers().find(c => !isSent(c))
  if (!next) { showToast('Everyone in this list has been sent this month', 'success'); return }
  sendTo(next.mobile)
}

// ---------------------------------------------------------------------------------------------
// Templates: the built-in default plus named templates saved in the message_templates table
// ---------------------------------------------------------------------------------------------
let templates = []            // { id, name, text }
let selectedTemplateId = ''   // '' = built-in default

async function loadTemplates() {
  try {
    const snap = await db.collection('message_templates').get()
    templates = snap.docs.map(d => ({ id: d.id, ...d.data() }))
    templates.sort((a, b) => String(a.name).localeCompare(String(b.name)))
  } catch (e) {
    console.error(e)
    showToast('Could not load templates: ' + e.message, 'error')
    templates = []
  }
  let last = ''
  try { last = localStorage.getItem(TEMPLATE_KEY) || '' } catch (_) {}
  selectedTemplateId = templates.some(t => t.id === last) ? last : ''
  renderTemplateSelect()
  applySelectedTemplate()
}

function renderTemplateSelect() {
  const sel = document.getElementById('templateSelect')
  sel.innerHTML = `<option value="">Default (built-in)</option>` +
    templates.map(t => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('')
  sel.value = selectedTemplateId
}

function selectedTemplate() {
  return templates.find(t => t.id === selectedTemplateId) || null
}

function applySelectedTemplate() {
  const t = selectedTemplate()
  document.getElementById('messageTemplate').value = t ? t.text : DEFAULT_TEMPLATE
  updateTemplateButtons()
}

function updateTemplateButtons() {
  const t = selectedTemplate()
  document.getElementById('updateTemplateBtn').disabled = !t
  document.getElementById('renameTemplateBtn').disabled = !t
  document.getElementById('deleteTemplateBtn').disabled = !t
  const edited = t ? getTemplate() !== t.text : getTemplate() !== DEFAULT_TEMPLATE
  document.getElementById('templateHint').textContent = edited
    ? (t ? 'You changed this message. Click "Save changes" to keep it, or "New template" to save it as a new one.'
         : 'This text is not saved. Click "New template" to save it under a name.')
    : ''
}

function onTemplateChange() {
  selectedTemplateId = document.getElementById('templateSelect').value
  try { localStorage.setItem(TEMPLATE_KEY, selectedTemplateId) } catch (_) {}
  applySelectedTemplate()
}

function onTextEdited() { updateTemplateButtons() }

async function newTemplate() {
  const text = getTemplate().trim()
  if (!text) { showToast('Write a message first', 'error'); return }
  const name = (prompt('Name for this template (e.g. "Festival offer"):') || '').trim()
  if (!name) return
  if (templates.some(t => t.name.toLowerCase() === name.toLowerCase())) {
    showToast('A template with this name already exists', 'error')
    return
  }
  try {
    const data = { name, text, createdAt: new Date().toISOString() }
    const ref = await db.collection('message_templates').add(data)
    templates.push({ id: ref.id, ...data })
    templates.sort((a, b) => String(a.name).localeCompare(String(b.name)))
    selectedTemplateId = ref.id
    try { localStorage.setItem(TEMPLATE_KEY, selectedTemplateId) } catch (_) {}
    renderTemplateSelect()
    updateTemplateButtons()
    showToast('Template saved', 'success')
  } catch (e) {
    showToast('Could not save template: ' + e.message, 'error')
  }
}

async function updateTemplate() {
  const t = selectedTemplate()
  if (!t) return
  const text = getTemplate().trim()
  if (!text) { showToast('The message cannot be empty', 'error'); return }
  try {
    await db.collection('message_templates').doc(t.id).update({ text, updatedAt: new Date().toISOString() })
    t.text = text
    updateTemplateButtons()
    showToast('Template updated', 'success')
  } catch (e) {
    showToast('Could not update template: ' + e.message, 'error')
  }
}

async function renameTemplate() {
  const t = selectedTemplate()
  if (!t) return
  const name = (prompt('New name:', t.name) || '').trim()
  if (!name || name === t.name) return
  if (templates.some(x => x.id !== t.id && x.name.toLowerCase() === name.toLowerCase())) {
    showToast('A template with this name already exists', 'error')
    return
  }
  try {
    await db.collection('message_templates').doc(t.id).update({ name, updatedAt: new Date().toISOString() })
    t.name = name
    templates.sort((a, b) => String(a.name).localeCompare(String(b.name)))
    renderTemplateSelect()
    showToast('Template renamed', 'success')
  } catch (e) {
    showToast('Could not rename template: ' + e.message, 'error')
  }
}

async function deleteTemplate() {
  const t = selectedTemplate()
  if (!t || !confirm(`Delete the template "${t.name}"?`)) return
  try {
    await db.collection('message_templates').doc(t.id).delete()
    templates = templates.filter(x => x.id !== t.id)
    selectedTemplateId = ''
    try { localStorage.setItem(TEMPLATE_KEY, '') } catch (_) {}
    renderTemplateSelect()
    applySelectedTemplate()
    showToast('Template deleted', 'success')
  } catch (e) {
    showToast('Could not delete template: ' + e.message, 'error')
  }
}
function setAudience(value) { audience = value; render() }
function onSearch(value) { searchTerm = value; render() }

window.addEventListener('DOMContentLoaded', () => {
  document.getElementById('messageTemplate').value = DEFAULT_TEMPLATE
  salonAuth.guard().then(() => {
    const btn = document.getElementById('staffManagementBtn')
    if (btn) btn.style.display = sessionStorage.getItem('salon_user_role') === 'admin' ? 'block' : 'none'
    loadTemplates()
    loadData()
  })
})

Object.assign(window, { sendTo, sendNext, onTemplateChange, onTextEdited, newTemplate, updateTemplate, renameTemplate, deleteTemplate, setAudience, onSearch, loadData, toggleNavbar, handleLogout })
