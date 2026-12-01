// Chart.js is loaded via CDN in index.html
// XLSX is loaded via CDN in index.html

// Data access and auth come from auth.js (Supabase)
let auth = null
let db = salonDb

// Global State
let currentUser = { uid: 'salon-user', email: 'salon@local.com' }
let currentPage = "dashboard"
let staffList = []
let clientList = []
let billsList = []
let servicesList = []
let rolesList = []
let dashboardInitialized = false

// Authentication is handled by the login overlay in index.html (admin / staff login).
// The dashboard only loads data once that login has succeeded.
function isAuthenticated() {
  return sessionStorage.getItem('salon_user_authenticated') === 'true'
}

// Called by index.html after a successful login, and on page load if already logged in.
async function initDashboard() {
  if (!isAuthenticated()) return
  if (dashboardInitialized) return
  // Only talk to Supabase once Supabase has confirmed a signed-in user
  const user = await salonAuth.ready
  if (!user) return
  dashboardInitialized = true
  await loadDashboard()
}

document.addEventListener("DOMContentLoaded", () => {
  if (isAuthenticated()) initDashboard()
})

// Load Dashboard
async function loadDashboard() {
  currentPage = "dashboard"
  await loadAllData()
  renderDashboard()
}

// Handle Logout
function handleLogout() {
  console.log("Logging out...")
  try { if (auth && auth.signOut) { auth.signOut().catch(function(){}) } } catch(_) {}
  try {
    sessionStorage.removeItem('salon_user_authenticated')
    sessionStorage.removeItem('salon_user_role')
    sessionStorage.removeItem('userSession')
    sessionStorage.removeItem('salon_user_id')
    sessionStorage.removeItem('salon_user_email')
  } catch(_) {}
  dashboardInitialized = false
  showToast("Logged out successfully!", "success")
  if (typeof window.showLogin === 'function') {
    try { window.showLogin() } catch(_) {}
  }
  return false
}

// Load data for the reports page. Reports only use bills, so only bills are fetched
// (each extra table would cost another slow round trip).
async function loadAllData() {
  try {
    if (!db) throw new Error("Supabase is not available")

    const billSnapshot = await db.collection("bills").get()
    billsList = billSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
    console.log("Loaded bills:", billsList.length)

    if (billsList.length === 0) {
      showToast("No billing data found. Create some bills to see reports!", "info")
    }
  } catch (error) {
    console.error("Error loading data from Supabase:", error)
    showToast("Error loading data: " + error.message, "error")
    billsList = []
  }
}
// Render Dashboard
function renderDashboard() {
  // Load default page content directly into the app div
  if (currentPage === "dashboard" || currentPage === "login") {
    switchPage("reports")
  } else {
    switchPage(currentPage)
  }
}

// Switch Page
function switchPage(page, clickedElement = null) {
  currentPage = page
  const app = document.getElementById("app")

  switch (page) {
    case "reports":
      renderReportsPage(app)
      break
  }

  // Update navbar
  document.querySelectorAll(".nav-btn").forEach((btn) => btn.classList.remove("active"))
  if (clickedElement) {
    clickedElement.closest(".nav-btn")?.classList.add("active")
  } else {
    // Find the button that corresponds to the current page
    // Highlight the sidebar link for this page (the reports page lives at index.html)
    const activeBtn = document.querySelector(`[onclick*="switchPage('${page}')"]`) ||
      document.querySelector('.navbar-menu a[href="index.html"]')
    if (activeBtn) {
      activeBtn.classList.add("active")
    }
  }
}

// Make functions globally accessible
window.switchPage = switchPage
window.initDashboard = initDashboard
window.handleLogout = handleLogout
window.updateDateRange = updateDateRange
window.filterReports = filterReports
window.downloadReport = downloadReport
window.refreshReportsData = refreshReportsData
window.renderReportsPage = renderReportsPage
window.loadAllData = loadAllData
// Export helper for date calcs if needed internally
window.getFilteredBills = getFilteredBills

