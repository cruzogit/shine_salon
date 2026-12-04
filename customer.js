// Global State
let currentUser = { uid: 'salon-user', email: 'salon@local.com' }
let customersList = []
let billsList = []
let filteredCustomers = []

// Data access and auth come from auth.js (Supabase)
let db = salonDb

// Escape user-entered text before putting it into innerHTML
function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Initialize App
document.addEventListener("DOMContentLoaded", () => {
  console.log('🎯 Customer Management page loaded, initializing...')
  // Wait for a verified Supabase Auth session before reading Supabase
  salonAuth.guard().then(loadCustomerData)
})

// Load Customer Data
async function loadCustomerData() {
  let firebaseOk = false
  try {
    if (db) {
      console.log("🔥 Loading data from Supabase...")

      // Bills and clients are requested at the same time (each request is a slow round trip)
      const [billSnapshot, clientSnapshot] = await Promise.all([
        db.collection("bills").get(),
        db.collection("clients").where("userId", "==", currentUser.uid).get()
      ])
      billsList = billSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
      const clients = clientSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
      // Process clients into customers with billing data
      customersList = await processCustomersFromBills(billsList, clients)
      firebaseOk = true
    }
  } catch (error) {
    console.log("⚠️ Supabase error, using default data:", error.message)
  }

  // Use default data if Supabase fails or returns empty
  if (!firebaseOk && customersList.length === 0) {
    customersList = [
      {
        id: 'customer1',
        name: 'Alice Johnson',
        mobile: '9876543210',
        email: 'alice@email.com',
        customerId: 'C001',
        lastVisit: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
        totalBills: 3,
        totalSpent: 450.00,
        status: 'active'
      },
      {
        id: 'customer2',
        name: 'Bob Wilson',
        mobile: '9876543211',
        email: 'bob@email.com',
        customerId: 'C002',
        lastVisit: new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString(),
        totalBills: 1,
        totalSpent: 150.00,
        status: 'overdue'
      },
      {
        id: 'customer3',
        name: 'Carol Davis',
        mobile: '9876543212',
        email: 'carol@email.com',
        customerId: 'C003',
        lastVisit: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
        totalBills: 5,
        totalSpent: 750.00,
        status: 'active'
      }
    ]
  }

  console.log("✅ Customer data loaded successfully:", customersList.length)

  // Initialize filtered customers
  // Initialize filtered customers
  // Default filter is 'today' now, so we should filter initially?
  // Or relies on filterCustomers() being called?
  // Let's call filterCustomers() to respect the default select value.
  // But wait, the select element might not be ready if we just loaded data?
  // The DOMContentLoaded listener calls loadCustomerData.
  // We should call filterCustomers() at the end of loadCustomerData.

  // Initial filtering
  filterCustomers()
}

