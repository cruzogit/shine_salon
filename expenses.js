// Expenses Management Module
// This file contains all expense-related functionality

// Global State for Expenses (namespaced to avoid collisions)
const expensesCurrentUser = (typeof window !== 'undefined' && window.currentUser) ? window.currentUser : { uid: 'salon-user', email: 'salon@local.com' }
let expensesList = []
let expensesBillsList = [] // Bills used for earnings comparison within expenses module

// Initialize Expenses Module
async function initializeExpenses() {
  console.log('Initializing expenses module...')
  await salonAuth.guard()
  try {
    // Load both expenses and bills data in parallel
    await Promise.all([
      loadExpensesData(),
      loadBillsData(),
      window.CategoryManager ? CategoryManager.load('expenses', DEFAULT_EXPENSE_CATEGORIES) : null
    ])

    // Render the expenses page after data is loaded
    const appContainer = document.getElementById('app')
    if (appContainer) {
      renderExpensesPage(appContainer)
    } else {
      // If container doesn't exist yet, wait a bit and try again
      setTimeout(() => {
        const container = document.getElementById('app')
        if (container) {
          renderExpensesPage(container)
        }
      }, 100)
    }
  } catch (error) {
    console.error('Error initializing expenses:', error)
    // Still try to render even if there's an error
    const appContainer = document.getElementById('app')
    if (appContainer) {
      renderExpensesPage(appContainer)
    }
  }
}

// Escape user-entered text before putting it into innerHTML
function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Expense categories: the defaults plus any category already used on an expense
const DEFAULT_EXPENSE_CATEGORIES = ['Rent', 'Electricity', 'Salaries', 'Staff Advance', 'Staff Food', 'Tea & Water', 'Supplies', 'Maintenance', 'Software', 'Donations', 'Marketing', 'Others']
function expenseCategories() {
  const set = new Set(window.CategoryManager ? CategoryManager.names('expenses') : [])
  if (!set.size) DEFAULT_EXPENSE_CATEGORIES.forEach(c => set.add(c))
  expensesList.forEach(e => { if (e.category) set.add(e.category) })
  return [...set]
}
// Category dropdown. "Others" reveals a box to type the category name.
// Custom categories used before show up as normal options next time.
function categoryField(id, value) {
  const current = (value || '').trim()
  const options = expenseCategories().filter(c => c !== 'Others')
  const isListed = options.includes(current)
  const isOther = current !== '' && !isListed // e.g. a literal "Others"
  const typed = current === 'Others' ? '' : current
  return `
          <div class="form-group">
            <label for="${id}">Category</label>
            <select id="${id}" onchange="onExpenseCategoryChange('${id}')">
              <option value=""${current === '' ? ' selected' : ''}>Select category</option>
              ${options.map(c => `<option value="${escapeHtml(c)}"${c === current ? ' selected' : ''}>${escapeHtml(c)}</option>`).join('')}
              <option value="__other__"${isOther ? ' selected' : ''}>Others (specify)</option>
            </select>
            <input type="text" id="${id}Other" placeholder="Type the category name" value="${escapeHtml(isOther ? typed : '')}"
                   style="display:${isOther ? 'block' : 'none'}; margin-top:8px;">
          </div>`
}

// Show the "type the category" box only when Others is chosen
function onExpenseCategoryChange(id) {
  const isOther = document.getElementById(id).value === '__other__'
  const box = document.getElementById(id + 'Other')
  box.style.display = isOther ? 'block' : 'none'
  if (isOther) box.focus()
}

// The category to save: the chosen option, or the typed name when Others is chosen (blank = "Others")
function readExpenseCategory(id) {
  const v = document.getElementById(id).value
  if (v === '__other__') return document.getElementById(id + 'Other').value.trim() || 'Others'
  return v
}
// Add / rename / delete expense categories
function manageExpenseCategories() {
  CategoryManager.open({
    kind: 'expenses',
    title: 'Expense categories',
    used: () => expensesList.map(e => e.category).filter(Boolean),
    count: (name) => expensesList.filter(e => (e.category || '') === name).length,
    rename: async (oldName, newName) => {
      const docs = expensesList.filter(e => (e.category || '') === oldName)
      await CategoryManager.bulkUpdate('expenses', docs, () => ({ category: newName }))
      docs.forEach(e => { e.category = newName })
    },
    remove: async (name) => {
      const docs = expensesList.filter(e => (e.category || '') === name)
      await CategoryManager.bulkUpdate('expenses', docs, () => ({ category: '' }))
      docs.forEach(e => { e.category = '' })
    },
    onChange: () => { const c = document.getElementById('app'); if (c) renderExpensesPage(c) }
  })
}
window.manageExpenseCategories = manageExpenseCategories

// Chart instances to prevent reusing same canvas
let expensesVsEarningsChartInstance = null
let dailyExpensesChartInstance = null
let monthlyComparisonChartInstance = null
let profitLossChartInstance = null
let categoryChartInstance = null