// Render Reports Page
function renderReportsPage(container) {
  const filteredBills = getFilteredBills()
  
  // Handle case when no bills are available
  if (billsList.length === 0) {
    container.innerHTML = `
      <div class="no-data-container" style="text-align: center; padding: 4rem 2rem; color: #64748b;">
        <div style="font-size: 4rem; margin-bottom: 1rem;">📊</div>
        <h3 style="margin-bottom: 1rem; color: #374151;">No Billing Data Available</h3>
        <p style="margin-bottom: 2rem; font-size: 1.1rem;">Create some bills in the Billing section to see your reports and analytics.</p>
        <a href="bill.html" class="btn btn-primary" style="text-decoration: none;">
          <i class="fas fa-plus"></i> Create Your First Bill
        </a>
      </div>
    `
    return
  }
  
  // Calculate year-to-date sales (always show current year total, regardless of filter)
  const now = new Date()
  const firstDayOfYear = new Date(now.getFullYear(), 0, 1)
  firstDayOfYear.setHours(0, 0, 0, 0)
  const lastDayOfYear = new Date(now.getFullYear(), 11, 31)
  lastDayOfYear.setHours(23, 59, 59, 999)
  
  const yearBills = billsList.filter(bill => {
    const billDate = new Date(bill.date)
    return billDate >= firstDayOfYear && billDate <= lastDayOfYear
  })
  
  const totalSales = yearBills.reduce((sum, bill) => sum + (bill.total || 0), 0)
  const totalEarnings = totalSales
  const avgTransactionValue = filteredBills.length > 0 ? filteredBills.reduce((sum, bill) => sum + (bill.total || 0), 0) / filteredBills.length : 0
  
  // --- Dynamic Calculations for Specific Cards ---
  const dateRange = document.getElementById("dateRange")?.value || "today"
  
  // Card 2: Today / Last Day Revenue
  let card2Label = "Today's Revenue"
  let card2Value = 0
  let card2Subtext = "0 bills"

  if (dateRange === "lastday") {
    card2Label = "Last Day Revenue"
    // Calculate Last Day (Yesterday) specific revenue
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    const yStart = new Date(yesterday)
    yStart.setHours(0,0,0,0)
    const yEnd = new Date(yesterday)
    yEnd.setHours(23,59,59,999)

    const lastDayBills = billsList.filter(bill => {
      const d = new Date(bill.date)
      return d >= yStart && d <= yEnd
    })
    card2Value = lastDayBills.reduce((sum, b) => sum + (b.total || 0), 0)
    card2Subtext = `${lastDayBills.length} bills yesterday`
  } else {
    // Default to Today's Revenue for 'today', 'thismonth', 'custom' etc.
    // unless 'lastmonth' is selected, usually we still show Today's revenue or we could show N/A.
    // The requirement says "default today details should show".
    // So for 'today' and others, we show Today's revenue.
    const tStart = new Date()
    tStart.setHours(0,0,0,0)
    const tEnd = new Date()
    tEnd.setHours(23,59,59,999)

    const tBills = billsList.filter(bill => {
        const d = new Date(bill.date)
        return d >= tStart && d <= tEnd
    })
    card2Value = tBills.reduce((sum, b) => sum + (b.total || 0), 0)
    card2Subtext = `${tBills.length} bills today`
  }


  // Card 3: This Month / Last Month Revenue
  let card3Label = "This Month"
  let card3Value = 0
  let card3Subtext = "0 bills"

  if (dateRange === "lastmonth") {
    card3Label = "Last Month Revenue"
    // Calculate Last Month specific revenue
    const firstDayLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    firstDayLastMonth.setHours(0,0,0,0)
    const lastDayLastMonth = new Date(now.getFullYear(), now.getMonth(), 0)
    lastDayLastMonth.setHours(23,59,59,999)
    
    const lastMonthBills = billsList.filter(bill => {
        const d = new Date(bill.date)
        return d >= firstDayLastMonth && d <= lastDayLastMonth
    })
    card3Value = lastMonthBills.reduce((sum, b) => sum + (b.total || 0), 0)
    card3Subtext = `${lastMonthBills.length} bills last month`
  } else {
    // Default to This Month
    const mStart = new Date(now.getFullYear(), now.getMonth(), 1)
    mStart.setHours(0,0,0,0)
    const mEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0)
    mEnd.setHours(23,59,59,999)

    const mBills = billsList.filter(bill => {
        const d = new Date(bill.date)
        return d >= mStart && d <= mEnd
    })
    card3Value = mBills.reduce((sum, b) => sum + (b.total || 0), 0)
    card3Subtext = `${mBills.length} bills this month`
  }

  
  // Calculate top services
  const serviceStats = {}
  filteredBills.forEach(bill => {
    if (bill.services) {
      bill.services.forEach(service => {
        serviceStats[service.name] = (serviceStats[service.name] || 0) + service.qty
      })
    }
  })
  
  const topService = Object.entries(serviceStats).sort((a, b) => b[1] - a[1])[0]

  container.innerHTML = `
        <div class="stats-grid">
            <div class="stat-card">
                <div class="stat-icon" style="background: linear-gradient(135deg, #7c3aed 0%, #764ba2 100%);">
                    <i class="fas fa-dollar-sign"></i>
                </div>
                <div class="stat-content">
                    <p class="stat-label">Total Sales</p>
                    <h3 class="stat-value">₹${totalSales.toFixed(2)}</h3>
                    <p class="stat-subtext">${yearBills.length} transactions this year</p>
                </div>
            </div>

            <div class="stat-card">
                <div class="stat-icon" style="background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%);">
                    <i class="fas fa-calendar-day"></i>
                </div>
                <div class="stat-content">
                    <p class="stat-label">${card2Label}</p>
                    <h3 class="stat-value">₹${card2Value.toFixed(2)}</h3>
                    <p class="stat-subtext">${card2Subtext}</p>
                </div>
            </div>

            <div class="stat-card">
                <div class="stat-icon" style="background: linear-gradient(135deg, #43e97b 0%, #38f9d7 100%);">
                    <i class="fas fa-chart-line"></i>
                </div>
                <div class="stat-content">
                    <p class="stat-label">${card3Label}</p>
                    <h3 class="stat-value">₹${card3Value.toFixed(2)}</h3>
                    <p class="stat-subtext">${card3Subtext}</p>
                </div>
            </div>

            <div class="stat-card">
                <div class="stat-icon" style="background: linear-gradient(135deg, #ffa502 0%, #ff6b6b 100%);">
                    <i class="fas fa-star"></i>
                </div>
                <div class="stat-content">
                    <p class="stat-label">Top Service</p>
                    <h3 class="stat-value">${topService ? topService[0] : 'N/A'}</h3>
                    <p class="stat-subtext">${topService ? topService[1] + ' bookings' : 'No data'}</p>
                </div>
            </div>

            <div class="stat-card">
                <div class="stat-icon" style="background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%);">
                    <i class="fas fa-users"></i>
                </div>
                <div class="stat-content">
                    <p class="stat-label">Unique Clients</p>
                    <h3 class="stat-value">${getUniqueClients(filteredBills)}</h3>
                    <p class="stat-subtext">Avg: ₹${avgTransactionValue.toFixed(2)}</p>
                </div>
            </div>

            <div class="stat-card">
                <div class="stat-icon" style="background: linear-gradient(135deg, #7c3aed 0%, #764ba2 100%);">
                    <i class="fas fa-percentage"></i>
                </div>
                <div class="stat-content">
                    <p class="stat-label">Avg Discount</p>
                    <h3 class="stat-value">${getAverageDiscount(filteredBills).toFixed(1)}%</h3>
                    <p class="stat-subtext">Per transaction</p>
                </div>
            </div>
        </div>

        <div class="charts-grid">
            <div class="chart-card">
                <h3>Sales Trend (Last 30 Days)</h3>
                <canvas id="salesChart"></canvas>
            </div>
            <div class="chart-card">
                <h3>Payment Methods Distribution</h3>
                <canvas id="paymentChart"></canvas>
            </div>
            <div class="chart-card">
                <h3>Daily Revenue (Last 7 Days)</h3>
                <canvas id="dailyRevenueChart"></canvas>
            </div>
            <div class="chart-card">
                <h3>Top Services</h3>
                <canvas id="servicesChart"></canvas>
            </div>
        </div>

    `

  // Initialize Charts with proper cleanup
  setTimeout(() => {
    // Clear any existing charts first
    const chartElements = ['salesChart', 'paymentChart', 'dailyRevenueChart', 'servicesChart']
    chartElements.forEach(id => {
      const element = document.getElementById(id)
      const existing = element && typeof Chart !== 'undefined' && Chart.getChart ? Chart.getChart(element) : null
      if (existing) existing.destroy()
    })
    
    // Initialize all charts
    initializeSalesChart()
    initializePaymentChart()
    initializeDailyRevenueChart()
    initializeServicesChart()
  }, 200)
}