// Process customers from bills data
async function processCustomersFromBills(bills, clients) {
  const customerMap = new Map()

  // Process each bill to extract customer information
  bills.forEach(bill => {
    const customerKey = bill.clientMobile || bill.clientName
    if (!customerKey) return

    if (!customerMap.has(customerKey)) {
      // Find existing client data
      const existingClient = clients.find(c => c.mobile === bill.clientMobile)

      customerMap.set(customerKey, {
        id: existingClient?.id || `customer_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name: bill.clientName,
        mobile: bill.clientMobile,
        email: bill.clientEmail || existingClient?.email || '',
        customerId: bill.customerId || `C${String(customerMap.size + 1).padStart(3, '0')}`,
        lastVisit: bill.date,
        totalBills: 0,
        totalSpent: 0,
        status: 'active',
        bills: []
      })
    }

    const customer = customerMap.get(customerKey)
    customer.totalBills += 1
    customer.totalSpent += bill.total || 0
    customer.bills.push(bill)

    // Update last visit if this bill is more recent
    if (new Date(bill.date) > new Date(customer.lastVisit)) {
      customer.lastVisit = bill.date
    }
  })

  // Convert map to array and determine status
  const customers = Array.from(customerMap.values())
  customers.forEach(c => c.bills.sort((a, b) => new Date(b.date) - new Date(a.date)))

  customers.forEach(customer => {
    const daysSinceLastVisit = Math.floor((Date.now() - new Date(customer.lastVisit).getTime()) / (1000 * 60 * 60 * 24))

    if (daysSinceLastVisit > 90) {
      customer.status = 'overdue'
    } else if (daysSinceLastVisit <= 7 && customer.totalBills === 1) {
      customer.status = 'new'
    } else {
      customer.status = 'active'
    }
  })

  return customers.sort((a, b) => new Date(b.lastVisit) - new Date(a.lastVisit))
}

// Render Customer Statistics
function renderCustomerStats() {
  const dateFilter = document.getElementById('filterByDate')?.value || 'today'

  // Card 1: Total Customers (Filtered Count)
  // Logic decision: "Total Customers" usually implies Database Total. 
  // But "Customer List" shows "X customers found". 
  // Let's keep Card 1 as "Total Customers (All Time)" to give context vs filtered view?
  // Or should it be "Customers Found"?
  // The plan said: Let's make it reflect "Customers Found" (Filtered count).
  // Actually, typically the first card is "Total Database" and others are specifics.
  // But if I filter for "Today", seeing 0 Total Customers is confusing if I have 100 in DB.
  // Let's keep Card 1 as "Total Customers" (All Time) for context. 
  // And update Card 2 to be the "Active in Period" metric.
  document.getElementById('totalCustomers').textContent = customersList.length

  // Card 2: Active / Visited in Period
  // Dynamic Label
  const card2LabelEl = document.querySelector('#newThisMonth').parentElement.querySelector('.stat-label')
  const card2SubtextEl = document.querySelector('#newThisMonth').parentElement.querySelector('.stat-subtext')
  const card2ValueEl = document.getElementById('newThisMonth')

  let label = "Active This Month"
  let subtext = "Visited this month"

  if (dateFilter === 'today') {
    label = "Active Today"
    subtext = "Visited today"
  } else if (dateFilter === 'lastday') {
    label = "Active Yesterday"
    subtext = "Visited yesterday"
  } else if (dateFilter === 'thismonth') {
    label = "Active This Month"
    subtext = "Visited this month"
  } else if (dateFilter === 'lastmonth') {
    label = "Active Last Month"
    subtext = "Visited last month"
  } else if (dateFilter === 'overdue') {
    label = "Overdue Customers"
    subtext = "3+ months no visit"
  } else {
    label = "Active Customers"
    subtext = "In selected period"
  }

  // Value: Filtered Count
  // Since 'filteredCustomers' contains exactly the customers matching the criteria
  // (Visited in period OR overdue status), the length of filteredCustomers IS the "Active/Found" count.
  card2ValueEl.textContent = filteredCustomers.length
  if (card2LabelEl) card2LabelEl.textContent = label
  if (card2SubtextEl) card2SubtextEl.textContent = subtext

  const dueForVisit = customersList.filter(c => c.status === 'overdue').length

  // Card 4: Revenue (Lifetime) of Filtered Customers
  // This helps see "how much value do these customers bring?"
  const revenue = filteredCustomers.reduce((sum, c) => sum + c.totalSpent, 0)

  document.getElementById('dueForVisit').textContent = dueForVisit
  document.getElementById('totalRevenue').textContent = `₹${revenue.toFixed(2)}`
}

// Render Customer Table
function renderCustomerTable() {
  const tbody = document.getElementById('customerTableBody')
  const customerCount = document.getElementById('customerCount')

  if (filteredCustomers.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="empty-state">
          <i class="fas fa-users"></i>
          <h3>No customers found</h3>
          <p>No customers match your current search criteria.</p>
        </td>
      </tr>
    `
    customerCount.textContent = '0 customers found'
    return
  }

  customerCount.textContent = `${filteredCustomers.length} customer${filteredCustomers.length !== 1 ? 's' : ''} found`

  tbody.innerHTML = filteredCustomers.map(customer => {
    const lastVisitDate = new Date(customer.lastVisit)
    const daysAgo = Math.floor((Date.now() - lastVisitDate.getTime()) / (1000 * 60 * 60 * 24))

    return `
      <tr class="customer-row">
        <td>
          <div class="customer-info">
            <div class="customer-name">${escapeHtml(customer.name)}</div>
            <div class="customer-id">${escapeHtml(customer.customerId)}</div>
          </div>
        </td>
        <td>
          <div class="contact-info">
            <div class="contact-mobile">${escapeHtml(customer.mobile)}</div>
            ${customer.email ? `<div class="contact-email">${escapeHtml(customer.email)}</div>` : ''}
          </div>
        </td>
        <td>
          <div class="last-visit">
            <div class="visit-date">${lastVisitDate.toLocaleDateString()}</div>
            <div class="visit-days-ago">${daysAgo} days ago</div>
          </div>
        </td>
        <td>
          <div class="billing-info">
            <div class="bill-count">${customer.totalBills}</div>
          </div>
        </td>
        <td>
          <div class="billing-info">
            <div class="total-spent">₹${customer.totalSpent.toFixed(2)}</div>
          </div>
        </td>
        <td>
          <span class="status-badge status-${customer.status} ${customer.status === 'overdue' ? 'overdue-indicator' : ''}">
            ${customer.status === 'overdue' ? 'Overdue' : customer.status === 'new' ? 'New' : 'Active'}
          </span>
        </td>
        <td>
          <div class="customer-actions">
            <button class="action-btn btn-view" onclick="viewCustomerDetails('${customer.id}')" title="View Details">
              <i class="fas fa-eye"></i>
            </button>
            <button class="action-btn btn-bill" onclick="billCustomer('${customer.id}')" title="Create a bill for this customer">
              <i class="fas fa-file-invoice"></i>
            </button>
            <button class="action-btn btn-whatsapp" onclick="shareCustomerViaWhatsApp('${customer.id}')" title="Share on WhatsApp">
              <i class="fab fa-whatsapp"></i>
            </button>
            ${customer.status === 'overdue' ? `
              <button class="action-btn btn-remind" onclick="sendReminder('${customer.id}')" title="Send Reminder">
                <i class="fas fa-bell"></i>
              </button>
            ` : ''}
          </div>
        </td>
      </tr>
    `
  }).join('')
}

// Filter Customers
function filterCustomers() {
  const searchTerm = document.getElementById('searchInput').value.toLowerCase()
  const dateFilter = document.getElementById('filterByDate').value

  filteredCustomers = customersList.filter(customer => {
    // Search filter
    const matchesSearch = !searchTerm ||
      (customer.name || '').toLowerCase().includes(searchTerm) ||
      (customer.mobile || '').includes(searchTerm) ||
      (customer.email || '').toLowerCase().includes(searchTerm)

    // Date filter
    let matchesDate = true
    if (dateFilter !== 'all') {
      const lastVisit = new Date(customer.lastVisit)
      const now = new Date()
      // Reset hours to compare dates properly
      const lastVisitDate = new Date(lastVisit)
      lastVisitDate.setHours(0, 0, 0, 0)
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      const yesterday = new Date(today)
      yesterday.setDate(yesterday.getDate() - 1)

      const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
      const firstDayLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      const lastDayLastMonth = new Date(now.getFullYear(), now.getMonth(), 0)
      lastDayLastMonth.setHours(23, 59, 59, 999)

      switch (dateFilter) {
        case 'today':
          matchesDate = lastVisitDate.getTime() === today.getTime()
          break
        case 'lastday':
          matchesDate = lastVisitDate.getTime() === yesterday.getTime()
          break
        case 'thismonth':
          matchesDate = lastVisit >= firstDayOfMonth
          break
        case 'lastmonth':
          matchesDate = lastVisit >= firstDayLastMonth && lastVisit <= lastDayLastMonth
          break
        case 'overdue':
          matchesDate = customer.status === 'overdue'
          break
        // Keep legacy Just In Case, or remove if unused. 
        // removing for cleaner code as html option is gone
      }
    }

    return matchesSearch && matchesDate
  })

  renderCustomerTable()
  renderCustomerStats() // Update stats based on filtered data
}

// View Customer Details
function viewCustomerDetails(customerId) {
  const customer = customersList.find(c => c.id === customerId)
  if (!customer) return
  window.currentViewedCustomerId = customer.id

  const lastVisitDate = new Date(customer.lastVisit)
  const daysAgo = Math.floor((Date.now() - lastVisitDate.getTime()) / (1000 * 60 * 60 * 24))

  const modalBody = document.getElementById('customerModalBody')
  modalBody.innerHTML = `
    <div class="customer-details">
      <div class="detail-section">
        <h3><i class="fas fa-user"></i> Personal Information</h3>
        <div class="detail-grid">
          <div class="detail-item">
            <label>Name:</label>
            <span>${escapeHtml(customer.name)}</span>
          </div>
          <div class="detail-item">
            <label>Customer ID:</label>
            <span>${escapeHtml(customer.customerId)}</span>
          </div>
          <div class="detail-item">
            <label>Mobile:</label>
            <span>${escapeHtml(customer.mobile)}</span>
          </div>
          <div class="detail-item">
            <label>Email:</label>
            <span>${escapeHtml(customer.email || 'Not provided')}</span>
          </div>
        </div>
      </div>
      
      <div class="detail-section">
        <h3><i class="fas fa-chart-line"></i> Visit History</h3>
        <div class="detail-grid">
          <div class="detail-item">
            <label>Last Visit:</label>
            <span>${lastVisitDate.toLocaleDateString()} (${daysAgo} days ago)</span>
          </div>
          <div class="detail-item">
            <label>Total Visits:</label>
            <span>${customer.totalBills}</span>
          </div>
          <div class="detail-item">
            <label>Total Spent:</label>
            <span>₹${customer.totalSpent.toFixed(2)}</span>
          </div>
          <div class="detail-item">
            <label>Status:</label>
            <span class="status-badge status-${customer.status}">${customer.status === 'overdue' ? 'Overdue' : customer.status === 'new' ? 'New' : 'Active'}</span>
          </div>
        </div>
      </div>
      
      ${customer.bills && customer.bills.length > 0 ? `
        <div class="detail-section">
          <h3><i class="fas fa-receipt"></i> Recent Bills</h3>
          <div class="bills-list">
            ${customer.bills.slice(0, 5).map(bill => `
              <div class="bill-item">
                <div class="bill-info">
                  <span class="bill-id">${escapeHtml(billLabel(bill))}</span>
                  <span class="bill-date">${new Date(bill.date).toLocaleDateString()}</span>
                </div>
                <div class="bill-amount">₹${(Number(bill.total) || 0).toFixed(2)}</div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `

  document.getElementById('customerModal').style.display = 'flex'
}

// Close Customer Modal
function closeCustomerModal() {
  document.getElementById('customerModal').style.display = 'none'
}

// Share Customer via WhatsApp
function shareCustomerViaWhatsApp(customerId = window.currentViewedCustomerId) {
  const customer = customersList.find(c => c.id === customerId)
  if (!customer) return

  const lastVisitDate = new Date(customer.lastVisit)
  const daysAgo = Math.floor((Date.now() - lastVisitDate.getTime()) / (1000 * 60 * 60 * 24))

  let message = `Hello ${customer.name}! 👋\n\n`
  message += `Thank you for choosing Silk & Shine Unisex Salon! 💇‍♀️✨\n\n`
  message += `We hope you enjoyed your last visit on ${lastVisitDate.toLocaleDateString()}. `
  message += `You've been a valued customer with ${customer.totalBills} visit${customer.totalBills !== 1 ? 's' : ''} and have spent ₹${customer.totalSpent.toFixed(2)} with us.\n\n`

  if (customer.status === 'overdue') {
    message += `🌟 We miss you! It's been ${daysAgo} days since your last visit. `
    message += `Book your next appointment and get 10% off on your next service!\n\n`
  } else if (customer.status === 'new') {
    message += `🎉 Welcome to our salon family! We're excited to serve you again soon.\n\n`
  } else {
    message += `💫 Ready for your next beauty treatment? Book your appointment today!\n\n`
  }

  message += `📞 Call us: +91-XXXX-XXXX\n`
  message += `📍 Visit us: [Your Salon Address]\n\n`
  message += `Thank you for your continued trust! 🙏`

  // Store current customer for WhatsApp sharing
  window.currentWhatsAppCustomer = customer
  window.currentWhatsAppMessage = message

  // Show WhatsApp modal
  document.getElementById('whatsappMessageContent').textContent = message
  document.getElementById('whatsappModal').style.display = 'flex'
}

// Close WhatsApp Modal
function closeWhatsAppModal() {
  document.getElementById('whatsappModal').style.display = 'none'
}

// Send WhatsApp Message
function sendWhatsAppMessage() {
  const customer = window.currentWhatsAppCustomer
  const message = window.currentWhatsAppMessage

  if (!customer || !message) return

  const whatsappUrl = `https://wa.me/91${(customer.mobile || '').replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(message)}`
  window.open(whatsappUrl, '_blank')

  closeWhatsAppModal()
  showToast('WhatsApp message opened!', 'success')
}

// Copy Message to Clipboard
function copyMessageToClipboard() {
  const message = window.currentWhatsAppMessage

  if (!message) return

  navigator.clipboard.writeText(message).then(() => {
    showToast('Message copied to clipboard!', 'success')
  }).catch(() => {
    showToast('Failed to copy message', 'error')
  })
}

// Send Reminder
function sendReminder(customerId) {
  const customer = customersList.find(c => c.id === customerId)
  if (!customer) return

  const lastVisitDate = new Date(customer.lastVisit)
  const daysAgo = Math.floor((Date.now() - lastVisitDate.getTime()) / (1000 * 60 * 60 * 24))

  let message = `Hi ${customer.name}! 🔔\n\n`
  message += `This is a friendly reminder from Silk & Shine Unisex Salon.\n\n`
  message += `It's been ${daysAgo} days since your last visit on ${lastVisitDate.toLocaleDateString()}. `
  message += `We miss you and would love to see you again! 💕\n\n`
  message += `🎁 Special offer: Book your next appointment and get 15% off on all services!\n\n`
  message += `📞 Call us: +91-XXXX-XXXX\n`
  message += `📍 Visit us: [Your Salon Address]\n\n`
  message += `We look forward to serving you again! ✨`

  // Store for WhatsApp sharing
  window.currentWhatsAppCustomer = customer
  window.currentWhatsAppMessage = message

  // Show WhatsApp modal
  document.getElementById('whatsappMessageContent').textContent = message
  document.getElementById('whatsappModal').style.display = 'flex'
}

// Refresh Customer Data
function refreshCustomerData() {
  showToast('Refreshing customer data...', 'info')
  loadCustomerData().then(() => {
    showToast('Customer data refreshed successfully!', 'success')
  }).catch(error => {
    console.error('Error refreshing customer data:', error)
    showToast('Error refreshing customer data', 'error')
  })
}

// Export Customers
function exportCustomers() {
  const csvContent = generateCustomerCSV(filteredCustomers)
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const link = document.createElement('a')

  if (link.download !== undefined) {
    const url = URL.createObjectURL(blob)
    link.setAttribute('href', url)
    link.setAttribute('download', `customers_${new Date().toISOString().split('T')[0]}.csv`)
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  showToast('Customer data exported successfully!', 'success')
}

// Generate Customer CSV
function generateCustomerCSV(customers) {
  const headers = ['Name', 'Customer ID', 'Mobile', 'Email', 'Last Visit', 'Total Bills', 'Total Spent', 'Status']
  const rows = customers.map(customer => [
    customer.name,
    customer.customerId,
    customer.mobile,
    customer.email || '',
    new Date(customer.lastVisit).toLocaleDateString(),
    customer.totalBills,
    customer.totalSpent.toFixed(2),
    customer.status
  ])

  return [headers, ...rows].map(row =>
    row.map(field => `"${String(field).replace(/"/g, '""')}"`).join(',')
  ).join('\n')
}

// Show Toast
function showToast(message, type = "info") {
  const toast = document.createElement("div")
  toast.className = `toast toast-${type}`
  toast.textContent = message
  document.body.appendChild(toast)

  setTimeout(() => {
    toast.classList.add("show")
  }, 10)

  setTimeout(() => {
    toast.classList.remove("show")
    setTimeout(() => toast.remove(), 300)
  }, 3000)
}

// Handle Logout
function handleLogout() {
  console.log("Logging out...")

  // Attempt Supabase sign out if available
  try {
    if (salonAuth) {
      salonAuth.logout().catch(function () { })
    }
  } catch (_) { }

  // Clear all session storage items
  try {
    sessionStorage.removeItem('salon_user_authenticated')
    sessionStorage.removeItem('salon_user_role')
    sessionStorage.removeItem('userSession')
    sessionStorage.removeItem('salon_user_id')
    sessionStorage.removeItem('salon_user_email')
  } catch (_) { }

  showToast("Logged out successfully!", "success")

  // Redirect to index.html (which has the login overlay)
  setTimeout(() => {
    window.location.href = "index.html"
  }, 200)
}

// Make functions globally accessible
window.viewCustomerDetails = viewCustomerDetails

// Open the billing page with this customer already filled in
function billCustomer(customerId) {
  const customer = customersList.find((c) => c.id === customerId)
  const mobile = ((customer && customer.mobile) || '').replace(/\D/g, '').slice(-10)
  if (!mobile) { alert('This customer has no mobile number saved.'); return }
  window.location.href = 'bill.html?mobile=' + encodeURIComponent(mobile)
}
window.billCustomer = billCustomer
window.closeCustomerModal = closeCustomerModal
window.shareCustomerViaWhatsApp = shareCustomerViaWhatsApp
window.closeWhatsAppModal = closeWhatsAppModal
window.sendWhatsAppMessage = sendWhatsAppMessage
window.copyMessageToClipboard = copyMessageToClipboard
window.sendReminder = sendReminder
window.filterCustomers = filterCustomers
window.refreshCustomerData = refreshCustomerData
window.exportCustomers = exportCustomers
window.handleLogout = handleLogout