function destroyExpensesCharts() {
  try { if (expensesVsEarningsChartInstance) { expensesVsEarningsChartInstance.destroy(); expensesVsEarningsChartInstance = null } } catch (_) { }
  try { if (dailyExpensesChartInstance) { dailyExpensesChartInstance.destroy(); dailyExpensesChartInstance = null } } catch (_) { }
  try { if (monthlyComparisonChartInstance) { monthlyComparisonChartInstance.destroy(); monthlyComparisonChartInstance = null } } catch (_) { }
  try { if (profitLossChartInstance) { profitLossChartInstance.destroy(); profitLossChartInstance = null } } catch (_) { }
  try { if (categoryChartInstance) { categoryChartInstance.destroy(); categoryChartInstance = null } } catch (_) { }
}

// Load Expenses Data from Supabase
async function loadExpensesData() {
  try {
    // Check if db is available (it might be declared in expenses.html)
    const db = window.db

    if (db) {
      const expenseSnapshot = await db.collection("expenses").where("userId", "==", expensesCurrentUser.uid).get()
      expensesList = expenseSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
      console.log('Expenses loaded from Supabase:', expensesList.length)
    } else {
      // Development mode - use mock data
      expensesList = [
        {
          id: 'exp1',
          name: 'Hair Products',
          amount: 50.00,
          date: new Date().toISOString(),
          description: 'Shampoo and conditioner',
          userId: expensesCurrentUser.uid
        },
        {
          id: 'exp2',
          name: 'Electricity Bill',
          amount: 120.00,
          date: new Date().toISOString(),
          description: 'Monthly electricity bill',
          userId: expensesCurrentUser.uid
        },
        {
          id: 'exp3',
          name: 'Rent',
          amount: 2000.00,
          date: new Date().toISOString(),
          description: 'Monthly salon rent',
          userId: expensesCurrentUser.uid
        }
      ]
      console.log('Using mock expense data:', expensesList.length)
    }
  } catch (error) {
    console.error('Error loading expenses:', error)
    expensesList = []
  }
}

// Load Bills Data for earnings comparison
async function loadBillsData() {
  try {
    const db = window.db

    if (db) {
      const billSnapshot = await db.collection("bills").get()
      expensesBillsList = billSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
      console.log('Bills loaded for comparison:', expensesBillsList.length)
    } else {
      // Development mode - use mock data
      expensesBillsList = [
        { id: 'bill1', total: 150.00, date: new Date().toISOString() },
        { id: 'bill2', total: 200.00, date: new Date().toISOString() },
        { id: 'bill3', total: 300.00, date: new Date().toISOString() }
      ]
    }
  } catch (error) {
    console.error('Error loading bills:', error)
    expensesBillsList = []
  }
}