// Replace an empty chart canvas with a friendly message (setting innerHTML on a canvas does nothing)
function showChartEmpty(canvas, message) {
  const note = document.createElement('div')
  note.style.cssText = 'text-align: center; padding: 2rem; color: #64748b;'
  note.textContent = message
  canvas.replaceWith(note)
}

// Helper Functions
function getFilteredBills() {
  const dateRange = document.getElementById("dateRange")?.value || "thismonth"
  const fromDate = document.getElementById("fromDate")?.value
  const toDate = document.getElementById("toDate")?.value
  
  let filteredBills = [...billsList]
  const now = new Date()
  
  if (dateRange === "custom" && fromDate && toDate) {
    const startDate = new Date(fromDate)
    startDate.setHours(0, 0, 0, 0)
    const endDate = new Date(toDate)
    endDate.setHours(23, 59, 59, 999)
    filteredBills = billsList.filter(bill => {
      const billDate = new Date(bill.date)
      return billDate >= startDate && billDate <= endDate
    })
  } else if (dateRange === "today") {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const tomorrow = new Date(today)
    tomorrow.setDate(tomorrow.getDate() + 1)
    filteredBills = billsList.filter(bill => {
      const billDate = new Date(bill.date)
      return billDate >= today && billDate < tomorrow
    })
  } else if (dateRange === "lastday") {
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    yesterday.setHours(0, 0, 0, 0)
    const today = new Date(yesterday)
    today.setDate(today.getDate() + 1)
    filteredBills = billsList.filter(bill => {
      const billDate = new Date(bill.date)
      return billDate >= yesterday && billDate < today
    })
  } else if (dateRange === "thismonth") {
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1)
    firstDay.setHours(0, 0, 0, 0)
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0)
    lastDay.setHours(23, 59, 59, 999)
    filteredBills = billsList.filter(bill => {
      const billDate = new Date(bill.date)
      return billDate >= firstDay && billDate <= lastDay
    })
  } else if (dateRange === "lastmonth") {
    const firstDay = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    firstDay.setHours(0, 0, 0, 0)
    const lastDay = new Date(now.getFullYear(), now.getMonth(), 0)
    lastDay.setHours(23, 59, 59, 999)
    filteredBills = billsList.filter(bill => {
      const billDate = new Date(bill.date)
      return billDate >= firstDay && billDate <= lastDay
    })
  }
  
  return filteredBills
}

