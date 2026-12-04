// Services / Products management page logic. One script drives both pages:
// <body data-kind="services"> or <body data-kind="products">. Records live in the table of the same name.
//   services: name, price, category, duration (minutes), description
//   products: name, price, category, stock, lowStockLevel, description
const KIND = document.body.dataset.kind // 'services' | 'products'
const LABEL = KIND === 'services' ? 'Service' : 'Product'
const db = salonDb
const DEFAULT_CATEGORIES = KIND === 'services'
  ? ['Hair', 'Skin', 'Spa', 'Beard', 'Nails', 'Package', 'Others']
  : ['Hair Care', 'Skin Care', 'Beard Care', 'Tools', 'Others']
const DEFAULT_LOW_STOCK = 5
let items = []
let searchTerm = ''
let categoryFilter = ''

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
  setTimeout(() => {
    toast.classList.remove('show')
    setTimeout(() => toast.remove(), 300)
  }, 3000)
}

function setupRoleBasedNavigation() {
  const btn = document.getElementById('staffManagementBtn')
  if (btn) btn.style.display = sessionStorage.getItem('salon_user_role') === 'admin' ? 'block' : 'none'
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

// ---- stock helpers (products) ----
function stockOf(item) { return Number(item.stock) || 0 }
function lowLevelOf(item) { return item.lowStockLevel == null || item.lowStockLevel === '' ? DEFAULT_LOW_STOCK : Number(item.lowStockLevel) }
function stockState(item) {
  const s = stockOf(item)
  if (s <= 0) return 'out'
  if (s <= lowLevelOf(item)) return 'low'
  return 'in'
}
const STATE_LABEL = { in: 'In Stock', low: 'Low Stock', out: 'Out of Stock' }
const STATE_STYLE = {
  in: 'background:#dcfce7; color:#15803d;',
  low: 'background:#fef3c7; color:#b45309;',
  out: 'background:#fee2e2; color:#b91c1c;'
}

async function loadItems() {
  try {
    if (window.CategoryManager) await CategoryManager.load(KIND, DEFAULT_CATEGORIES)
    const snap = await db.collection(KIND).get()
    items = snap.docs.map(d => ({ id: d.id, ...d.data() }))
    items.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
  } catch (e) {
    console.error(e)
    showToast('Error loading ' + KIND + ': ' + e.message, 'error')
    items = []
  }
  renderCategoryFilter()
  render()
}

function allCategories() {
  const set = new Set(window.CategoryManager ? CategoryManager.names(KIND) : [])
  if (!set.size) DEFAULT_CATEGORIES.forEach(c => set.add(c))
  items.forEach(i => { if (i.category) set.add(i.category) })
  return [...set]
}

function renderCategoryFilter() {
  const sel = document.getElementById('categoryFilter')
  if (!sel) return
  const used = [...new Set(items.map(i => i.category || 'Uncategorized'))].sort()
  sel.innerHTML = '<option value="">All categories</option>' + used.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')
  sel.value = used.includes(categoryFilter) ? categoryFilter : ''
  categoryFilter = sel.value
}

function renderStats() {
  const box = document.getElementById('catalogStats')
  if (!box) return
  let cards
  if (KIND === 'products') {
    const inStock = items.filter(i => stockState(i) === 'in').length
    const low = items.filter(i => stockState(i) === 'low').length
    const out = items.filter(i => stockState(i) === 'out').length
    cards = [
      ['fa-box', 'Total Products', items.length],
      ['fa-check-circle', 'In Stock', inStock],
      ['fa-exclamation-triangle', 'Low Stock', low],
      ['fa-times-circle', 'Out of Stock', out]
    ]
  } else {
    const cats = new Set(items.map(i => i.category || 'Uncategorized')).size
    const avg = items.length ? items.reduce((t, i) => t + (Number(i.price) || 0), 0) / items.length : 0
    const withDur = items.filter(i => Number(i.duration) > 0).length
    cards = [
      ['fa-cut', 'Total Services', items.length],
      ['fa-th-large', 'Categories', cats],
      ['fa-rupee-sign', 'Average Price', '₹' + Math.round(avg).toLocaleString('en-IN')],
      ['fa-clock', 'With Duration Set', withDur]
    ]
  }
  box.innerHTML = cards.map(c => `
    <div class="stat-card">
      <div class="stat-icon"><i class="fas ${c[0]}"></i></div>
      <div class="stat-content"><p class="stat-label">${c[1]}</p><h3 class="stat-value">${c[2]}</h3></div>
    </div>`).join('')
}

function render() {
  renderStats()
  const term = searchTerm.toLowerCase()
  const shown = items.filter(i => {
    if (categoryFilter && (i.category || 'Uncategorized') !== categoryFilter) return false
    return !term || String(i.name || '').toLowerCase().includes(term) ||
      String(i.description || '').toLowerCase().includes(term) || String(i.category || '').toLowerCase().includes(term)
  })
  document.getElementById('itemCount').textContent = `${shown.length} ${KIND === 'services' ? 'service' : 'product'}${shown.length === 1 ? '' : 's'}`

  const cols = KIND === 'services' ? 5 : 6
  const body = document.getElementById('itemTableBody')
  if (shown.length === 0) {
    body.innerHTML = `<tr><td colspan="${cols}" style="text-align:center; padding: 2rem; color: #64748b;">No ${KIND} found. Click "Add ${LABEL}" to create one.</td></tr>`
    return
  }
  body.innerHTML = shown.map(i => {
    const cat = `<span style="background:#e3f0fb; color:#0d47a1; padding:3px 10px; border-radius:999px; font-size:0.78rem; font-weight:600;">${escapeHtml(i.category || 'Uncategorized')}</span>`
    const actions = `
      <button class="btn btn-sm btn-secondary" onclick="showItemForm('${i.id}')" title="Edit"><i class="fas fa-edit"></i></button>
      <button class="btn btn-sm btn-danger" onclick="deleteItem('${i.id}')" title="Delete"><i class="fas fa-trash"></i></button>`
    if (KIND === 'services') {
      const dur = Number(i.duration) > 0 ? `${Number(i.duration)} min` : '-'
      return `<tr>
        <td><strong>${escapeHtml(i.name)}</strong><div style="color:#94a3b8; font-size:0.8rem;">${escapeHtml(i.description || '')}</div></td>
        <td>${cat}</td><td>${dur}</td><td>₹${(Number(i.price) || 0).toFixed(2)}</td><td>${actions}</td></tr>`
    }
    const st = stockState(i)
    return `<tr>
      <td><strong>${escapeHtml(i.name)}</strong><div style="color:#94a3b8; font-size:0.8rem;">${escapeHtml(i.description || '')}</div></td>
      <td>${cat}</td><td>₹${(Number(i.price) || 0).toFixed(2)}</td>
      <td><strong>${stockOf(i)}</strong></td>
      <td><span style="${STATE_STYLE[st]} padding:3px 10px; border-radius:999px; font-size:0.78rem; font-weight:600;">${STATE_LABEL[st]}</span></td>
      <td>${actions}</td></tr>`
  }).join('')
}

function showItemForm(id) {
  const item = id ? items.find(i => i.id === id) : null
  const extra = KIND === 'services'
    ? `<div class="form-group">
         <label for="itemDuration">Duration (minutes)</label>
         <input type="number" id="itemDuration" min="0" step="5" value="${item && item.duration ? Number(item.duration) : ''}" placeholder="e.g. 30">
       </div>`
    : `<div class="form-group">
         <label for="itemStock">Stock (quantity in hand) *</label>
         <input type="number" id="itemStock" min="0" step="1" value="${item ? stockOf(item) : ''}" placeholder="0">
       </div>
       <div class="form-group">
         <label for="itemLowStock">Low stock alert at (or below)</label>
         <input type="number" id="itemLowStock" min="0" step="1" value="${item ? lowLevelOf(item) : DEFAULT_LOW_STOCK}">
       </div>`
  const modal = document.createElement('div')
  modal.className = 'modal'
  modal.id = 'itemModal'
  modal.innerHTML = `
    <div class="modal-content" style="max-width: 480px;">
      <div class="modal-header">
        <h2>${item ? 'Edit' : 'Add'} ${LABEL}</h2>
        <button class="modal-close" onclick="closeItemForm()">×</button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label for="itemName">${LABEL} Name *</label>
          <input type="text" id="itemName" value="${escapeHtml(item ? item.name : '')}" placeholder="Enter name">
        </div>
        <div class="form-group">
          <label for="itemCategory">Category</label>
          <input type="text" id="itemCategory" list="categoryList" value="${escapeHtml(item ? item.category || '' : '')}" placeholder="Choose or type a new one">
          <datalist id="categoryList">${allCategories().map(c => `<option value="${escapeHtml(c)}"></option>`).join('')}</datalist>
        </div>
        <div class="form-group">
          <label for="itemPrice">Price (₹) *</label>
          <input type="number" id="itemPrice" min="0" step="0.01" value="${item ? Number(item.price) || 0 : ''}" placeholder="0.00">
        </div>
        ${extra}
        <div class="form-group">
          <label for="itemDescription">Description</label>
          <input type="text" id="itemDescription" value="${escapeHtml(item ? item.description || '' : '')}" placeholder="Optional">
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" onclick="closeItemForm()">Cancel</button>
        <button class="btn btn-success" id="itemSaveBtn" onclick="saveItem('${item ? item.id : ''}')">${item ? 'Update' : 'Add'} ${LABEL}</button>
      </div>
    </div>`
  document.body.appendChild(modal)
  document.getElementById('itemName').focus()
}

function closeItemForm() {
  const m = document.getElementById('itemModal')
  if (m) m.remove()
}

async function saveItem(id) {
  const name = document.getElementById('itemName').value.trim()
  const price = parseFloat(document.getElementById('itemPrice').value)
  const category = document.getElementById('itemCategory').value.trim()
  const description = document.getElementById('itemDescription').value.trim()
  if (!name || isNaN(price) || price < 0) {
    showToast('Please enter a name and a valid price', 'error')
    return
  }
  const fields = { name, price, category, description }
  if (KIND === 'services') {
    const d = parseInt(document.getElementById('itemDuration').value, 10)
    fields.duration = isNaN(d) || d <= 0 ? null : d
  } else {
    const stock = parseInt(document.getElementById('itemStock').value, 10)
    const low = parseInt(document.getElementById('itemLowStock').value, 10)
    if (isNaN(stock) || stock < 0) { showToast('Please enter the stock quantity (0 or more)', 'error'); return }
    fields.stock = stock
    fields.lowStockLevel = isNaN(low) || low < 0 ? DEFAULT_LOW_STOCK : low
  }
  if (items.some(i => i.id !== id && String(i.name).trim().toLowerCase() === name.toLowerCase())) {
    showToast(`A ${LABEL.toLowerCase()} with this name already exists`, 'error')
    return
  }
  const saveBtn = document.getElementById('itemSaveBtn')
  saveBtn.disabled = true
  try {
    if (id) {
      const data = { ...fields, updatedAt: new Date().toISOString() }
      await db.collection(KIND).doc(id).update(data)
      Object.assign(items.find(i => i.id === id), data)
      showToast(`${LABEL} updated!`, 'success')
    } else {
      const data = { ...fields, userId: 'salon-user', createdAt: new Date().toISOString() }
      const ref = await db.collection(KIND).add(data)
      items.push({ id: ref.id, ...data })
      showToast(`${LABEL} added!`, 'success')
    }
    items.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
    closeItemForm()
    renderCategoryFilter()
    render()
  } catch (e) {
    console.error(e)
    showToast('Error saving: ' + e.message, 'error')
    saveBtn.disabled = false
  }
}

async function deleteItem(id) {
  const item = items.find(i => i.id === id)
  if (!item || !confirm(`Delete "${item.name}"? Existing bills keep their saved name and price.`)) return
  try {
    await db.collection(KIND).doc(id).delete()
    items = items.filter(i => i.id !== id)
    renderCategoryFilter()
    render()
    showToast(`${LABEL} deleted`, 'success')
  } catch (e) {
    showToast('Could not delete: ' + e.message + ' (only the admin can delete)', 'error')
  }
}

function manageCategories() {
  CategoryManager.open({
    kind: KIND,
    title: LABEL + ' categories',
    used: () => items.map(i => i.category).filter(Boolean),
    count: (name) => items.filter(i => (i.category || '') === name).length,
    rename: async (oldName, newName) => {
      const docs = items.filter(i => (i.category || '') === oldName)
      await CategoryManager.bulkUpdate(KIND, docs, () => ({ category: newName }))
      docs.forEach(i => { i.category = newName })
    },
    remove: async (name) => {
      const docs = items.filter(i => (i.category || '') === name)
      await CategoryManager.bulkUpdate(KIND, docs, () => ({ category: '' }))
      docs.forEach(i => { i.category = '' })
    },
    onChange: () => { renderCategoryFilter(); render() }
  })
}
window.manageCategories = manageCategories

function onSearch(value) { searchTerm = value; render() }
function onCategoryChange(value) { categoryFilter = value; render() }

window.addEventListener('DOMContentLoaded', () => {
  salonAuth.guard().then(() => {
    setupRoleBasedNavigation()
    loadItems()
  })
  document.querySelectorAll('.nav-btn').forEach(link => link.addEventListener('click', () => {
    if (window.innerWidth <= 1024 && link.getAttribute('href') !== '#') toggleNavbar()
  }))
})

Object.assign(window, { showItemForm, closeItemForm, saveItem, deleteItem, onSearch, onCategoryChange, toggleNavbar, handleLogout, loadItems })