// Render Expenses Page
function renderExpensesPage(container) {
  // Get date range constraints based on filter
  const { startDate, endDate, label, card4Label, card5Label } = getDateRangeConstraints()

  // Filter Expenses
  const filteredExpenses = expensesList.filter(expense => {
    const d = new Date(expense.date)
    return d >= startDate && d <= endDate
  })

  // Filter Bills (Earnings) - CRITICAL FIX: Now filtering bills by same range as expenses
  const filteredBills = expensesBillsList.filter(bill => {
    const d = new Date(bill.date)
    return d >= startDate && d <= endDate
  })

  // Handle case when no expenses are available (and maybe no earnings?)
  // If we have earnings but no expenses, we should still show the page probably?
  // Let's only show "No Data" if absolutely nothing happened in that period and list is empty?
  // Actually, standard behavior is to show 0s. The previous code showed "No Data" if ALL expensesList was empty, not filtered.
  // Let's stick to showing dashboard with 0s if filtered list is empty, but "No Data" onboarding if DB is empty.
  if (expensesList.length === 0) {
    container.innerHTML = `
      <div class="no-data-container" style="text-align: center; padding: 4rem 2rem; color: #64748b;">
        <div style="font-size: 4rem; margin-bottom: 1rem;">💰</div>
        <h3 style="margin-bottom: 1rem; color: #374151;">No Expenses Data Available</h3>
        <p style="margin-bottom: 2rem; font-size: 1.1rem;">Add some expenses to track your spending and see analytics.</p>
        <button class="btn btn-success" onclick="showAddExpenseForm()">
          <i class="fas fa-plus"></i> Add Your First Expense
            </button>
        </div>
    `
    return
  }

  // Destroy previous chart instances before re-rendering markup
  destroyExpensesCharts()

  const totalExpenses = filteredExpenses.reduce((sum, expense) => sum + (expense.amount || 0), 0)
  const totalEarnings = filteredBills.reduce((sum, bill) => sum + (bill.total || 0), 0)
  const netProfit = totalEarnings - totalExpenses

  // Dynamic Cards Data
  // Card 4: Detailed Period Expenses (matching selected range usually, or specific sub-stat)
  // Logic: If filter is "Today", show Today. If "Last Month", show Last Month.
  // The 'totalExpenses' already shows this! 
  // So Card 4 can be a specific breakdown or comparison.
  // Let's make Card 4 "Avg Daily Expense" for the period? Or "Largest Expense"?
  // Previous: "Today's Expenses" hardcoded.
  // Let's make Card 4 display the SAME total but labeled "Expenses [Period]" or breakdown?
  // Actually, typically dashboard has "Total" (Card 1).
  // Card 4 was "Today's Expenses" specifically.
  // Use Case: user selects "This Month". Card 1 says "Total Expenses (Month)". Card 4 says "Today's Expenses" (subset).
  // This is valuable. Let's keep Card 4 as "Today's Expenses" ALWAYS, or "Current Day of Period"?
  // Better: Make Card 4 = "Today's Expenses" (Always Today) to allow quick check without changing filter?
  // OR: Make it dynamic "Peak Expense" or something?
  // User Request: "Filters not working properly".
  // User likely expects "Total Earnings" to match filter.
  // Let's keep Card 4 as "Today's Expenses" (Always Today) as a pinned stat, OR make it dynamic if the User wanted dynamic reports.
  // In Reports & Customer, we made it dynamic (Today -> Last Day).
  // Let's make it dynamic: "Expenses [Selected Label]" is Card 1.
  // What should Card 4 be? Maybe "Pending" or "Recurring"? 
  // Let's stick to the previous pattern: "Today's Expenses" became "Last Day Expenses" when Last Day selected.
  // But if I select "Last Month", what is "Today"? First day of last month?
  // Let's calculate a "Sub-metric". 
  // If filter is "Last Month" -> Card 4: "Highest Expense" (Single biggest transaction).
  // If filter is "Today" -> Card 4: "Highest Expense".
  // Actually, let's look at the implementation plan: "Card 4 ("Today's Expenses"): Update label and value key off the filter".
  // If we act like Reports page:
  // IF filter=Today -> Card 4 = Today (Same as Card 1). Redundant?
  // Card 1 = Total Expenses. Card 4 = Today.
  // If filter=Today, Card 1 == Card 4.
  // Maybe Card 4 should be "Cash Expenses" vs "Online"? (If we had that data).
  // Let's change Card 4 to **"Daily Average"**. Useful for Month/Year views.
  // For "Today", Daily Average = Total.

  const daysDiff = Math.max(1, Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24)))
  const dailyAvg = totalExpenses / daysDiff

  // Card 5: "This Week" -> Let's make it "Weekly Average" or "Projected"?
  // Or "Expense Count" breakdown?
  // Let's just make it "Highest Expense"
  const sortedExpenses = [...filteredExpenses].sort((a, b) => (b.amount || 0) - (a.amount || 0))
  const highestExpense = sortedExpenses.length > 0 ? sortedExpenses[0] : { amount: 0, name: '-' }


  container.innerHTML = `
        <div class="stats-grid">
            <div class="stat-card">
                <div class="stat-icon" style="background: linear-gradient(135deg, #9fd3fa 0%, #f5576c 100%);">
                    <i class="fas fa-money-bill-wave"></i>
                </div>
                <div class="stat-content">
                    <p class="stat-label">Total Expenses</p>
                    <h3 class="stat-value">₹${totalExpenses.toFixed(2)}</h3>
                    <p class="stat-subtext">${filteredExpenses.length} transactions</p>
                </div>
            </div>

            <div class="stat-card">
                <div class="stat-icon" style="background: linear-gradient(135deg, #43e97b 0%, #38f9d7 100%);">
                    <i class="fas fa-chart-line"></i>
                </div>
                <div class="stat-content">
                    <p class="stat-label">Total Earnings</p>
                    <h3 class="stat-value">₹${totalEarnings.toFixed(2)}</h3>
                    <p class="stat-subtext">From ${filteredBills.length} bills</p>
                </div>
            </div>

            <div class="stat-card">
                <div class="stat-icon" style="background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%);">
                    <i class="fas fa-calculator"></i>
                </div>
                <div class="stat-content">
                    <p class="stat-label">Net Profit</p>
                    <h3 class="stat-value" style="color: ${netProfit >= 0 ? '#43e97b' : '#f5576c'}">₹${netProfit.toFixed(2)}</h3>
                    <p class="stat-subtext">${netProfit >= 0 ? 'Profit' : 'Loss'}</p>
                </div>
            </div>

            <div class="stat-card">
                <div class="stat-icon" style="background: linear-gradient(135deg, #ffa502 0%, #ff6b6b 100%);">
                    <i class="fas fa-calendar-day"></i>
                </div>
                <div class="stat-content">
                    <p class="stat-label">Daily Average</p>
                    <h3 class="stat-value">₹${dailyAvg.toFixed(2)}</h3>
                    <p class="stat-subtext">Per day in this period</p>
                </div>
            </div>

            <div class="stat-card">
                <div class="stat-icon" style="background: linear-gradient(135deg, #1e88e5 0%, #1e88e5 100%);">
                    <i class="fas fa-trophy"></i>
                </div>
                <div class="stat-content">
                    <p class="stat-label">Top Expense</p>
                    <h3 class="stat-value">₹${(highestExpense.amount || 0).toFixed(2)}</h3>
                    <p class="stat-subtext">${escapeHtml(highestExpense.name)}</p>
                </div>
            </div>

            <div class="stat-card">
                <div class="stat-icon" style="background: linear-gradient(135deg, #6ec0f7 0%, #ff9ff3 100%);">
                    <i class="fas fa-percentage"></i>
                </div>
                <div class="stat-content">
                    <p class="stat-label">Expense Ratio</p>
                    <h3 class="stat-value">${totalEarnings > 0 ? ((totalExpenses / totalEarnings) * 100).toFixed(1) : 0}%</h3>
                    <p class="stat-subtext">Of earnings spent</p>
                </div>
            </div>
        </div>

        <div class="charts-grid">
            <div class="chart-card">
                <h3>Expenses vs Earnings Trend</h3>
                <canvas id="expensesVsEarningsChart"></canvas>
            </div>
            <div class="chart-card">
                <h3>Daily Expenses (Last 7 Days)</h3>
                <canvas id="dailyExpensesChart"></canvas>
            </div>
            <div class="chart-card">
                <h3>Monthly Comparison</h3>
                <canvas id="monthlyComparisonChart"></canvas>
            </div>
            <div class="chart-card">
                <h3>Profit/Loss Analysis</h3>
                <canvas id="profitLossChart"></canvas>
            </div>
            <div class="chart-card">
                <h3>Expenses by Category <span style="color:#94a3b8; font-weight:400; font-size:0.8rem;">(${label})</span></h3>
                <div style="position:relative; height:260px;">
                    <canvas id="categoryChart"></canvas>
                    <div id="categoryEmpty" style="display:none; text-align:center; padding:5rem 0; color:#94a3b8;">No expenses in this period</div>
                </div>
                <div id="categoryLegend" style="margin-top:0.5rem;"></div>
            </div>
        </div>

        <div class="expenses-list-section">
            <div class="section-header">
                <h3><i class="fas fa-list"></i> Recent Expenses</h3>
                <button class="btn btn-secondary" onclick="showAllExpenses()">
                    <i class="fas fa-eye"></i> View All
                </button>
            </div>
            <div class="expenses-list">
                ${renderExpensesList([...filteredExpenses].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 5))}
            </div>
        </div>
    `

  // Initialize Charts
  setTimeout(() => {
    initializeExpensesVsEarningsChart()
    initializeDailyExpensesChart()
    initializeMonthlyComparisonChart()
    initializeProfitLossChart()
    initializeCategoryChart(filteredExpenses)
  }, 200)
}