function getUniqueClients(bills) {
  const uniqueClients = new Set()
  bills.forEach(bill => {
    if (bill.clientMobile) {
      uniqueClients.add(bill.clientMobile)
    }
  })
  return uniqueClients.size
}

function getAverageDiscount(bills) {
  if (bills.length === 0) return 0
  const totalDiscount = bills.reduce((sum, bill) => sum + (bill.discount || 0), 0)
  const totalAmount = bills.reduce((sum, bill) => sum + (bill.subtotal || bill.total), 0)
  return totalAmount > 0 ? (totalDiscount / totalAmount) * 100 : 0
}

// Update Date Range
function updateDateRange() {
  const dateRange = document.getElementById("dateRange").value
  const fromDateInput = document.getElementById("fromDate")
  const toDateInput = document.getElementById("toDate")

  if (dateRange === "custom") {
    fromDateInput.style.display = "block"
    toDateInput.style.display = "block"
  } else {
    fromDateInput.style.display = "none"
    toDateInput.style.display = "none"
  }
  
  // Refresh the reports when date range changes
  renderReportsPage(document.getElementById("app"))
}

// Initialize Sales Chart
function initializeSalesChart() {
  const ctx = document.getElementById("salesChart")
  if (!ctx) return

  // Trend charts always cover a fixed window, so they use all bills rather than the date filter
  const filteredBills = billsList
  
  // Handle empty data
  if (filteredBills.length === 0) {
    showChartEmpty(ctx, 'No data available for the selected period')
    return
  }
  
  const last30Days = getLast30Days()
  const salesData = last30Days.map((date) => {
    const dayBills = filteredBills.filter((bill) => {
      const billDate = new Date(bill.date)
      return billDate.toDateString() === date.toDateString()
    })
    return dayBills.reduce((sum, bill) => sum + (bill.total || 0), 0)
  })

  // Destroy existing chart if it exists
  if (ctx.chart) {
    ctx.chart.destroy()
  }

  ctx.chart = new Chart(ctx, {
    type: "line",
    data: {
      labels: last30Days.map((d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" })),
      datasets: [
        {
          label: "Daily Sales (₹)",
          data: salesData,
          borderColor: "#7c3aed",
          backgroundColor: "rgba(124, 58, 237, 0.1)",
          tension: 0.4,
          fill: true,
          pointRadius: 4,
          pointBackgroundColor: "#7c3aed",
          pointHoverRadius: 6,
          pointHoverBackgroundColor: "#7c3aed",
          pointHoverBorderColor: "#fff",
          pointHoverBorderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { 
        legend: { 
          display: true,
          position: 'top'
        },
        tooltip: {
          mode: 'index',
          intersect: false,
          callbacks: {
            label: function(context) {
              return `Sales: ₹${context.parsed.y.toFixed(2)}`
            }
          }
        }
      },
      scales: { 
        y: { 
          beginAtZero: true,
          ticks: {
            callback: function(value) {
              return '₹' + value.toFixed(0)
            }
          }
        },
        x: {
          grid: {
            display: false
          }
        }
      },
      interaction: {
        mode: 'nearest',
        axis: 'x',
        intersect: false
      }
    },
  })
}


// Initialize Payment Methods Chart
function initializePaymentChart() {
  const ctx = document.getElementById("paymentChart")
  if (!ctx) return

  const filteredBills = getFilteredBills()
  
  // Handle empty data
  if (filteredBills.length === 0) {
    showChartEmpty(ctx, 'No payment data available')
    return
  }
  
  const paymentMethods = {}
  filteredBills.forEach((bill) => {
    const method = bill.paymentMethod || 'Unknown'
    paymentMethods[method] = (paymentMethods[method] || 0) + (bill.total || 0)
  })

  // Destroy existing chart if it exists
  if (ctx.chart) {
    ctx.chart.destroy()
  }

  const colors = ["#7c3aed", "#a78bfa", "#38bdf8", "#34d399", "#fbbf24", "#f472b6"]
  const labels = Object.keys(paymentMethods)
  const data = Object.values(paymentMethods)

  ctx.chart = new Chart(ctx, {
    type: "doughnut",
    data: {
      labels: labels,
      datasets: [
        {
          data: data,
          backgroundColor: colors.slice(0, labels.length),
          borderColor: "white",
          borderWidth: 3,
          hoverBorderWidth: 4,
          hoverOffset: 10,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { 
        legend: { 
          position: "bottom",
          labels: {
            padding: 20,
            usePointStyle: true,
            font: {
              size: 12
            }
          }
        },
        tooltip: {
          callbacks: {
            label: function(context) {
              const total = context.dataset.data.reduce((a, b) => a + b, 0)
              const percentage = ((context.parsed / total) * 100).toFixed(1)
              return `${context.label}: ₹${context.parsed.toFixed(2)} (${percentage}%)`
            }
          }
        }
      },
      cutout: '60%',
      animation: {
        animateRotate: true,
        animateScale: true
      }
    },
  })
}

// Initialize Daily Revenue Chart
function initializeDailyRevenueChart() {
  const ctx = document.getElementById("dailyRevenueChart")
  if (!ctx) return

  // Trend charts always cover a fixed window, so they use all bills rather than the date filter
  const filteredBills = billsList
  
  // Handle empty data
  if (filteredBills.length === 0) {
    showChartEmpty(ctx, 'No revenue data available')
    return
  }
  
  const last7Days = getLast7Days()
  const revenueData = last7Days.map((date) => {
    const dayBills = filteredBills.filter((bill) => {
      const billDate = new Date(bill.date)
      return billDate.toDateString() === date.toDateString()
    })
    return dayBills.reduce((sum, bill) => sum + (bill.total || 0), 0)
  })

  // Destroy existing chart if it exists
  if (ctx.chart) {
    ctx.chart.destroy()
  }

  ctx.chart = new Chart(ctx, {
    type: "bar",
    data: {
      labels: last7Days.map((d) => d.toLocaleDateString("en-US", { weekday: "short", day: "numeric" })),
      datasets: [
        {
          label: "Daily Revenue (₹)",
          data: revenueData,
          backgroundColor: "rgba(67, 233, 123, 0.8)",
          borderColor: "#43e97b",
          borderWidth: 2,
          borderRadius: 6,
          borderSkipped: false,
          hoverBackgroundColor: "rgba(67, 233, 123, 1)",
          hoverBorderColor: "#38f9d7",
          hoverBorderWidth: 3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { 
        legend: { 
          display: false 
        },
        tooltip: {
          callbacks: {
            label: function(context) {
              return `Revenue: ₹${context.parsed.y.toFixed(2)}`
            }
          }
        }
      },
      scales: { 
        y: { 
          beginAtZero: true,
          ticks: {
            callback: function(value) {
              return '₹' + value.toFixed(0)
            }
          },
          grid: {
            color: 'rgba(0,0,0,0.1)'
          }
        },
        x: {
          grid: {
            display: false
          }
        }
      },
      animation: {
        duration: 1000,
        easing: 'easeInOutQuart'
      }
    },
  })
}

// Initialize Services Chart
function initializeServicesChart() {
  const ctx = document.getElementById("servicesChart")
  if (!ctx) return

  const filteredBills = getFilteredBills()
  
  // Handle empty data
  if (filteredBills.length === 0) {
    showChartEmpty(ctx, 'No service data available')
    return
  }
  
  const serviceStats = {}
  filteredBills.forEach(bill => {
    if (bill.services && Array.isArray(bill.services)) {
      bill.services.forEach(service => {
        if (service.name && service.qty) {
          serviceStats[service.name] = (serviceStats[service.name] || 0) + service.qty
        }
      })
    }
  })

  const topServices = Object.entries(serviceStats)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8) // Show top 8 services

  // Destroy existing chart if it exists
  if (ctx.chart) {
    ctx.chart.destroy()
  }

  const colors = ["#7c3aed", "#a78bfa", "#38bdf8", "#34d399", "#fbbf24", "#f472b6", "#818cf8", "#fb923c"]

  ctx.chart = new Chart(ctx, {
    type: "bar",
    data: {
      labels: topServices.map(s => s[0]),
      datasets: [
        {
          label: "Bookings",
          data: topServices.map(s => s[1]),
          backgroundColor: colors.slice(0, topServices.length),
          borderColor: "white",
          borderWidth: 2,
          borderRadius: 4,
          borderSkipped: false,
          hoverBackgroundColor: colors.slice(0, topServices.length).map(color => color + 'DD'),
          hoverBorderColor: "#fff",
          hoverBorderWidth: 3,
        },
      ],
    },
    options: {
      indexAxis: 'y', // This makes it horizontal
      responsive: true,
      maintainAspectRatio: false,
      plugins: { 
        legend: { 
          display: false 
        },
        tooltip: {
          callbacks: {
            label: function(context) {
              return `${context.label}: ${context.parsed.x} bookings`
            }
          }
        }
      },
      scales: { 
        x: { 
          beginAtZero: true,
          ticks: {
            stepSize: 1,
            callback: function(value) {
              return Math.floor(value) === value ? value : null
            }
          },
          grid: {
            color: 'rgba(0,0,0,0.1)'
          }
        },
        y: { 
          beginAtZero: true,
          grid: {
            display: false
          }
        }
      },
      animation: {
        duration: 1200,
        easing: 'easeInOutQuart'
      }
    },
  })
}


// Get Last 30 Days
function getLast30Days() {
  const days = []
  for (let i = 29; i >= 0; i--) {
    const date = new Date()
    date.setDate(date.getDate() - i)
    days.push(date)
  }
  return days
}

// Get Last 7 Days
function getLast7Days() {
  const days = []
  for (let i = 6; i >= 0; i--) {
    const date = new Date()
    date.setDate(date.getDate() - i)
    days.push(date)
  }
  return days
}

// Get Last 12 Months
function getLast12Months() {
  const months = []
  for (let i = 11; i >= 0; i--) {
    const date = new Date()
    date.setMonth(date.getMonth() - i)
    months.push(date)
  }
  return months
}



















// Filter Reports
function filterReports() {
  const fromDate = document.getElementById("fromDate").value
  const toDate = document.getElementById("toDate").value

  if (!fromDate || !toDate) {
    showToast("Please select date range", "error")
    return
  }

  // Set the date range to custom and trigger update
  document.getElementById("dateRange").value = "custom"
  updateDateRange()
  
  const filtered = getFilteredBills()
  showToast(`Found ${filtered.length} bills in selected range`, "success")
}

// Download Report
async function downloadReport() {
  const filteredBills = getFilteredBills()
  
  if (filteredBills.length === 0) {
    showToast("No data available to download", "info")
    return
  }

  const data = filteredBills.map((bill) => ({
    Date: new Date(bill.date).toLocaleDateString(),
    Time: new Date(bill.date).toLocaleTimeString(),
    BillNo: billLabel(bill),
    Client: bill.clientName,
    Mobile: bill.clientMobile,
    Staff: bill.staffName || 'N/A',
    Amount: bill.total,
    Discount: bill.discount || 0,
    Payment: bill.paymentMethod,
    Services: bill.services ? bill.services.map(s => s.name).join(', ') : 'N/A'
  }))

  // Try XLSX first (loaded on demand), fallback to CSV
  await window.loadXLSX()
  if (typeof XLSX !== 'undefined') {
    try {
      const ws = XLSX.utils.json_to_sheet(data)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, "Bills")
      XLSX.writeFile(wb, `salon-report-${new Date().toISOString().split('T')[0]}.xlsx`)
      showToast("Excel report downloaded successfully!", "success")
      return
    } catch (error) {
      console.error("Error with XLSX:", error)
      // Fall through to CSV
    }
  }

  // Fallback to CSV download
  try {
    downloadCSVReport(data)
  } catch (error) {
    console.error("Error downloading CSV report:", error)
    showToast("Error downloading report: " + error.message, "error")
  }
}

// CSV Download Fallback
function downloadCSVReport(data) {
  // Create CSV content
  const headers = Object.keys(data[0])
  const csvContent = [
    headers.join(','),
    ...data.map(row => 
      headers.map(header => {
        const value = row[header]
        // Escape commas and quotes in CSV
        if (typeof value === 'string' && (value.includes(',') || value.includes('"'))) {
          return `"${value.replace(/"/g, '""')}"`
        }
        return value
      }).join(',')
    )
  ].join('\n')

  // Create and download file
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.setAttribute('href', url)
  link.setAttribute('download', `salon-report-${new Date().toISOString().split('T')[0]}.csv`)
  link.style.visibility = 'hidden'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  
  showToast("CSV report downloaded successfully!", "success")
}

// Refresh Reports Data
function refreshReportsData() {
  showToast("Refreshing reports data...", "info")
  loadAllData().then(() => {
    renderReportsPage(document.getElementById("app"))
    showToast("Reports data refreshed successfully!", "success")
  }).catch(error => {
    console.error("Error refreshing reports data:", error)
    showToast("Error refreshing data: " + error.message, "error")
  })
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