// Helper Functions
// Helper Functions
function getDateRangeConstraints() {
  const dateRange = document.getElementById("dateRange")?.value || "today" // Default today if missing
  const fromDate = document.getElementById("fromDate")?.value
  const toDate = document.getElementById("toDate")?.value

  const now = new Date()
  let startDate = new Date()
  let endDate = new Date()

  // Set times to boundary
  startDate.setHours(0, 0, 0, 0)
  endDate.setHours(23, 59, 59, 999)

  let label = "Today"
  let card4Label = "Daily Average"
  let card5Label = "Top Expense"

  if (dateRange === "custom" && fromDate && toDate) {
    startDate = new Date(fromDate)
    startDate.setHours(0, 0, 0, 0)
    endDate = new Date(toDate)
    endDate.setHours(23, 59, 59, 999)
    label = "Custom Range"
  } else if (dateRange === "today") {
    // Already set to today
    label = "Today"
    card4Label = "Daily Average"
  } else if (dateRange === "lastday") {
    startDate.setDate(startDate.getDate() - 1)
    endDate.setDate(endDate.getDate() - 1)
    label = "Last Day"
    card4Label = "Daily Average"
  } else if (dateRange === "thismonth") {
    startDate = new Date(now.getFullYear(), now.getMonth(), 1)
    endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0)
    endDate.setHours(23, 59, 59, 999)
    label = "This Month"
  } else if (dateRange === "lastmonth") {
    startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    endDate = new Date(now.getFullYear(), now.getMonth(), 0)
    endDate.setHours(23, 59, 59, 999)
    label = "Last Month"
  }

  return { startDate, endDate, label, card4Label, card5Label }
}

function getFilteredExpenses() {
  // Legacy support or usage by other functions
  // We can just use the new helper
  const { startDate, endDate } = getDateRangeConstraints()
  return expensesList.filter(expense => {
    const d = new Date(expense.date)
    return d >= startDate && d <= endDate
  })
}

function renderExpensesList(expenses) {
  if (expenses.length === 0) {
    return '<div class="no-data">No expenses found for the selected period.</div>'
  }

  return expenses.map(expense => `
    <div class="expense-item">
      <div class="expense-info">
        <h4>${escapeHtml(expense.name)}</h4>
        <p>${escapeHtml(expense.description || 'No description')}</p>
        <span class="expense-date">${new Date(expense.date).toLocaleDateString()}</span>
        ${expense.category ? `<span style="background:#e3f0fb; color:#0d47a1; padding:2px 10px; border-radius:999px; font-size:0.75rem; font-weight:600; margin-left:8px;">${escapeHtml(expense.category)}</span>` : ''}
      </div>
      <div class="expense-amount">
        <span class="amount">₹${(Number(expense.amount) || 0).toFixed(2)}</span>
        <div class="expense-actions">
          <button class="btn btn-sm btn-secondary" onclick="editExpense('${expense.id}')">
                                        <i class="fas fa-edit"></i>
                                    </button>
                                    <button class="btn btn-sm btn-danger" onclick="deleteExpense('${expense.id}')">
                                        <i class="fas fa-trash"></i>
                                    </button>
        </div>
            </div>
        </div>
  `).join('')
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

  // Check which page we're on by looking at the page header
  const pageHeader = document.querySelector('.page-header h2')
  const isExpensesPage = pageHeader && pageHeader.textContent.includes('Expenses Management')
  const isReportsPage = pageHeader && pageHeader.textContent.includes('Reports & Analytics')

  // Refresh the appropriate page when date range changes
  if (isExpensesPage && typeof renderExpensesPage === 'function') {
    renderExpensesPage(document.getElementById("app"))
  } else if (isReportsPage && typeof renderReportsPage === 'function') {
    renderReportsPage(document.getElementById("app"))
  }
}

// Filter Expenses
function filterExpenses() {
  const fromDate = document.getElementById("fromDate").value
  const toDate = document.getElementById("toDate").value

  if (!fromDate || !toDate) {
    showToast("Please select date range", "error")
    return
  }

  // Set the date range to custom and trigger update
  document.getElementById("dateRange").value = "custom"
  updateDateRange()

  const filtered = getFilteredExpenses()
  showToast(`Found ${filtered.length} expenses in selected range`, "success")
}

// Download Expenses Report
async function downloadExpensesReport() {
  const filteredExpenses = getFilteredExpenses()

  if (filteredExpenses.length === 0) {
    showToast("No data available to download", "info")
    return
  }

  const data = filteredExpenses.map((expense) => ({
    Date: new Date(expense.date).toLocaleDateString(),
    Time: new Date(expense.date).toLocaleTimeString(),
    Name: expense.name,
    Amount: expense.amount,
    Category: expense.category || 'Uncategorized',
    Description: expense.description || 'N/A'
  }))

  // Try XLSX first (loaded on demand), fallback to CSV

  await window.loadXLSX()
  if (typeof XLSX !== 'undefined') {
    try {
      const ws = XLSX.utils.json_to_sheet(data)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, "Expenses")
      XLSX.writeFile(wb, `expenses-report-${new Date().toISOString().split('T')[0]}.xlsx`)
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
  link.setAttribute('download', `expenses-report-${new Date().toISOString().split('T')[0]}.csv`)
  link.style.visibility = 'hidden'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)

  showToast("CSV report downloaded successfully!", "success")
}

// Show Add Expense Form
function showAddExpenseForm() {
  const modal = document.createElement('div')
  modal.className = 'modal'
  modal.innerHTML = `
    <div class="modal-content">
      <div class="modal-header">
        <h2><i class="fas fa-plus"></i> Add New Expense</h2>
        <button class="modal-close" onclick="this.closest('.modal').remove()">×</button>
      </div>
      <div class="modal-body">
        <form id="addExpenseForm">
          <div class="form-group">
            <label for="expenseName">Expense Name *</label>
            <input type="text" id="expenseName" placeholder="Enter expense name" required>
          </div>${categoryField('expenseCategory', '')}
                        <div class="form-group">
            <label for="expenseAmount">Amount (₹) *</label>
            <input type="number" id="expenseAmount" placeholder="0.00" min="0" step="0.01" required>
                        </div>
                        <div class="form-group">
            <label for="expenseDate">Date *</label>
            <input type="date" id="expenseDate" required>
                        </div>
          <div class="form-group">
            <label for="expenseDescription">Description (Optional)</label>
            <textarea id="expenseDescription" placeholder="Enter expense description" rows="3"></textarea>
                    </div>
                </form>
            </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" onclick="this.closest('.modal').remove()">Cancel</button>
        <button class="btn btn-success" onclick="addExpense()">Add Expense</button>
            </div>
        </div>
    `
  document.body.appendChild(modal)

  // Set current date as default
  document.getElementById('expenseDate').value = toLocalDateInput(new Date().toISOString())
}

// Add Expense
async function addExpense() {
  const name = document.getElementById('expenseName').value.trim()
  const amount = parseFloat(document.getElementById('expenseAmount').value)
  const date = document.getElementById('expenseDate').value
  const description = document.getElementById('expenseDescription').value.trim()
  const category = readExpenseCategory('expenseCategory')

  if (!name || isNaN(amount) || amount <= 0 || !date) {
    showToast('Please fill all required fields with valid data', 'error')
    return
  }

  const expenseData = {
    name,
    amount,
    date: new Date(date + 'T12:00:00').toISOString(),
    description: description || '',
    category,
    userId: expensesCurrentUser.uid,
    createdAt: new Date().toISOString()
  }

  try {
    const db = window.db

    if (db) {
      const docRef = await db.collection('expenses').add(expenseData)
      expenseData.id = docRef.id
      expensesList.push(expenseData)
      console.log('✅ Expense saved to Supabase:', docRef.id)
    } else {
      // Fallback to local storage
      expenseData.id = 'exp_' + Date.now()
      expensesList.push(expenseData)
      console.log('✅ Expense saved locally:', expenseData.id)
    }

    showToast('Expense added successfully!', 'success')
    document.querySelector('.modal').remove()
    renderExpensesPage(document.getElementById('app'))
  } catch (error) {
    console.error('Error adding expense:', error)
    showToast('Error adding expense: ' + error.message, 'error')
  }
}

// Convert an ISO timestamp to the local YYYY-MM-DD value used by <input type="date">
function toLocalDateInput(iso) {
  const d = new Date(iso)
  if (isNaN(d)) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Edit Expense
function editExpense(expenseId) {
  const expense = expensesList.find(e => e.id === expenseId)
  if (!expense) return

  const modal = document.createElement('div')
  modal.className = 'modal'
  modal.innerHTML = `
    <div class="modal-content">
      <div class="modal-header">
        <h2><i class="fas fa-edit"></i> Edit Expense</h2>
        <button class="modal-close" onclick="this.closest('.modal').remove()">×</button>
      </div>
      <div class="modal-body">
        <form id="editExpenseForm">
          <div class="form-group">
            <label for="editExpenseName">Expense Name *</label>
            <input type="text" id="editExpenseName" value="${escapeHtml(expense.name)}" required>
          </div>${categoryField('editExpenseCategory', expense.category)}
          <div class="form-group">
            <label for="editExpenseAmount">Amount (₹) *</label>
            <input type="number" id="editExpenseAmount" value="${Number(expense.amount) || 0}" min="0" step="0.01" required>
          </div>
          <div class="form-group">
            <label for="editExpenseDate">Date *</label>
            <input type="date" id="editExpenseDate" value="${toLocalDateInput(expense.date)}" required>
          </div>
          <div class="form-group">
            <label for="editExpenseDescription">Description (Optional)</label>
            <textarea id="editExpenseDescription" rows="3">${escapeHtml(expense.description || '')}</textarea>
          </div>
        </form>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" onclick="this.closest('.modal').remove()">Cancel</button>
        <button class="btn btn-success" onclick="updateExpense('${expenseId}')">Update Expense</button>
      </div>
    </div>
  `
  document.body.appendChild(modal)
}

// Update Expense
async function updateExpense(expenseId) {
  const name = document.getElementById('editExpenseName').value.trim()
  const amount = parseFloat(document.getElementById('editExpenseAmount').value)
  const date = document.getElementById('editExpenseDate').value
  const description = document.getElementById('editExpenseDescription').value.trim()
  const category = readExpenseCategory('editExpenseCategory')

  if (!name || isNaN(amount) || amount <= 0 || !date) {
    showToast('Please fill all required fields with valid data', 'error')
    return
  }

  const updateData = {
    name,
    amount,
    date: new Date(date + 'T12:00:00').toISOString(),
    description: description || '',
    category,
    updatedAt: new Date().toISOString()
  }

  try {
    const db = window.db

    if (db) {
      await db.collection('expenses').doc(expenseId).update(updateData)
      console.log('✅ Expense updated in Supabase:', expenseId)
    }

    // Update local array
    const expenseIndex = expensesList.findIndex(e => e.id === expenseId)
    if (expenseIndex !== -1) {
      expensesList[expenseIndex] = { ...expensesList[expenseIndex], ...updateData }
    }

    showToast('Expense updated successfully!', 'success')
    document.querySelector('.modal').remove()
    renderExpensesPage(document.getElementById('app'))
  } catch (error) {
    console.error('Error updating expense:', error)
    showToast('Error updating expense: ' + error.message, 'error')
  }
}

// Delete Expense
async function deleteExpense(expenseId) {
  if (!confirm('Are you sure you want to delete this expense?')) return

  try {
    const db = window.db

    if (db) {
      await db.collection('expenses').doc(expenseId).delete()
      console.log('✅ Expense deleted from Supabase:', expenseId)
    }

    // Remove from local array
    expensesList = expensesList.filter(e => e.id !== expenseId)

    showToast('Expense deleted successfully!', 'success')
    renderExpensesPage(document.getElementById('app'))
  } catch (error) {
    console.error('Error deleting expense:', error)
    showToast('Error deleting expense: ' + error.message, 'error')
  }
}

// Show All Expenses
function showAllExpenses() {
  const modal = document.createElement('div')
  modal.className = 'modal'
  modal.innerHTML = `
    <div class="modal-content" style="max-width: 90%; width: 90%;">
      <div class="modal-header">
        <h2><i class="fas fa-list"></i> All Expenses</h2>
        <button class="modal-close" onclick="this.closest('.modal').remove()">×</button>
            </div>
      <div class="modal-body">
        <div class="expenses-list">
          ${renderExpensesList(getFilteredExpenses())}
        </div>
            </div>
        </div>
    `
  document.body.appendChild(modal)
}

// Chart Initialization Functions
function initializeExpensesVsEarningsChart() {
  const ctx = document.getElementById("expensesVsEarningsChart")
  if (!ctx) return

  const last7Days = getLast7Days()
  const expensesData = last7Days.map(date => {
    return expensesList.filter(expense => {
      const expenseDate = new Date(expense.date)
      return expenseDate.toDateString() === date.toDateString()
    }).reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0)
  })

  const earningsData = last7Days.map(date => {
    return expensesBillsList.filter(bill => {
      const billDate = new Date(bill.date)
      return billDate.toDateString() === date.toDateString()
    }).reduce((sum, bill) => sum + (Number(bill.total) || 0), 0)
  })

  if (expensesVsEarningsChartInstance) { try { expensesVsEarningsChartInstance.destroy() } catch (_) { } }
  expensesVsEarningsChartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: last7Days.map(d => d.toLocaleDateString("en-US", { weekday: "short", day: "numeric" })),
      datasets: [
        {
          label: "Expenses (₹)",
          data: expensesData,
          borderColor: "#f5576c",
          backgroundColor: "rgba(245, 87, 108, 0.1)",
          tension: 0.4,
          fill: true
        },
        {
          label: "Earnings (₹)",
          data: earningsData,
          borderColor: "#43e97b",
          backgroundColor: "rgba(67, 233, 123, 0.1)",
          tension: 0.4,
          fill: true
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top' }
      },
      scales: {
        y: { beginAtZero: true }
      }
    }
  })
}

function initializeDailyExpensesChart() {
  const ctx = document.getElementById("dailyExpensesChart")
  if (!ctx) return

  const last7Days = getLast7Days()
  const expensesData = last7Days.map(date => {
    return expensesList.filter(expense => {
      const expenseDate = new Date(expense.date)
      return expenseDate.toDateString() === date.toDateString()
    }).reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0)
  })

  if (dailyExpensesChartInstance) { try { dailyExpensesChartInstance.destroy() } catch (_) { } }
  dailyExpensesChartInstance = new Chart(ctx, {
    type: "bar",
    data: {
      labels: last7Days.map(d => d.toLocaleDateString("en-US", { weekday: "short", day: "numeric" })),
      datasets: [{
        label: "Daily Expenses (₹)",
        data: expensesData,
        backgroundColor: "rgba(30, 136, 229, 0.8)",
        borderColor: "#1e88e5",
        borderWidth: 2,
        borderRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }
      },
      scales: {
        y: { beginAtZero: true }
      }
    }
  })
}

function initializeMonthlyComparisonChart() {
  const ctx = document.getElementById("monthlyComparisonChart")
  if (!ctx) return

  const last12Months = getLast12Months()
  const expensesData = last12Months.map(month => {
    return expensesList.filter(expense => {
      const expenseDate = new Date(expense.date)
      return expenseDate.getMonth() === month.getMonth() && expenseDate.getFullYear() === month.getFullYear()
    }).reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0)
  })

  const earningsData = last12Months.map(month => {
    return expensesBillsList.filter(bill => {
      const billDate = new Date(bill.date)
      return billDate.getMonth() === month.getMonth() && billDate.getFullYear() === month.getFullYear()
    }).reduce((sum, bill) => sum + (Number(bill.total) || 0), 0)
  })

  if (monthlyComparisonChartInstance) { try { monthlyComparisonChartInstance.destroy() } catch (_) { } }
  monthlyComparisonChartInstance = new Chart(ctx, {
    type: "bar",
    data: {
      labels: last12Months.map(d => d.toLocaleDateString("en-US", { month: "short" })),
      datasets: [
        {
          label: "Expenses (₹)",
          data: expensesData,
          backgroundColor: "rgba(245, 87, 108, 0.8)"
        },
        {
          label: "Earnings (₹)",
          data: earningsData,
          backgroundColor: "rgba(67, 233, 123, 0.8)"
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top' }
      },
      scales: {
        y: { beginAtZero: true }
      }
    }
  })
}

// Spending per category for the selected period (blank category = "Uncategorized")
function initializeCategoryChart(periodExpenses) {
  const canvas = document.getElementById('categoryChart')
  const empty = document.getElementById('categoryEmpty')
  const legend = document.getElementById('categoryLegend')
  if (!canvas) return

  const byCat = new Map()
  periodExpenses.forEach(e => {
    const cat = e.category || 'Uncategorized'
    byCat.set(cat, (byCat.get(cat) || 0) + (Number(e.amount) || 0))
  })
  // A category literally named "Others" is kept out of the ranking and joins the catch-all "Others" slice
  const othersOwn = byCat.get('Others') || 0
  byCat.delete('Others')
  const sorted = [...byCat.entries()].sort((a, b) => b[1] - a[1])
  if (sorted.length === 0 && othersOwn === 0) {
    canvas.style.display = 'none'; empty.style.display = 'block'; legend.innerHTML = ''
    return
  }
  canvas.style.display = 'block'; empty.style.display = 'none'

  const colors = ['#1e88e5', '#6ec0f7', '#38bdf8', '#34d399', '#fbbf24', '#f472b6', '#818cf8', '#fb923c', '#94a3b8']
  const shown = sorted.slice(0, 8)
  // Everything beyond the top 8, plus any category named "Others", forms a single "Others" slice
  const rest = sorted.slice(8).reduce((t, x) => t + x[1], 0) + othersOwn
  if (rest > 0) shown.push(['Others', rest])
  const total = shown.reduce((t, x) => t + x[1], 0)
  const money = (n) => '₹' + Math.round(n).toLocaleString('en-IN')

  if (categoryChartInstance) { try { categoryChartInstance.destroy() } catch (_) { } }
  categoryChartInstance = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: shown.map(x => x[0]),
      datasets: [{ data: shown.map(x => x[1]), backgroundColor: colors.slice(0, shown.length), borderColor: '#fff', borderWidth: 3 }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (c) => `${c.label}: ${money(c.parsed)}` } }
      }
    },
    plugins: [{
      id: 'categoryCenter',
      afterDraw(chart) {
        const { ctx, chartArea } = chart
        const x = (chartArea.left + chartArea.right) / 2
        const y = (chartArea.top + chartArea.bottom) / 2
        ctx.save()
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
        ctx.fillStyle = '#0f2238'; ctx.font = '700 20px Inter, sans-serif'
        ctx.fillText(money(total), x, y - 8)
        ctx.fillStyle = '#94a3b8'; ctx.font = '12px Inter, sans-serif'
        ctx.fillText('Total spent', x, y + 12)
        ctx.restore()
      }
    }]
  })
  legend.innerHTML = shown.map((x, i) => `
    <div style="display:flex; align-items:center; gap:8px; font-size:0.85rem; margin:4px 0;">
      <span style="width:10px; height:10px; border-radius:50%; background:${colors[i]}; flex-shrink:0;"></span>
      <span style="flex:1;">${escapeHtml(x[0])}</span>
      <span style="color:#64748b;">${money(x[1])}</span>
      <strong style="width:42px; text-align:right;">${Math.round((x[1] / total) * 100)}%</strong>
    </div>`).join('')
}

function initializeProfitLossChart() {
  const ctx = document.getElementById("profitLossChart")
  if (!ctx) return

  const last12Months = getLast12Months()
  const profitLossData = last12Months.map(month => {
    const monthlyExpenses = expensesList.filter(expense => {
      const expenseDate = new Date(expense.date)
      return expenseDate.getMonth() === month.getMonth() && expenseDate.getFullYear() === month.getFullYear()
    }).reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0)

    const monthlyEarnings = expensesBillsList.filter(bill => {
      const billDate = new Date(bill.date)
      return billDate.getMonth() === month.getMonth() && billDate.getFullYear() === month.getFullYear()
    }).reduce((sum, bill) => sum + (Number(bill.total) || 0), 0)

    return monthlyEarnings - monthlyExpenses
  })

  if (profitLossChartInstance) { try { profitLossChartInstance.destroy() } catch (_) { } }
  profitLossChartInstance = new Chart(ctx, {
    type: "bar",
    data: {
      labels: last12Months.map(d => d.toLocaleDateString("en-US", { month: "short" })),
      datasets: [{
        label: "Profit/Loss (₹)",
        data: profitLossData,
        backgroundColor: profitLossData.map(value => value >= 0 ? "rgba(67, 233, 123, 0.8)" : "rgba(245, 87, 108, 0.8)"),
        borderColor: profitLossData.map(value => value >= 0 ? "#43e97b" : "#f5576c"),
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }
      },
      scales: {
        y: {
          beginAtZero: true,
          grid: {
            color: function (context) {
              return context.tick.value === 0 ? '#000' : 'rgba(0,0,0,0.1)'
            }
          }
        }
      }
    }
  })
}

// Helper Functions
function getLast7Days() {
  const days = []
  for (let i = 6; i >= 0; i--) {
    const date = new Date()
    date.setDate(date.getDate() - i)
    days.push(date)
  }
  return days
}

function getLast12Months() {
  const months = []
  for (let i = 11; i >= 0; i--) {
    const date = new Date()
    date.setMonth(date.getMonth() - i)
    months.push(date)
  }
  return months
}

// Make functions globally accessible
window.onExpenseCategoryChange = onExpenseCategoryChange
window.renderExpensesPage = renderExpensesPage
window.showAddExpenseForm = showAddExpenseForm
window.editExpense = editExpense
window.updateExpense = updateExpense
window.deleteExpense = deleteExpense
window.showAllExpenses = showAllExpenses
window.initializeExpenses = initializeExpenses
window.loadExpensesData = loadExpensesData
window.loadBillsData = loadBillsData
window.updateDateRange = updateDateRange
window.filterExpenses = filterExpenses
window.downloadExpensesReport = downloadExpensesReport