      // Global State
      let currentUser = { uid: 'salon-user', email: 'salon@local.com' }
      let staffList = []
      let clientList = []
      let billsList = []
      let servicesList = []
      let productsList = []
      let rolesList = []
      let currentEditingBillId = null // Track which bill is being edited
      let isSavingBill = false // Prevent double-submit creating duplicate bills

      // Escape user-entered text before putting it into innerHTML / print windows
      function escapeHtml(value) {
        return String(value == null ? '' : value)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;')
      }

      // Safe number (older bills may be missing fields)
      function num(value) {
        const n = Number(value)
        return isFinite(n) ? n : 0
      }

      // Single source of truth for discount maths: never negative, never more than the subtotal
      function computeDiscount(subtotal, discountType, discountValue) {
        let discount = 0
        if (discountType === 'percentage') {
          discount = (subtotal * Math.min(Math.max(discountValue, 0), 100)) / 100
        } else if (discountType === 'amount') {
          discount = Math.max(discountValue, 0)
        }
        return Math.min(discount, subtotal)
      }

      // Data access and auth come from auth.js (Supabase)
let db = salonDb

      // Initialize App
      document.addEventListener("DOMContentLoaded", () => {
        console.log('🎯 Billing page loaded, initializing...')
        // Wait for a verified Supabase Auth session before reading Supabase
        salonAuth.guard().then(loadBillingData)
      })

      // Load Billing Data
      async function loadBillingData() {
        let firebaseFailed = false
        try {
          if (db) {
            console.log("🔥 Loading data from Supabase...")

            // Only what the form needs, all requested at the same time (each request is a slow round trip).
            // Bills and clients are large and only needed for history / lookups, so they load afterwards.
            const [staffSnap, serviceSnap, productSnap, roleSnap] = await Promise.all([
              db.collection("staff").get(),
              db.collection("services").get(),
              db.collection("products").get(),
              db.collection("roles").get()
            ])
            const toList = (snap) => snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
            staffList = toList(staffSnap)
            servicesList = toList(serviceSnap)
            productsList = toList(productSnap)
            rolesList = toList(roleSnap)
          }        } catch (error) {
          console.log("⚠️ Supabase error, using default data:", error.message)
          firebaseFailed = true
        }

        // Demo data is only used when Supabase is unavailable. Otherwise an empty database
        // would silently fill the form with fake staff/services that do not exist in Supabase.
        const useDemoData = !db || firebaseFailed
        if (useDemoData && staffList.length === 0) {
          staffList = [
            { id: 'staff1', name: 'John Doe', phone: '123-456-7890', role: 'Stylist', code: '001', email: 'john@salon.com' },
            { id: 'staff2', name: 'Jane Smith', phone: '123-456-7891', role: 'Manager', code: '002', email: 'jane@salon.com' },
            { id: 'staff3', name: 'Mike Johnson', phone: '123-456-7892', role: 'Assistant', code: '003', email: 'mike@salon.com' }
          ]
        }

        if (useDemoData && clientList.length === 0) {
          clientList = [
            { id: 'client1', name: 'Alice Johnson', mobile: '987-654-3210', email: 'alice@email.com' },
            { id: 'client2', name: 'Bob Wilson', mobile: '987-654-3211', email: 'bob@email.com' }
          ]
        }

        if (useDemoData && servicesList.length === 0) {
          servicesList = [
            { id: 'svc1', name: 'Haircut', price: 50.00, description: 'Basic haircut service' },
            { id: 'svc2', name: 'Styling', price: 100.00, description: 'Hair styling service' },
            { id: 'svc3', name: 'Hair Color', price: 150.00, description: 'Hair coloring service' },
            { id: 'svc4', name: 'Facial', price: 200.00, description: 'Facial treatment' },
            { id: 'svc5', name: 'Manicure', price: 80.00, description: 'Nail care service' }
          ]
        }

        if (useDemoData && rolesList.length === 0) {
          rolesList = [
            { id: 'role1', name: 'Stylist', description: 'Hair styling specialist' },
            { id: 'role2', name: 'Manager', description: 'Salon manager' },
            { id: 'role3', name: 'Receptionist', description: 'Front desk staff' },
            { id: 'role4', name: 'Assistant', description: 'Salon assistant' }
          ]
        }

        console.log("✅ Data loaded successfully:", {
          staff: staffList.length,
          clients: clientList.length,
          services: servicesList.length,
          bills: billsList.length
        })

        renderBillingPage()
        loadBillsAndClientsInBackground()
      }

      // Bills + clients load after the form is on screen
      async function loadBillsAndClientsInBackground() {
        if (!db) return
        try {
          const [clientSnap, billSnap] = await Promise.all([
            db.collection("clients").where("userId", "==", currentUser.uid).get(),
            db.collection("bills").get()
          ])
          clientList = clientSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
          billsList = billSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
          // New-customer id was picked before existing ids were known: pick again if the form is still untouched
          const mobileEl = document.getElementById('clientMobile')
          // Coming from Customer Management -> Bill button: prefill that customer
          const wanted = (new URLSearchParams(window.location.search).get('mobile') || '').replace(/\D/g, '').slice(-10)
          if (mobileEl && wanted && !currentEditingBillId) {
            mobileEl.value = wanted
            fetchClientDetails()
          } else if (mobileEl && !mobileEl.value && !currentEditingBillId) generateCustomerId()
        } catch (error) {
          console.error('Error loading bills/clients:', error)
        }
      }

      // Render Billing Page
      function renderBillingPage() {
        const content = document.getElementById("billingContent")
        if (!content) {
          console.error("❌ billingContent element not found!")
          return
        }

        content.innerHTML = `
          <div class="billing-container">
            <div class="billing-form">
              <div class="form-section">
                <h3><i class="fas fa-plus-circle"></i> Create New Bill</h3>
                <div class="form-row">
                  <div class="form-group">
                    <label>Mobile Number *</label>
                    <div style="position: relative;">
                      <input type="tel" id="clientMobile" placeholder="Enter 10-digit mobile number (e.g., 9876543210)" required oninput="fetchClientDetails()" onblur="setTimeout(hideClientSuggestions, 150)" autocomplete="off" inputmode="numeric" style="padding-right: 40px;" maxlength="10">
                      <div id="clientSuggest" style="display:none;position:absolute;left:0;right:0;top:100%;margin-top:4px;background:#fff;border:1px solid #d3e2f2;border-radius:12px;box-shadow:0 14px 34px rgba(30, 136, 229,.18);z-index:50;max-height:300px;overflow-y:auto;"></div>
                      <div id="clientSearchIndicator" style="position: absolute; right: 12px; top: 50%; transform: translateY(-50%); display: none;">
                        <i class="fas fa-spinner fa-spin" style="color: var(--primary);"></i>
                      </div>
                    </div>
                    <small style="color: var(--text-light); font-size: 0.8rem; margin-top: 0.25rem; display: block;">
                      <i class="fas fa-info-circle"></i> Enter existing client's mobile number to auto-fill details
                    </small>
                  </div>
                  <div class="form-group">
                    <label>Client Name *</label>
                    <input type="text" id="clientName" placeholder="Client name" required>
                  </div>
                </div>
                <div class="form-row">
                  <div class="form-group">
                    <label>Customer ID</label>
                    <input type="text" id="customerId" readonly>
                  </div>
                  <div class="form-group">
                    <label>Email (Optional)</label>
                    <input type="email" id="clientEmail" placeholder="client@email.com">
                  </div>
                </div>
                <div id="clientHistory" style="display: none;">
                  <p><i class="fas fa-history"></i> <strong>Previous Visits:</strong> <span id="visitCount">0</span> | <strong>Total Spent:</strong> ₹<span id="totalSpent">0</span></p>
                </div>
              </div>

              <div class="form-section">
                <h3><i class="fas fa-cut"></i> Services & Products</h3>
                <div class="services-section">
                  <div class="services-header">
                    <h4>Items</h4>
                    <div>
                      <button type="button" class="btn btn-secondary btn-sm" onclick="addServiceRow()">
                        <i class="fas fa-plus"></i> Add Service
                      </button>
                      <a href="services.html" class="btn btn-primary btn-sm" style="text-decoration:none;"><i class="fas fa-cut"></i> Manage Services</a> <a href="products.html" class="btn btn-primary btn-sm" style="text-decoration:none;"><i class="fas fa-box"></i> Manage Products</a>
                    </div>
                  </div>
                  <div id="servicesList"></div>
                </div>
              </div>

              <div class="form-section">
  <h3><i class="fas fa-gift"></i> Offers</h3>
  <div class="form-row">
    <div class="form-group">
      <label for="offerSelect">Available Offers</label>
      <select id="offerSelect">
        <option value="">-- Select Offer --</option>
      </select>
    </div>
    <div class="form-group" style="align-self: flex-end;">
      <button type="button" class="btn btn-secondary btn-sm" onclick="openCreateOfferModal()">
        <i class="fas fa-plus-circle"></i> Create Offer
      </button>
    </div>
  </div>
</div>

              <div class="form-section">
                <h3><i class="fas fa-percentage"></i> Discount & Payment</h3>
                <div class="form-row">
                  <div class="form-group">
                    <label>Discount Type</label>
                    <select id="discountType" onchange="calculateBillTotal()">
                      <option value="none">None</option>
                      <option value="percentage">Percentage (%)</option>
                      <option value="amount">Amount (₹)</option>
                    </select>
                  </div>
                  <div class="form-group">
                    <label>Discount Value</label>
                    <input type="number" id="discountValue" placeholder="0" min="0" step="0.01" onchange="calculateBillTotal()">
                  </div>
                </div>
                <div class="form-row">
                  <div class="form-group">
                    <label>Payment Method *</label>
                    <select id="paymentMethod" required>
                      <option value="Cash">Cash</option>
                      <option value="Card">Card</option>
                      <option value="UPI">UPI</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                    </select>
                  </div>
                  <div class="form-group">
                    <label>Payment Notes (Optional)</label>
                    <input type="text" id="paymentNotes" placeholder="Transaction ID, Reference, etc.">
                  </div>
                </div>
              </div>

              <div class="form-actions">
                <button type="button" class="btn btn-secondary" onclick="resetBillForm()">
                  <i class="fas fa-redo"></i> Reset
                </button>
                <button type="button" class="btn btn-primary" onclick="generateBill()">
                  <i class="fas fa-receipt"></i> Generate Bill
                </button>
              </div>
            </div>

            <div class="bill-preview">
              <div class="bill-card">
                <h3><i class="fas fa-calculator"></i> Bill Summary</h3>
                <div id="servicesSummary" style="margin-bottom: 1rem;">
                  <!-- Services will be populated here -->
                </div>
                <div class="bill-row">
                  <span>Subtotal:</span>
                  <span id="billSubtotal">₹0.00</span>
                </div>
                <div class="bill-row">
                  <span>Discount:</span>
                  <span id="billDiscount">₹0.00</span>
                </div>
                <div class="bill-total">
                  <span>Total:</span>
                  <span id="billTotal">₹0.00</span>
                </div>
              </div>
            </div>
          </div>
        `

        // Initialize form components
        renderServicesList()
        generateCustomerId()
        // Load offers and wire up offer selection handler
        loadOffers().then(() => {
          updateOfferDropdown()
        })
        const offerSelectEl = document.getElementById('offerSelect')
        if (offerSelectEl) {
          offerSelectEl.addEventListener('change', onOfferSelected)
        }
        
        console.log("✅ Billing page rendered successfully")
      }

      // Switch Billing Tab
      function switchBillingTab(tab, clickedElement = null) {
        const content = document.getElementById("billingContent")
        document.querySelectorAll(".tab-btn").forEach((btn) => btn.classList.remove("active"))
        
        if (clickedElement) {
          clickedElement.closest(".tab-btn")?.classList.add("active")
        } else {
          // Find the button that corresponds to the current tab
          const activeBtn = document.querySelector(`[onclick*="switchBillingTab('${tab}'"]`)
          if (activeBtn) {
            activeBtn.classList.add("active")
          }
        }

        if (tab === "create") {
          renderBillingPage()
          // Only clear editing state if switching away from history (not when editing)
          // Reset after form is rendered
          if (!currentEditingBillId) {
            setTimeout(() => {
              resetBillForm()
            }, 100)
          }
        } else {
          // Clear editing state when switching to history
          currentEditingBillId = null
          // Refresh bills data before rendering history to ensure we have latest updates
          refreshBillsData().then(() => {
            renderBillHistory()
          }).catch(() => {
            // If refresh fails, still render with current data
            renderBillHistory()
          })
        }
      }

      // Render Bill History
      function renderBillHistory() {
        const content = document.getElementById("billingContent")
        const sortedBills = [...billsList].sort((a, b) => new Date(b.date) - new Date(a.date))
        
        // Calculate summary statistics
        const totalBills = sortedBills.length
        const totalRevenue = sortedBills.reduce((sum, bill) => sum + num(bill.total), 0)
        const todayBills = sortedBills.filter(bill => {
          const billDate = new Date(bill.date)
          const today = new Date()
          return billDate.toDateString() === today.toDateString()
        }).length
        const todayRevenue = sortedBills.filter(bill => {
          const billDate = new Date(bill.date)
          const today = new Date()
          return billDate.toDateString() === today.toDateString()
        }).reduce((sum, bill) => sum + num(bill.total), 0)

        content.innerHTML = `
          <div style="margin-bottom: 2rem;">
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 1.5rem; margin-bottom: 2rem;" class="dashboard-cards">
              <div style="background: linear-gradient(135deg, #10325f 0%, #1e88e5 100%); color: white; padding: 1.5rem; border-radius: 12px; box-shadow: 0 4px 15px rgba(102, 126, 234, 0.3);" class="dashboard-card">
                <div style="display: flex; align-items: center; justify-content: space-between;">
                  <div>
                    <h3 style="margin: 0; font-size: 0.9rem; opacity: 0.9; font-weight: 500;">Total Bills</h3>
                    <p style="margin: 0.5rem 0 0 0; font-size: 2rem; font-weight: 700;">${totalBills}</p>
                  </div>
                  <i class="fas fa-receipt" style="font-size: 2rem; opacity: 0.7;"></i>
                </div>
              </div>
              
              <div style="background: linear-gradient(135deg, #43e97b 0%, #38f9d7 100%); color: white; padding: 1.5rem; border-radius: 12px; box-shadow: 0 4px 15px rgba(67, 233, 123, 0.3);" class="dashboard-card">
                <div style="display: flex; align-items: center; justify-content: space-between;">
                  <div>
                    <h3 style="margin: 0; font-size: 0.9rem; opacity: 0.9; font-weight: 500;">Total Revenue</h3>
                    <p style="margin: 0.5rem 0 0 0; font-size: 2rem; font-weight: 700;">₹${totalRevenue.toFixed(2)}</p>
                  </div>
                  <i class="fas fa-rupee-sign" style="font-size: 2rem; opacity: 0.7;"></i>
                </div>
              </div>
              
              <div style="background: linear-gradient(135deg, #ffa502 0%, #ff6b6b 100%); color: white; padding: 1.5rem; border-radius: 12px; box-shadow: 0 4px 15px rgba(255, 165, 2, 0.3);" class="dashboard-card">
                <div style="display: flex; align-items: center; justify-content: space-between;">
                  <div>
                    <h3 style="margin: 0; font-size: 0.9rem; opacity: 0.9; font-weight: 500;">Today's Bills</h3>
                    <p style="margin: 0.5rem 0 0 0; font-size: 2rem; font-weight: 700;">${todayBills}</p>
                  </div>
                  <i class="fas fa-calendar-day" style="font-size: 2rem; opacity: 0.7;"></i>
                </div>
              </div>
              
              <div style="background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%); color: white; padding: 1.5rem; border-radius: 12px; box-shadow: 0 4px 15px rgba(79, 172, 254, 0.3);" class="dashboard-card">
                <div style="display: flex; align-items: center; justify-content: space-between;">
                  <div>
                    <h3 style="margin: 0; font-size: 0.9rem; opacity: 0.9; font-weight: 500;">Today's Revenue</h3>
                    <p style="margin: 0.5rem 0 0 0; font-size: 2rem; font-weight: 700;">₹${todayRevenue.toFixed(2)}</p>
                  </div>
                  <i class="fas fa-chart-line" style="font-size: 2rem; opacity: 0.7;"></i>
                </div>
              </div>
            </div>
          </div>

          <div style="background: white; border-radius: 16px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.1); border: 1px solid #e2e8f0; overflow: hidden;">
            <div style="padding: 1.5rem; border-bottom: 1px solid #e2e8f0; background: linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%);">
              <div style="display: flex; justify-content: space-between; align-items: center;" class="table-header">
                <h3 style="margin: 0; font-size: 1.5rem; font-weight: 700; color: #1e293b;">Bill History</h3>
                <div style="display: flex; gap: 1rem; align-items: center;" class="table-actions">
                  <div style="display: flex; align-items: center; gap: 0.5rem; color: #64748b; font-size: 0.9rem;">
                    <i class="fas fa-info-circle"></i>
                    <span>${totalBills} bills found</span>
                  </div>
                  <button class="btn btn-secondary btn-sm" onclick="refreshBillHistory()" style="display: flex; align-items: center; gap: 0.5rem;">
                    <i class="fas fa-sync"></i> Refresh
                  </button>
                </div>
              </div>
            </div>
            
            <div style="overflow-x: auto; -webkit-overflow-scrolling: touch;" class="table-container">
              <table style="width: 100%; border-collapse: collapse; min-width: 800px;" class="data-table">
                <thead>
                  <tr style="background: linear-gradient(135deg, #10325f 0%, #1e88e5 100%); color: white;">
                    <th style="padding: 1rem; text-align: left; font-weight: 600; font-size: 0.9rem; text-transform: uppercase; letter-spacing: 0.5px;">Date & Time</th>
                    <th style="padding: 1rem; text-align: left; font-weight: 600; font-size: 0.9rem; text-transform: uppercase; letter-spacing: 0.5px;">Bill ID</th>
                    <th style="padding: 1rem; text-align: left; font-weight: 600; font-size: 0.9rem; text-transform: uppercase; letter-spacing: 0.5px;">Client</th>
                    <th style="padding: 1rem; text-align: left; font-weight: 600; font-size: 0.9rem; text-transform: uppercase; letter-spacing: 0.5px;">Staff</th>
                    <th style="padding: 1rem; text-align: right; font-weight: 600; font-size: 0.9rem; text-transform: uppercase; letter-spacing: 0.5px;">Amount</th>
                    <th style="padding: 1rem; text-align: center; font-weight: 600; font-size: 0.9rem; text-transform: uppercase; letter-spacing: 0.5px;">Payment</th>
                    <th style="padding: 1rem; text-align: center; font-weight: 600; font-size: 0.9rem; text-transform: uppercase; letter-spacing: 0.5px;">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${sortedBills.length === 0 ? `
                    <tr>
                      <td colspan="7" style="padding: 3rem; text-align: center; color: #64748b; font-size: 1.1rem;">
                        <i class="fas fa-receipt" style="font-size: 3rem; margin-bottom: 1rem; opacity: 0.3; display: block;"></i>
                        <p style="margin: 0;">No bills found. Create your first bill to get started!</p>
                      </td>
                    </tr>
                  ` : sortedBills
                    .map(
                      (bill, index) => `
                      <tr style="border-bottom: 1px solid #e2e8f0; transition: all 0.2s ease; background: ${index % 2 === 0 ? '#f8fafc' : 'white'};" onmouseover="this.style.background='#f1f5f9'; this.style.transform='translateY(-1px)'; this.style.boxShadow='0 4px 12px rgba(0,0,0,0.1)'" onmouseout="this.style.background='${index % 2 === 0 ? '#f8fafc' : 'white'}'; this.style.transform='translateY(0)'; this.style.boxShadow='none'">
                          <td style="padding: 1rem; color: #1e293b;">
                            <div style="display: flex; flex-direction: column; gap: 0.25rem;">
                              <span style="font-weight: 600; font-size: 0.9rem;">${new Date(bill.date).toLocaleDateString()}</span>
                              <span style="font-size: 0.8rem; color: #64748b;">${new Date(bill.date).toLocaleTimeString()}</span>
                            </div>
                          </td>
                          <td style="padding: 1rem;">
                            <span style="background: linear-gradient(135deg, #10325f 0%, #1e88e5 100%); color: white; padding: 0.5rem 1rem; border-radius: 20px; font-weight: 600; font-size: 0.8rem; white-space: nowrap; display: inline-block;">${escapeHtml(billLabel(bill))}</span>
                          </td>
                          <td style="padding: 1rem; color: #1e293b; font-weight: 500;">${escapeHtml(bill.clientName)}</td>
                          <td style="padding: 1rem; color: #64748b;">${escapeHtml(bill.staffName)}</td>
                          <td style="padding: 1rem; text-align: right; font-weight: 700; color: #1e293b; font-size: 1.1rem;">₹${num(bill.total).toFixed(2)}</td>
                          <td style="padding: 1rem; text-align: center;">
                            <span style="background: ${getPaymentMethodColor(bill.paymentMethod)}; color: white; padding: 0.5rem 1rem; border-radius: 20px; font-weight: 600; font-size: 0.8rem; text-transform: uppercase;">${escapeHtml(bill.paymentMethod)}</span>
                          </td>
                          <td style="padding: 1rem; text-align: center;">
                            <div style="display: flex; gap: 0.5rem; justify-content: center;" class="bill-actions">
                              <button class="btn btn-sm" onclick="viewBillDetails('${bill.id}')" style="background: #4facfe; color: white; border: none; padding: 0.5rem 1rem; border-radius: 6px; font-size: 0.8rem; font-weight: 600; cursor: pointer; transition: all 0.2s ease; display: flex; align-items: center; gap: 0.25rem;" onmouseover="this.style.background='#3b82f6'; this.style.transform='translateY(-1px)'; this.style.boxShadow='0 4px 12px rgba(79, 172, 254, 0.4)'" onmouseout="this.style.background='#4facfe'; this.style.transform='translateY(0)'; this.style.boxShadow='none'">
                                <i class="fas fa-eye"></i> View
                              </button>
                              <button class="btn btn-sm" onclick="editBill('${bill.id}')" style="background: #ffa502; color: white; border: none; padding: 0.5rem 1rem; border-radius: 6px; font-size: 0.8rem; font-weight: 600; cursor: pointer; transition: all 0.2s ease; display: flex; align-items: center; gap: 0.25rem;" onmouseover="this.style.background='#ff8c00'; this.style.transform='translateY(-1px)'; this.style.boxShadow='0 4px 12px rgba(255, 165, 2, 0.4)'" onmouseout="this.style.background='#ffa502'; this.style.transform='translateY(0)'; this.style.boxShadow='none'">
                                <i class="fas fa-edit"></i> Edit
                              </button>
                              <button class="btn btn-sm" onclick="printBill('${bill.id}')" style="background: #10325f; color: white; border: none; padding: 0.5rem 1rem; border-radius: 6px; font-size: 0.8rem; font-weight: 600; cursor: pointer; transition: all 0.2s ease; display: flex; align-items: center; gap: 0.25rem;" onmouseover="this.style.background='#5a67d8'; this.style.transform='translateY(-1px)'; this.style.boxShadow='0 4px 12px rgba(102, 126, 234, 0.4)'" onmouseout="this.style.background='#10325f'; this.style.transform='translateY(0)'; this.style.boxShadow='none'">
                                <i class="fas fa-print"></i> Print
                              </button>
                            </div>
                          </td>
                      </tr>
                  `,
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
          </div>
        `
      }

      // Refresh Bills Data from Supabase
      async function refreshBillsData() {
        try {
          if (db) {
            const billSnapshot = await db.collection("bills").get()
            billsList = billSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
            console.log('✅ Bills data refreshed from Supabase:', billsList.length, 'bills')
            return true
          }
          return false
        } catch (error) {
          console.error('❌ Error refreshing bills data:', error)
          return false
        }
      }

      // Refresh Bill History
      async function refreshBillHistory() {
        showToast('Refreshing bill history...', 'info')
        try {
          await refreshBillsData()
          renderBillHistory()
          showToast('Bill history refreshed successfully!', 'success')
        } catch (error) {
          console.error('Error refreshing bill history:', error)
          showToast('Error refreshing bill history', 'error')
        }
      }

      // Update Staff Dropdown

      // Update Staff Name

      // Refresh Staff Data
      async function refreshStaffData() {
        console.log('🔄 Refreshing staff data...')
        try {
          // Reload only the staff list. Re-running loadBillingData() would re-render the whole
          // page (wiping the bill being typed and forcing the "create" tab).
          if (db) {
            const staffSnapshot = await db.collection("staff").get()
            staffList = staffSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }))
          }
          updateStaffDropdown()
          showToast('Staff data refreshed successfully!', 'success')
        } catch (error) {
          console.error('Error refreshing staff data:', error)
          showToast('Error refreshing staff data: ' + error.message, 'error')
        }
      }

      // Safely update all staff dropdowns in the UI
      function updateStaffDropdown() {
        try {
          // Update per-service staff selects
          const staffSelects = document.querySelectorAll('.service-staff')
          staffSelects.forEach(select => {
            const previous = select.value
            // clear existing options
            while (select.firstChild) select.removeChild(select.firstChild)
            const placeholder = document.createElement('option')
            placeholder.value = ''
            placeholder.textContent = 'Choose staff...'
            select.appendChild(placeholder)
            // add staff
            staffList.forEach(staff => {
              const opt = document.createElement('option')
              opt.value = staff.id
              opt.textContent = `${staff.name} (${staff.role})`
              select.appendChild(opt)
            })
            if (previous && staffList.find(s => s.id === previous)) {
              select.value = previous
            }
          })

          // Optional single-staff selector if present
          const primaryStaff = document.getElementById('staffSelect')
          if (primaryStaff) {
            const prev = primaryStaff.value
            while (primaryStaff.firstChild) primaryStaff.removeChild(primaryStaff.firstChild)
            const ph = document.createElement('option')
            ph.value = ''
            ph.textContent = 'Choose staff...'
            primaryStaff.appendChild(ph)
            staffList.forEach(staff => {
              const opt = document.createElement('option')
              opt.value = staff.id
              opt.textContent = `${staff.name} (${staff.role})`
              primaryStaff.appendChild(opt)
            })
            if (prev && staffList.find(s => s.id === prev)) primaryStaff.value = prev
          }

          // Optional multi-select additional staff
          const additional = document.getElementById('additionalStaff')
          if (additional) {
            while (additional.firstChild) additional.removeChild(additional.firstChild)
            staffList.forEach(staff => {
              const opt = document.createElement('option')
              opt.value = staff.id
              opt.textContent = staff.name
              additional.appendChild(opt)
            })
          }
        } catch (e) {
          console.error('updateStaffDropdown error:', e)
        }
      }

      // Dropdown options for the "item" select: services first, then products
      function itemOptionsHtml() {
        const opt = (i) => `<option value="${i.id}" data-price="${i.price}">${escapeHtml(i.name)} - ₹${i.price}</option>`
        let html = ''
        if (servicesList.length) html += `<optgroup label="Services">${servicesList.map(opt).join('')}</optgroup>`
        // Products show their stock; a sold-out product cannot be picked
        const productOpt = (i) => {
          const tracked = i.stock !== undefined && i.stock !== null
          const soldOut = tracked && Number(i.stock) <= 0
          const info = tracked ? ` (${soldOut ? 'out of stock' : Number(i.stock) + ' in stock'})` : ''
          return `<option value="${i.id}" data-price="${i.price}"${soldOut ? ' disabled' : ''}>${escapeHtml(i.name)} - ₹${i.price}${info}</option>`
        }
        if (productsList.length) html += `<optgroup label="Products">${productsList.map(productOpt).join('')}</optgroup>`
        return html
      }

      // ---- Product stock ----
      // Quantity per product id on a bill's lines (only lines of type "product")
      function productQtyMap(lines) {
        const map = {}
        ;(lines || []).forEach(l => {
          if (l.type === 'product' && l.id) map[l.id] = (map[l.id] || 0) + (Number(l.qty) || 0)
        })
        return map
      }

      // Returns an error message if the change would take a tracked product below zero, otherwise null.
      // oldMap = quantities already taken by the bill being edited (they are given back first).
      function stockProblem(newMap, oldMap) {
        for (const id of Object.keys(newMap)) {
          const p = productsList.find(x => x.id === id)
          if (!p || p.stock === undefined || p.stock === null) continue
          const available = Number(p.stock) + (oldMap[id] || 0)
          if (newMap[id] > available) return `Only ${available} of "${p.name}" in stock`
        }
        return null
      }

      // Apply the stock change: stock = stock + old quantity - new quantity
      async function applyStockChanges(newMap, oldMap) {
        const ids = new Set([...Object.keys(newMap), ...Object.keys(oldMap)])
        for (const id of ids) {
          const p = productsList.find(x => x.id === id)
          if (!p || p.stock === undefined || p.stock === null) continue
          const delta = (oldMap[id] || 0) - (newMap[id] || 0)
          if (delta === 0) continue
          const newStock = Math.max(0, Number(p.stock) + delta)
          try {
            await db.collection('products').doc(id).update({ stock: newStock })
            p.stock = newStock
          } catch (e) {
            console.error('Could not update stock for', p.name, e)
            showToast(`Bill saved, but stock for "${p.name}" could not be updated`, 'error')
          }
        }
        // refresh the dropdowns so they show the new stock
        document.querySelectorAll('.service-select').forEach(sel => {
          const v = sel.value
          sel.innerHTML = '<option value="">Choose service...</option>' + itemOptionsHtml()
          sel.value = v
        })
      }

      // Find a service or product by id
      function findItemById(id) {
        return servicesList.find(s => s.id === id) || productsList.find(p => p.id === id)
      }

      // Render Services List
      function renderServicesList() {
        const servicesContainer = document.getElementById("servicesList")
        if (!servicesContainer) return
        
        servicesContainer.innerHTML = `
          <div class="service-row" id="serviceRow0">
            <div class="form-group">
              <label>Service</label>
              <select class="service-select" onchange="updateServicePrice(this)">
                <option value="">Choose service...</option>
                ${itemOptionsHtml()}
              </select>
            </div>
            <div class="form-group">
              <label>Staff</label>
              <select class="service-staff" required>
                <option value="">Choose staff...</option>
                ${staffList.map((staff) => `<option value="${staff.id}">${escapeHtml(staff.name)} (${escapeHtml(staff.role)})</option>`).join("")}
              </select>
            </div>
            <div class="form-group">
              <label>Quantity</label>
              <input type="number" class="service-qty" placeholder="1" min="1" value="1" onchange="calculateServiceTotal(this)">
            </div>
            <div class="form-group">
              <label>Price</label>
              <input type="number" class="service-price" placeholder="0" min="0" step="0.01" onchange="calculateServiceTotal(this)">
            </div>
            <div class="form-group">
              <label>Total</label>
              <input type="number" class="service-total" placeholder="0" readonly style="background: #f8f9fa;">
            </div>
            <div class="form-group">
              <label>Action</label>
              <button type="button" class="btn btn-danger btn-sm" onclick="removeServiceRow(this)">
                <i class="fas fa-trash"></i>
              </button>
            </div>
          </div>
        `
        
        // Initialize first service row
        calculateBillTotal()
      }

      // Generate Customer ID
      function generateCustomerId() {
        // Avoid colliding with IDs already used by existing clients or bills
        const used = new Set([
          ...clientList.map(c => String(c.customerId || '')),
          ...billsList.map(b => String(b.customerId || ''))
        ])
        let customerId = ''
        let attempts = 0
        do {
          customerId = Math.floor(1000 + Math.random() * 9000).toString()
          attempts++
        } while (used.has(customerId) && attempts < 50)
        const customerIdElement = document.getElementById("customerId")
        if (customerIdElement) {
          customerIdElement.value = customerId
        }
        return customerId
      }

      // Update Bill Preview
      function updateBillPreview(subtotal, discount, total) {
        const subtotalElement = document.getElementById("billSubtotal")
        const discountElement = document.getElementById("billDiscount")
        const totalElement = document.getElementById("billTotal")
        const servicesSummaryElement = document.getElementById("servicesSummary")
        
        if (subtotalElement) subtotalElement.textContent = `₹${subtotal.toFixed(2)}`
        if (discountElement) discountElement.textContent = `₹${discount.toFixed(2)}`
        if (totalElement) totalElement.textContent = `₹${total.toFixed(2)}`
        
        // Update services summary
        if (servicesSummaryElement) {
          updateServicesSummary()
        }
      }
      
      // Update Services Summary
      function updateServicesSummary() {
        const servicesSummaryElement = document.getElementById("servicesSummary")
        if (!servicesSummaryElement) return
        
        const serviceRows = document.querySelectorAll('.service-row')
        let servicesHtml = ''
        
        serviceRows.forEach((row, index) => {
          const serviceSelect = row.querySelector('.service-select')
          const servicePrice = row.querySelector('.service-price')
          const serviceQty = row.querySelector('.service-qty')
          const serviceTotal = row.querySelector('.service-total')
          
          if (serviceSelect && serviceSelect.value && servicePrice && servicePrice.value && serviceQty && serviceQty.value) {
            const serviceName = serviceSelect.options[serviceSelect.selectedIndex].text
            const price = parseFloat(servicePrice.value) || 0
            const qty = parseInt(serviceQty.value) || 0
            const total = parseFloat(serviceTotal.value) || 0
            
            servicesHtml += `
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid #e5e7eb; font-size: 0.9rem;">
                <div style="font-weight: 600; color: black;">${escapeHtml(serviceName)} = ₹${total.toFixed(2)}</div>
              </div>
            `
          }
        })
        
        if (servicesHtml) {
          servicesSummaryElement.innerHTML = `
            <div style="margin-bottom: 1rem;">
              <h4 style="color: black; font-size: 0.9rem; margin-bottom: 0.5rem; text-transform: uppercase; letter-spacing: 0.5px;">Services</h4>
              ${servicesHtml}
            </div>
          `
        } else {
          servicesSummaryElement.innerHTML = `
            <div style="text-align: center; color: rgba(255,255,255,0.7); font-style: italic; padding: 1rem 0;">
              No services added yet
            </div>
          `
        }
      }

      // Calculate Bill Total
      function calculateBillTotal() {
        const serviceRows = document.querySelectorAll('.service-row')
        let subtotal = 0
        
        serviceRows.forEach(row => {
          const totalInput = row.querySelector('.service-total')
          if (totalInput && totalInput.value) {
            subtotal += parseFloat(totalInput.value) || 0
          }
        })
        
        const discountType = document.getElementById('discountType')?.value || 'none'
        const discountValue = parseFloat(document.getElementById('discountValue')?.value) || 0
        const discount = computeDiscount(subtotal, discountType, discountValue)
        const total = subtotal - discount

        updateBillPreview(subtotal, discount, total)
      }

      // Add Service Row
      function addServiceRow() {
        const servicesContainer = document.getElementById('servicesList')
        if (!servicesContainer) return
        
        const serviceRowCount = servicesContainer.children.length
        const newRowId = `serviceRow${serviceRowCount}`
        
        const newRow = document.createElement('div')
        newRow.className = 'service-row'
        newRow.id = newRowId
        newRow.innerHTML = `
          <div class="form-group">
            <label>Service</label>
            <select class="service-select" onchange="updateServicePrice(this)">
              <option value="">Choose service...</option>
              ${itemOptionsHtml()}
            </select>
          </div>
          <div class="form-group">
            <label>Staff</label>
            <select class="service-staff" required>
              <option value="">Choose staff...</option>
              ${staffList.map((staff) => `<option value="${staff.id}">${escapeHtml(staff.name)} (${escapeHtml(staff.role)})</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label>Quantity</label>
            <input type="number" class="service-qty" placeholder="1" min="1" value="1" onchange="calculateServiceTotal(this)">
          </div>
          <div class="form-group">
            <label>Price</label>
            <input type="number" class="service-price" placeholder="0" min="0" step="0.01" onchange="calculateServiceTotal(this)">
          </div>
          <div class="form-group">
            <label>Total</label>
            <input type="number" class="service-total" placeholder="0" readonly style="background: #f8f9fa;">
          </div>
          <div class="form-group">
            <label>Action</label>
            <button type="button" class="btn btn-danger btn-sm" onclick="removeServiceRow(this)">
              <i class="fas fa-trash"></i>
            </button>
          </div>
        `
        
        servicesContainer.appendChild(newRow)
        
        // Update services summary
        updateServicesSummary()
      }

      // Update Service Price
      function updateServicePrice(selectElement) {
        const price = selectElement.selectedOptions[0]?.dataset.price || 0
        const priceInput = selectElement.closest('.service-row').querySelector('.service-price')
        if (priceInput) {
          priceInput.value = price
          calculateServiceTotal(priceInput)
        }
      }

      // Calculate Service Total
      function calculateServiceTotal(inputElement) {
        const row = inputElement.closest('.service-row')
        const qtyInput = row.querySelector('.service-qty')
        const priceInput = row.querySelector('.service-price')
        const totalInput = row.querySelector('.service-total')
        
        const qty = parseFloat(qtyInput.value) || 0
        const price = parseFloat(priceInput.value) || 0
        const total = qty * price
        
        if (totalInput) {
          totalInput.value = total.toFixed(2)
        }
        
        calculateBillTotal()
        updateServicesSummary()
      }

      // Remove Service Row
      function removeServiceRow(buttonElement) {
        const row = buttonElement.closest('.service-row')
        if (row) {
          row.remove()
          calculateBillTotal()
          updateServicesSummary()
        }
      }

      // ---- Customer suggestions while typing a partial mobile number ----
      function hideClientSuggestions() {
        const box = document.getElementById('clientSuggest')
        if (box) { box.style.display = 'none'; box.innerHTML = '' }
      }

      function showClientSuggestions(digits) {
        const box = document.getElementById('clientSuggest')
        if (!box) return
        if (!digits) { hideClientSuggestions(); return }
        const matches = clientList
          .filter((c) => String(c.mobile || '').replace(/\D/g, '').includes(digits))
          .sort((a, b) => {
            // numbers that START with what was typed come first
            const am = String(a.mobile || '').startsWith(digits) ? 0 : 1
            const bm = String(b.mobile || '').startsWith(digits) ? 0 : 1
            return am - bm || String(a.name || '').localeCompare(String(b.name || ''))
          })
          .slice(0, 8)
        if (!matches.length) {
          box.innerHTML = '<div style="padding:10px 14px;color:var(--text-light);font-size:.85rem;">No saved customer matches. Keep typing for a new customer.</div>'
          box.style.display = 'block'
          return
        }
        box.innerHTML = matches.map((c) =>
          '<div class="client-suggest-item" data-mobile="' + escapeHtml(String(c.mobile || '')) + '" ' +
          'style="padding:10px 14px;cursor:pointer;border-bottom:1px solid #f0ecfa;display:flex;justify-content:space-between;gap:12px;">' +
          '<span style="font-weight:600;color:var(--text,#0f2238);">' + escapeHtml(c.name || '') + '</span>' +
          '<span style="color:var(--text-light);">' + escapeHtml(String(c.mobile || '')) + '</span></div>'
        ).join('')
        box.style.display = 'block'
        box.querySelectorAll('.client-suggest-item').forEach((el) => {
          el.addEventListener('mousedown', (e) => {   // mousedown fires before the input loses focus
            e.preventDefault()
            pickClientByMobile(el.getAttribute('data-mobile'))
          })
          el.addEventListener('mouseenter', () => { el.style.background = '#eef6fd' })
          el.addEventListener('mouseleave', () => { el.style.background = '' })
        })
      }

      function pickClientByMobile(mobile) {
        const input = document.getElementById('clientMobile')
        if (input) input.value = String(mobile || '').replace(/\D/g, '').slice(-10)
        hideClientSuggestions()
        fetchClientDetails()
      }
      window.pickClientByMobile = pickClientByMobile

      // Debounce timer for client search
      let clientSearchTimeout = null

      // Fetch Client Details with debouncing
      async function fetchClientDetails() {
        const mobile = document.getElementById("clientMobile").value.trim()
        const clientHistoryDiv = document.getElementById("clientHistory")
        const searchIndicator = document.getElementById("clientSearchIndicator")
        
        // Clear previous timeout
        if (clientSearchTimeout) {
          clearTimeout(clientSearchTimeout)
        }
        
        // Keep digits only
        const digits = mobile.replace(/\D/g, '')
        if (digits !== mobile) { document.getElementById("clientMobile").value = digits }

        if (digits.length < 10) {
          // Partial number: offer matching customers to pick from (no need to type the full number)
          document.getElementById("clientName").value = ''
          document.getElementById("clientEmail").value = ''
          if (clientHistoryDiv) clientHistoryDiv.style.display = "none"
          if (searchIndicator) searchIndicator.style.display = "none"
          showClientSuggestions(digits)
          return
        }
        hideClientSuggestions()

        // Validate mobile number format (basic validation)
        const mobileRegex = /^[6-9]\d{9}$/
        if (!mobileRegex.test(mobile)) {
          showToast('⚠️ Please enter a valid 10-digit mobile number', 'error')
          return
        }

        // Show search indicator
        if (searchIndicator) searchIndicator.style.display = "block"

        // Debounce the search to avoid too many API calls
        clientSearchTimeout = setTimeout(async () => {
          try {
            let client = null
            
            // Search for existing client in Supabase first
            if (db) {
              console.log('🔍 Searching for client with mobile:', mobile)
              const clientSnapshot = await db.collection("clients").where("mobile", "==", mobile).get()
              if (!clientSnapshot.empty) {
                const clientDoc = clientSnapshot.docs[0]
                client = { id: clientDoc.id, ...clientDoc.data() }
                console.log('✅ Client found in Supabase:', client.name)
              }
            }
            
            // Fallback to local search if Supabase didn't find anything
            if (!client) {
              client = clientList.find(c => c.mobile === mobile)
              if (client) {
                console.log('✅ Client found in local list:', client.name)
              }
            }
            
            if (client) {
              // Auto-fill form fields
              document.getElementById("clientName").value = client.name || ''
              document.getElementById("clientEmail").value = client.email || ''
              document.getElementById("customerId").value = client.customerId || generateCustomerId()

              // Show client history
              const clientBills = billsList.filter((b) => b.clientMobile === mobile)
              const totalSpent = clientBills.reduce((sum, b) => sum + (b.total || 0), 0)

              if (document.getElementById("visitCount")) {
                document.getElementById("visitCount").textContent = clientBills.length
              }
              if (document.getElementById("totalSpent")) {
                document.getElementById("totalSpent").textContent = totalSpent.toFixed(2)
              }
              if (clientHistoryDiv) {
                clientHistoryDiv.style.display = "block"
              }
              
              showToast(`✅ Client found: ${client.name}`, 'success')
            } else {
              // New client - clear fields and show message
              document.getElementById("clientName").value = ''
              document.getElementById("clientEmail").value = ''
              document.getElementById("customerId").value = generateCustomerId()
              if (clientHistoryDiv) clientHistoryDiv.style.display = "none"
              
              showToast('ℹ️ New client - please enter details', 'info')
            }
          } catch (error) {
            console.error('❌ Error fetching client details:', error)
            showToast('❌ Error fetching client details: ' + error.message, 'error')
          } finally {
            // Hide search indicator
            if (searchIndicator) searchIndicator.style.display = "none"
          }
        }, 500) // 500ms debounce delay
      }

      // Generate Bill
      async function generateBill() {
        if (isSavingBill) return

        // Validate required fields
        const clientMobile = (document.getElementById('clientMobile')?.value || '').trim()
        const clientName = (document.getElementById('clientName')?.value || '').trim()
        const paymentMethod = document.getElementById('paymentMethod')?.value

        if (!clientMobile || !clientName || !paymentMethod) {
          showToast('Please fill all required fields', 'error')
          return
        }
        if (!/^[6-9]\d{9}$/.test(clientMobile)) {
          showToast('Please enter a valid 10-digit mobile number', 'error')
          return
        }
        
        // Collect service data
        const serviceRows = document.querySelectorAll('.service-row')
        const services = []
        
        serviceRows.forEach(row => {
          const serviceSelect = row.querySelector('.service-select')
          const staffSelect = row.querySelector('.service-staff')
          const qtyInput = row.querySelector('.service-qty')
          const priceInput = row.querySelector('.service-price')
          const totalInput = row.querySelector('.service-total')
          
          if (serviceSelect && serviceSelect.value && staffSelect && staffSelect.value && qtyInput && qtyInput.value && priceInput && priceInput.value) {
            const service = findItemById(serviceSelect.value)
            const staff = staffList.find(s => s.id === staffSelect.value)
            const rowPrice = Math.max(parseFloat(priceInput.value) || 0, 0)
            const rowQty = Math.max(parseInt(qtyInput.value) || 1, 1)
            const serviceData = {
              id: serviceSelect.value,
              type: productsList.some(p => p.id === serviceSelect.value) ? 'product' : 'service',
              name: service?.name || serviceSelect.options[serviceSelect.selectedIndex]?.text?.split(' - ')[0] || 'Custom Service',
              price: rowPrice,
              qty: rowQty,
              total: rowPrice * rowQty,
              staffId: staffSelect.value,
              staffName: staff?.name || 'Unknown Staff',
              staffRole: staff?.role || 'Staff'
            }
            services.push(serviceData)
            console.log('📦 Service collected:', serviceData)
          }
        })
        
        if (services.length === 0) {
          showToast('Please add at least one service with staff assigned', 'error')
          return
        }

        // Product stock: quantities this bill takes (minus what the bill being edited already took)
        const newQtyMap = productQtyMap(services)
        const editedBill = currentEditingBillId ? billsList.find(b => b.id === currentEditingBillId) : null
        const oldQtyMap = editedBill ? productQtyMap(editedBill.services) : {}
        const stockError = stockProblem(newQtyMap, oldQtyMap)
        if (stockError) {
          showToast(stockError, 'error')
          return
        }
        
        console.log('📋 Total services collected:', services.length, services)
        
        // Calculate totals
        const subtotal = services.reduce((sum, service) => sum + service.total, 0)
        const discountType = document.getElementById('discountType')?.value || 'none'
        const discountValue = parseFloat(document.getElementById('discountValue')?.value) || 0
        const discount = computeDiscount(subtotal, discountType, discountValue)
        const total = subtotal - discount

        // Get additional data
        const customerId = document.getElementById('customerId')?.value
        const clientEmail = document.getElementById('clientEmail')?.value
        // Use first service staff as primary staff for the bill
        const primaryStaffId = services[0]?.staffId || ''
        const staff = staffList.find(s => s.id === primaryStaffId)
        const additionalStaffIds = Array.from(document.getElementById('additionalStaff')?.selectedOptions || [])
          .map(option => option.value)
          .filter(id => id)
        
        const billData = {
          customerId,
          clientName,
          clientMobile,
          clientEmail: clientEmail || '',
          staffId: primaryStaffId,
          staffName: staff?.name || '',
          additionalStaffIds,
          services,
          subtotal,
          discount,
          discountType,
          discountValue,
          total,
          paymentMethod,
          paymentNotes: document.getElementById('paymentNotes')?.value || '',
          date: new Date().toISOString(),
          userId: currentUser.uid
        }
        
        isSavingBill = true
        let savedBill = null
        try {
          // Save client to Supabase if it's a new client
          if (db) {
            const existingClient = await db.collection("clients").where("mobile", "==", clientMobile).get()
            if (existingClient.empty) {
              // Save new client to Supabase
              const clientData = {
                name: clientName,
                mobile: clientMobile,
                email: clientEmail || '',
                customerId: customerId,
                userId: currentUser.uid,
                createdAt: new Date().toISOString()
              }
              await db.collection('clients').add(clientData)
              console.log('✅ New client saved to Supabase')
            } else {
              // Update existing client with latest email if provided
              const clientDoc = existingClient.docs[0]
              if (clientEmail && clientEmail !== clientDoc.data().email) {
                await db.collection('clients').doc(clientDoc.id).update({
                  email: clientEmail,
                  updatedAt: new Date().toISOString()
                })
                console.log('✅ Client email updated in Supabase')
              }
            }
          }
          
          // Check if we're editing an existing bill
          if (currentEditingBillId) {
            // Update existing bill
            const existingBillIndex = billsList.findIndex(b => b.id === currentEditingBillId)
            if (existingBillIndex === -1) {
              showToast('Bill not found for update', 'error')
              return
            }

            // Update bill data (preserve original date)
            const originalBill = billsList[existingBillIndex]
            billData.date = originalBill.date // Keep original date
            billData.updatedAt = new Date().toISOString()

            console.log('🔄 Updating bill with data:', {
              id: currentEditingBillId,
              services: billData.services,
              servicesCount: billData.services?.length,
              subtotal: billData.subtotal,
              total: billData.total
            })

            if (db) {
              // Update in Supabase
              await db.collection('bills').doc(currentEditingBillId).update(billData)
              console.log('✅ Bill updated in Supabase:', currentEditingBillId)
              
              // Reload bills from Supabase to ensure we have the latest data
              await refreshBillsData()
              
              // Verify the update
              const updatedBill = billsList.find(b => b.id === currentEditingBillId)
              console.log('✅ Bills reloaded. Updated bill:', {
                id: updatedBill?.id,
                services: updatedBill?.services,
                servicesCount: updatedBill?.services?.length,
                total: updatedBill?.total
              })
            } else {
              // Update in local list
              billsList[existingBillIndex] = { id: currentEditingBillId, ...billData }
              console.log('✅ Bill updated in local list')
            }
            
            await applyStockChanges(newQtyMap, oldQtyMap)
            showToast('Bill updated successfully!', 'success')
            
            // Always refresh bill history to show updated data
            // Check which tab is active by looking at the billingContent
            const billingContent = document.getElementById('billingContent')
            if (billingContent) {
              const hasHistoryTable = billingContent.querySelector('.data-table')
              if (hasHistoryTable) {
                // We're on history tab, re-render it
                console.log('🔄 Refreshing bill history view...')
                renderBillHistory()
              }
            }
            
            // Store bill ID for summary (before reset clears it)
            const updatedBillId = currentEditingBillId
            showBillSummary({ ...billData, id: updatedBillId })
            resetBillForm()
          } else {
            // Create new bill
            if (db) {
              // Unique, never-reused bill number from the database counter
              billData.billNo = await salonDb.nextBillNo()
              const docRef = await db.collection('bills').add(billData)
              savedBill = { id: docRef.id, ...billData }
              billsList.push(savedBill)
              console.log('✅ Bill saved to Supabase:', docRef.id)
            } else {
              // Fallback to local storage
              savedBill = { id: 'bill_' + Date.now(), ...billData }
              billsList.push(savedBill)
              console.log('✅ Bill saved locally:', savedBill.id)
            }

            await applyStockChanges(newQtyMap, oldQtyMap)
            showToast('Bill generated successfully!', 'success')
            // Pass the saved bill (with its id) so Print/Share in the summary can find it
            showBillSummary(savedBill)
            resetBillForm()
          }
        } catch (error) {
          console.error('Error generating/updating bill:', error)
          showToast('Error: ' + error.message, 'error')
        } finally {
          isSavingBill = false
        }
      }

      // Show Bill Summary
      function showBillSummary(bill) {
        const servicesHtml = (bill.services || [])
          .map(
            (service, idx) => `
          <tr>
              <td style="padding: 15px; border: 1px solid #ddd; color: black;">${idx + 1}</td>
              <td style="padding: 15px; border: 1px solid #ddd; color: black;">${escapeHtml(service.name)}</td>
              <td style="padding: 15px; border: 1px solid #ddd; color: black;">${escapeHtml(service.staffName || 'Not Assigned')}</td>
              <td style="padding: 15px; border: 1px solid #ddd; color: black;">₹${num(service.price).toFixed(2)}</td>
              <td style="padding: 15px; border: 1px solid #ddd; color: black;">${service.qty}</td>
              <td style="padding: 15px; border: 1px solid #ddd; color: black;">₹${num(service.total).toFixed(2)}</td>
          </tr>
        `,
          )
          .join("")

        const modal = document.createElement('div')
        modal.className = 'modal'
        modal.innerHTML = `
          <div class="modal-content" style="max-width: 800px; width: 95%; background: white; color: black;">
            <div class="modal-header" style="background: white; border-bottom: 1px solid #ddd;">
              <h2 style="color: black;"><i class="fas fa-check-circle" style="color: #43e97b; margin-right: 10px;"></i>Bill Generated Successfully!</h2>
              <button class="modal-close" onclick="this.closest('.modal').remove()">×</button>
            </div>
            <div class="modal-body" style="padding: 30px; background: white; color: black;">
              <div style="text-align: center; margin-bottom: 30px;">
                <h1 style="font-family: 'Playfair Display', serif; font-size: 2.5rem; font-weight: 700; margin: 0; color: black;">Silk Saloon</h1>
                <p style="font-size: 1.1rem; margin: 10px 0 0 0; color: black;">Premium Beauty & Wellness Services</p>
              </div>
              
              <div style="margin-bottom: 30px;">
                <div style="display: flex; justify-content: space-between; margin-bottom: 8px; padding: 5px 0; border-bottom: 1px solid #eee;">
                  <span style="color: black; font-weight: 500;">Invoice #</span>
                  <span style="color: black; font-weight: 600;">${escapeHtml(billLabel(bill))}</span>
                </div>
                <div style="display: flex; justify-content: space-between; margin-bottom: 8px; padding: 5px 0; border-bottom: 1px solid #eee;">
                  <span style="color: black; font-weight: 500;">Date</span>
                  <span style="color: black; font-weight: 600;">${new Date(bill.date).toLocaleDateString()}</span>
                </div>
                <div style="display: flex; justify-content: space-between; margin-bottom: 8px; padding: 5px 0; border-bottom: 1px solid #eee;">
                  <span style="color: black; font-weight: 500;">Time</span>
                  <span style="color: black; font-weight: 600;">${new Date(bill.date).toLocaleTimeString()}</span>
                </div>
              </div>

              <table style="width: 100%; border-collapse: collapse; margin: 20px 0; background: white; border: 1px solid #ddd;">
                <thead style="background: #f5f5f5;">
                  <tr>
                    <th style="padding: 15px; text-align: left; font-weight: 600; color: black; border: 1px solid #ddd;">#</th>
                    <th style="padding: 15px; text-align: left; font-weight: 600; color: black; border: 1px solid #ddd;">Service</th>
                    <th style="padding: 15px; text-align: left; font-weight: 600; color: black; border: 1px solid #ddd;">Staff</th>
                    <th style="padding: 15px; text-align: left; font-weight: 600; color: black; border: 1px solid #ddd;">Price</th>
                    <th style="padding: 15px; text-align: left; font-weight: 600; color: black; border: 1px solid #ddd;">Qty</th>
                    <th style="padding: 15px; text-align: left; font-weight: 600; color: black; border: 1px solid #ddd;">Total</th>
                  </tr>
                </thead>
                <tbody>
                  ${servicesHtml}
                </tbody>
              </table>

              <div style="margin-top: 30px;">
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid #ddd;">
                  <span style="font-weight: 500; color: black;">Subtotal</span>
                  <span style="font-weight: 600; color: black;">₹${num(bill.subtotal).toFixed(2)}</span>
                </div>
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid #ddd;">
                  <span style="font-weight: 500; color: black;">Discount</span>
                  <span style="font-weight: 600; color: black;">-₹${num(bill.discount).toFixed(2)}</span>
                </div>
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 15px 0; border-top: 2px solid #000; margin-top: 10px; font-size: 1.2rem; font-weight: 700;">
                  <span style="color: black;">Total Amount</span>
                  <span style="color: black;">₹${num(bill.total).toFixed(2)}</span>
                </div>
              </div>

              <div style="margin-top: 30px; padding: 20px; border: 1px solid #ddd;">
                <h4 style="color: black; margin-bottom: 10px; font-weight: 600;">Payment Information</h4>
                <div style="display: flex; justify-content: space-between; margin-bottom: 8px; padding: 5px 0;">
                  <span style="color: black; font-weight: 500;">Payment Method</span>
                  <span style="color: black; font-weight: 600;">${escapeHtml(bill.paymentMethod)}</span>
                </div>
                ${bill.paymentNotes ? `
                <div style="display: flex; justify-content: space-between; margin-bottom: 8px; padding: 5px 0;">
                  <span style="color: black; font-weight: 500;">Notes</span>
                  <span style="color: black; font-weight: 600;">${escapeHtml(bill.paymentNotes)}</span>
                </div>
                ` : ''}
              </div>

              <div style="text-align: center; padding: 20px; margin-top: 30px;">
                <div style="font-size: 1.1rem; font-weight: 600; color: black; margin-bottom: 10px;">Thank you for choosing Silk Saloon!</div>
                <p style="margin: 5px 0; color: black;">We appreciate your business and look forward to serving you again.</p>
              </div>
            </div>
            <div class="modal-footer" style="background: white; border-top: 1px solid #ddd;">
              <button class="btn btn-secondary" onclick="this.closest('.modal').remove(); reloadPage();">Close</button>
              <button class="btn btn-primary" onclick="printBill('${bill.id}'); this.closest('.modal').remove(); reloadPage();">
                <i class="fas fa-print"></i> Print Bill
              </button>
              <button class="btn btn-primary" onclick="shareBill('${bill.id}'); this.closest('.modal').remove(); reloadPage();">
                <i class="fas fa-share"></i> Share Bill
              </button>
              <button class="btn btn-whatsapp-send" onclick="sendBillWhatsApp('${bill.id}')" title="Send this bill to the customer on WhatsApp">
                <i class="fab fa-whatsapp"></i> Send on WhatsApp
              </button>
            </div>
          </div>
        `
        document.body.appendChild(modal)
      }

      // Send Bill on WhatsApp (opens WhatsApp with the customer's number and the bill text filled in)
      function buildWhatsAppBillText(bill) {
        const d = new Date(bill.date)
        const lines = [
          '*SILK & SHINE - Unisex Salon*',
          '',
          'Hi ' + (bill.clientName || 'there') + ', thank you for visiting us!',
          '',
          '*Invoice:* ' + billLabel(bill),
          '*Date:* ' + d.toLocaleDateString('en-IN') + ' ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
          ''
        ]
        ;(bill.services || []).forEach((s, i) => {
          const qty = num(s.qty) || 1
          lines.push((i + 1) + '. ' + s.name + (qty > 1 ? ' x' + qty : '') + ' - Rs.' + num(s.total != null ? s.total : num(s.price) * qty).toFixed(2))
        })
        lines.push('')
        lines.push('Subtotal: Rs.' + num(bill.subtotal != null ? bill.subtotal : bill.total).toFixed(2))
        if (num(bill.discount) > 0) lines.push('Discount: -Rs.' + num(bill.discount).toFixed(2))
        lines.push('*Total: Rs.' + num(bill.total).toFixed(2) + '*')
        if (bill.paymentMethod) lines.push('Paid by: ' + String(bill.paymentMethod).toUpperCase())
        lines.push('')
        lines.push('We look forward to seeing you again!')
        return lines.join('\n')
      }

      function sendBillWhatsApp(billId) {
        const bill = billsList.find(b => String(b.id) === String(billId))
        if (!bill) {
          showToast('Bill not found', 'error')
          return
        }
        let phone = String(bill.clientMobile || '').replace(/\D/g, '')
        if (phone.length === 10) phone = '91' + phone // Indian numbers saved without the country code
        else if (phone.length === 11 && phone.startsWith('0')) phone = '91' + phone.slice(1)
        if (phone.length < 11) {
          showToast('No valid mobile number on this bill', 'error')
          return
        }
        const url = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(buildWhatsAppBillText(bill))
        const w = window.open(url, '_blank')
        if (!w) window.location.href = url // pop-up blocked: open in this tab instead
      }
      window.sendBillWhatsApp = sendBillWhatsApp

      // Share Bill
      function shareBill(billId) {
        const bill = billsList.find(b => b.id === billId)
        if (!bill) return
        
        const billText = `Salon Bill
Bill ID: ${escapeHtml(billLabel(bill))}
Client: ${escapeHtml(bill.clientName)}
Staff: ${escapeHtml(bill.staffName)}
Total: ₹${num(bill.total).toFixed(2)}
Payment: ${escapeHtml(bill.paymentMethod)}
Date: ${new Date(bill.date).toLocaleDateString()}

Thank you for your business!`
        
        // Try to share via Web Share API
        if (navigator.share) {
          navigator.share({
            title: 'Salon Bill',
            text: billText
          }).catch(err => console.log('Error sharing:', err))
        } else {
          // Fallback: copy to clipboard
          navigator.clipboard.writeText(billText).then(() => {
            showToast('Bill details copied to clipboard!', 'success')
          }).catch(() => {
            showToast('Unable to share bill', 'error')
          })
        }
      }

      // Reset Bill Form
      function resetBillForm() {
        // Clear editing state
        currentEditingBillId = null
        
        const mobileEl = document.getElementById('clientMobile'); if (mobileEl) mobileEl.value = ''
        const nameEl = document.getElementById('clientName'); if (nameEl) nameEl.value = ''
        const emailEl = document.getElementById('clientEmail'); if (emailEl) emailEl.value = ''
        const staffSel = document.getElementById('staffSelect'); if (staffSel) staffSel.value = ''
        const staffNameEl = document.getElementById('staffName'); if (staffNameEl) staffNameEl.value = ''
        const staffPhoneEl = document.getElementById('staffPhone'); if (staffPhoneEl) staffPhoneEl.value = ''
        const addStaffEl = document.getElementById('additionalStaff'); if (addStaffEl) addStaffEl.selectedIndex = -1
        const discTypeEl = document.getElementById('discountType'); if (discTypeEl) discTypeEl.value = 'none'
        const discValEl = document.getElementById('discountValue'); if (discValEl) discValEl.value = '0'
        const payMethodEl = document.getElementById('paymentMethod'); if (payMethodEl) payMethodEl.value = 'Cash'
        const payNotesEl = document.getElementById('paymentNotes'); if (payNotesEl) payNotesEl.value = ''
        const offerEl = document.getElementById('offerSelect'); if (offerEl) offerEl.value = ''
        const hist = document.getElementById('clientHistory'); if (hist) hist.style.display = 'none'
        
        // Reset form header and button text
        const formSection = document.querySelector('.form-section h3')
        if (formSection) {
          formSection.innerHTML = '<i class="fas fa-plus-circle"></i> Create New Bill'
        }
        
        const generateBtn = document.querySelector('button[onclick="generateBill()"]')
        if (generateBtn) {
          generateBtn.innerHTML = '<i class="fas fa-receipt"></i> Generate Bill'
        }
        
        renderServicesList()
        generateCustomerId()
        updateBillPreview(0, 0, 0)
        updateServicesSummary()
      }

      // Edit Bill
      function editBill(billId) {
        const bill = billsList.find((b) => b.id === billId)
        if (!bill) {
          showToast('Bill not found', 'error')
          return
        }

        // Set current editing bill ID
        currentEditingBillId = billId

        // Switch to Create Bill tab
        switchBillingTab('create')
        
        // Wait for form to render, then populate fields
        setTimeout(() => {
          // Populate client information
          const clientMobileEl = document.getElementById('clientMobile')
          const clientNameEl = document.getElementById('clientName')
          const customerIdEl = document.getElementById('customerId')
          const clientEmailEl = document.getElementById('clientEmail')
          
          if (clientMobileEl) clientMobileEl.value = bill.clientMobile || ''
          if (clientNameEl) clientNameEl.value = bill.clientName || ''
          if (customerIdEl) customerIdEl.value = bill.customerId || ''
          if (clientEmailEl) clientEmailEl.value = bill.clientEmail || ''

          // Populate discount fields
          const discountTypeEl = document.getElementById('discountType')
          const discountValueEl = document.getElementById('discountValue')
          
          if (bill.discountType && bill.discountType !== 'none' && bill.discount > 0) {
            // Bills saved by this version remember exactly how the discount was entered
            if (discountTypeEl) discountTypeEl.value = bill.discountType
            if (discountValueEl) discountValueEl.value = String(bill.discountValue ?? bill.discount)
          } else if (bill.discount > 0 && bill.subtotal > 0) {
            // Older bills: guess the type. If the discount is a whole percentage of the subtotal, treat it as percentage.
            const calculatedPercentage = (bill.discount / bill.subtotal) * 100
            if (Math.abs(calculatedPercentage - Math.round(calculatedPercentage)) < 0.01) {
              // It's likely a percentage discount
              if (discountTypeEl) discountTypeEl.value = 'percentage'
              if (discountValueEl) discountValueEl.value = Math.round(calculatedPercentage).toString()
            } else {
              // It's an amount discount
              if (discountTypeEl) discountTypeEl.value = 'amount'
              if (discountValueEl) discountValueEl.value = bill.discount.toFixed(2)
            }
          } else {
            if (discountTypeEl) discountTypeEl.value = 'none'
            if (discountValueEl) discountValueEl.value = '0'
          }

          // Populate payment fields
          const paymentMethodEl = document.getElementById('paymentMethod')
          const paymentNotesEl = document.getElementById('paymentNotes')
          
          if (paymentMethodEl) paymentMethodEl.value = bill.paymentMethod || 'Cash'
          if (paymentNotesEl) paymentNotesEl.value = bill.paymentNotes || ''

          // Clear existing service rows
          const servicesContainer = document.getElementById('servicesList')
          if (servicesContainer) {
            servicesContainer.innerHTML = ''
          }

          // Populate services
          if (bill.services && bill.services.length > 0) {
            // Clear and render first service row
            renderServicesList()
            
            // Wait for first row to be rendered, then add additional rows and populate
            setTimeout(() => {
              // Add additional service rows if needed
              for (let i = 1; i < bill.services.length; i++) {
                addServiceRow()
              }
              
              // Now populate all rows
              setTimeout(() => {
                const serviceRows = document.querySelectorAll('.service-row')
                bill.services.forEach((service, index) => {
                  const currentRow = serviceRows[index]
                  if (currentRow) {
                    const serviceSelect = currentRow.querySelector('.service-select')
                    const staffSelect = currentRow.querySelector('.service-staff')
                    const qtyInput = currentRow.querySelector('.service-qty')
                    const priceInput = currentRow.querySelector('.service-price')
                    const totalInput = currentRow.querySelector('.service-total')

                    // Find service by name (fallback to ID)
                    const serviceObj = findItemById(service.id) || servicesList.find(s => s.name === service.name) || productsList.find(p => p.name === service.name)
                    if (serviceSelect && serviceObj) {
                      serviceSelect.value = serviceObj.id
                    } else if (serviceSelect) {
                      // Service was deleted/renamed since the bill was made. Keep it selectable,
                      // otherwise the row would be silently dropped when the bill is updated.
                      const opt = document.createElement('option')
                      opt.value = service.id || ('legacy_' + index)
                      opt.textContent = `${service.name} - ₹${service.price}`
                      opt.setAttribute('data-price', service.price || 0)
                      serviceSelect.appendChild(opt)
                      serviceSelect.value = opt.value
                    }
                    // Always keep the price that was billed, not today's catalogue price
                    if (priceInput) {
                      priceInput.value = service.price ?? serviceObj?.price ?? 0
                    }

                    // Find staff by name or ID
                    const staffObj = staffList.find(s => s.id === service.staffId || s.name === service.staffName)
                    if (staffSelect && staffObj) {
                      staffSelect.value = staffObj.id
                    } else if (staffSelect && service.staffId) {
                      const opt = document.createElement('option')
                      opt.value = service.staffId
                      opt.textContent = `${service.staffName || 'Former staff'}`
                      staffSelect.appendChild(opt)
                      staffSelect.value = service.staffId
                    }

                    if (qtyInput) qtyInput.value = service.qty || 1
                    if (totalInput) totalInput.value = service.total || 0

                    // Recalculate totals
                    if (priceInput || qtyInput) {
                      calculateServiceTotal(priceInput || qtyInput)
                    }
                  }
                })
                
                // Final calculation
                calculateBillTotal()
              }, 200)
            }, 150)
          } else {
            // No services, just render empty list
            renderServicesList()
          }

          // Update form header to show "Edit Bill"
          const formSection = document.querySelector('.form-section h3')
          if (formSection) {
            formSection.innerHTML = '<i class="fas fa-edit"></i> Edit Bill'
          }

          // Update Generate Bill button text
          const generateBtn = document.querySelector('button[onclick="generateBill()"]')
          if (generateBtn) {
            generateBtn.innerHTML = '<i class="fas fa-save"></i> Update Bill'
          }

          // Scroll to top of form
          window.scrollTo({ top: 0, behavior: 'smooth' })

          showToast('Bill loaded for editing', 'success')
        }, 100)
      }

      // View Bill Details
      function viewBillDetails(billId) {
        const bill = billsList.find((b) => b.id === billId)
        if (!bill) return

        const servicesHtml = (bill.services || [])
          .map(
            (service, idx) => `
          <tr>
              <td>${idx + 1}</td>
              <td>${escapeHtml(service.name)}</td>
              <td>${escapeHtml(service.staffName || 'Not Assigned')}</td>
              <td>₹${num(service.price).toFixed(2)}</td>
              <td>${service.qty}</td>
              <td>₹${num(service.total).toFixed(2)}</td>
          </tr>
        `,
          )
          .join("")

        const modal = document.createElement("div")
        modal.className = "modal"
        modal.innerHTML = `
          <div class="modal-content">
              <div class="modal-header">
                  <h2>Bill Details</h2>
                  <button class="modal-close" onclick="this.closest('.modal').remove()">×</button>
              </div>
              <div class="modal-body">
                  <div class="bill-details">
                      <div class="detail-row">
                          <span>Bill ID:</span>
                          <strong>${escapeHtml(billLabel(bill))}</strong>
                      </div>
                      <div class="detail-row">
                          <span>Date:</span>
                          <strong>${new Date(bill.date).toLocaleDateString()}</strong>
                      </div>
                      <div class="detail-row">
                          <span>Client:</span>
                          <strong>${escapeHtml(bill.clientName)}</strong>
                      </div>
                      <div class="detail-row">
                          <span>Staff:</span>
                          <strong>${escapeHtml(bill.staffName)}</strong>
                      </div>
                      <hr>
                      <table class="detail-table">
                          <thead>
                              <tr>
                                  <th>#</th>
                                  <th>Item</th>
                                  <th>Staff</th>
                                  <th>Price</th>
                                  <th>Qty</th>
                                  <th>Total</th>
                              </tr>
                          </thead>
                          <tbody>
                              ${servicesHtml}
                          </tbody>
                      </table>
                      <hr>
                      <div class="detail-row">
                          <span>Subtotal:</span>
                          <strong>₹${num(bill.subtotal).toFixed(2)}</strong>
                      </div>
                      <div class="detail-row">
                          <span>Discount:</span>
                          <strong>-₹${num(bill.discount).toFixed(2)}</strong>
                      </div>
                      <div class="detail-row" style="font-size: 18px; font-weight: bold; border-top: 2px solid #ddd; padding-top: 10px;">
                          <span>Total:</span>
                          <strong>₹${num(bill.total).toFixed(2)}</strong>
                      </div>
                      <div class="detail-row">
                          <span>Payment Method:</span>
                          <strong>${escapeHtml(bill.paymentMethod)}</strong>
                      </div>
                  </div>
              </div>
              <div class="modal-footer">
                  <button class="btn btn-secondary" onclick="this.closest('.modal').remove()">Close</button>
                  <button class="btn btn-primary" onclick="printBill('${bill.id}'); this.closest('.modal').remove();">
                      <i class="fas fa-print"></i> Print
                  </button>
              </div>
          </div>
        `
        document.body.appendChild(modal)
      }

      // Print Bill
      function printBill(billId) {
        const bill = billsList.find((b) => b.id === billId)
        if (!bill) return

        const servicesHtml = (bill.services || [])
          .map(
            (service, idx) => `
          <tr>
              <td>${idx + 1}</td>
              <td>${escapeHtml(service.name)}</td>
              <td>${escapeHtml(service.staffName || 'Not Assigned')}</td>
              <td>₹${num(service.price).toFixed(2)}</td>
              <td>${service.qty}</td>
              <td>₹${num(service.total).toFixed(2)}</td>
          </tr>
        `,
          )
          .join("")

        const printWindow = window.open("", "", "height=600,width=800")
        if (!printWindow) {
          showToast('Pop-up blocked. Please allow pop-ups to print the bill.', 'error')
          return
        }
        printWindow.document.write(`
          <!DOCTYPE html>
          <html>
          <head>
              <title>Invoice - ${escapeHtml(billLabel(bill))}</title>
              <style>
                  @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;700&family=Inter:wght@300;400;500;600;700&display=swap');
                  
                  * { margin: 0; padding: 0; box-sizing: border-box; }
                  
                  body { 
                      font-family: 'Inter', sans-serif; 
                      background: #f8fafc;
                      color: #1e293b;
                      line-height: 1.6;
                  }
                  
                  .invoice-container {
                      max-width: 800px;
                      margin: 0 auto;
                      background: white;
                      box-shadow: 0 10px 30px rgba(0,0,0,0.1);
                      border-radius: 12px;
                      overflow: hidden;
                  }
                  
                  .invoice-header {
                      background: linear-gradient(135deg, #10325f 0%, #1e88e5 100%);
                      color: white;
                      padding: 40px;
                      text-align: center;
                      position: relative;
                      overflow: hidden;
                  }
                  
                  .invoice-header::before {
                      content: '';
                      position: absolute;
                      top: -50%;
                      left: -50%;
                      width: 200%;
                      height: 200%;
                      background: url('data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><pattern id="grain" width="100" height="100" patternUnits="userSpaceOnUse"><circle cx="50" cy="50" r="1" fill="white" opacity="0.1"/></pattern></defs><rect width="100" height="100" fill="url(%23grain)"/></svg>');
                      animation: float 20s ease-in-out infinite;
                  }
                  
                  @keyframes float {
                      0%, 100% { transform: translateY(0px) rotate(0deg); }
                      50% { transform: translateY(-20px) rotate(180deg); }
                  }
                  
                  .salon-name {
                      font-family: 'Playfair Display', serif;
                      font-size: 3rem;
                      font-weight: 700;
                      margin-bottom: 10px;
                      position: relative;
                      z-index: 1;
                      text-shadow: 0 2px 4px rgba(0,0,0,0.3);
                  }
                  
                  .salon-tagline {
                      font-size: 1.1rem;
                      opacity: 0.9;
                      position: relative;
                      z-index: 1;
                      font-weight: 300;
                  }
                  
                  .invoice-content {
                      padding: 40px;
                  }
                  
                  .invoice-info {
                      display: grid;
                      grid-template-columns: 1fr 1fr;
                      gap: 40px;
                      margin-bottom: 40px;
                      padding: 30px;
                      background: #f8fafc;
                      border-radius: 8px;
                      border-left: 4px solid #10325f;
                  }
                  
                  .info-section h3 {
                      color: #10325f;
                      font-size: 1.1rem;
                      font-weight: 600;
                      margin-bottom: 15px;
                      text-transform: uppercase;
                      letter-spacing: 0.5px;
                  }
                  
                  .info-item {
                      display: flex;
                      justify-content: space-between;
                      margin-bottom: 8px;
                      padding: 5px 0;
                  }
                  
                  .info-label {
                      color: #64748b;
                      font-weight: 500;
                  }
                  
                  .info-value {
                      color: #1e293b;
                      font-weight: 600;
                  }
                  
                  .services-table {
                      width: 100%;
                      border-collapse: collapse;
                      margin: 30px 0;
                      background: white;
                      border-radius: 8px;
                      overflow: hidden;
                      box-shadow: 0 2px 10px rgba(0,0,0,0.05);
                  }
                  
                  .services-table thead {
                      background: linear-gradient(135deg, #10325f 0%, #1e88e5 100%);
                      color: white;
                  }
                  
                  .services-table th {
                      padding: 20px 15px;
                      text-align: left;
                      font-weight: 600;
                      font-size: 0.9rem;
                      text-transform: uppercase;
                      letter-spacing: 0.5px;
                  }
                  
                  .services-table td {
                      padding: 15px;
                      border-bottom: 1px solid #e2e8f0;
                  }
                  
                  .services-table tbody tr:hover {
                      background: #f8fafc;
                  }
                  
                  .totals-section {
                      background: #f8fafc;
                      padding: 30px;
                      border-radius: 8px;
                      margin-top: 30px;
                  }
                  
                  .totals-row {
                      display: flex;
                      justify-content: space-between;
                      align-items: center;
                      padding: 10px 0;
                      border-bottom: 1px solid #e2e8f0;
                  }
                  
                  .totals-row:last-child {
                      border-bottom: none;
                  }
                  
                  .total-label {
                      font-weight: 500;
                      color: #64748b;
                  }
                  
                  .total-value {
                      font-weight: 600;
                      color: #1e293b;
                  }
                  
                  .grand-total {
                      background: linear-gradient(135deg, #10325f 0%, #1e88e5 100%);
                      color: white;
                      padding: 20px;
                      border-radius: 8px;
                      margin-top: 20px;
                      font-size: 1.2rem;
                      font-weight: 700;
                  }
                  
                  .payment-info {
                      background: #f0f9ff;
                      border: 1px solid #0ea5e9;
                      border-radius: 8px;
                      padding: 20px;
                      margin-top: 20px;
                  }
                  
                  .payment-info h4 {
                      color: #0369a1;
                      margin-bottom: 10px;
                      font-weight: 600;
                  }
                  
                  .footer {
                      text-align: center;
                      padding: 30px;
                      background: #f8fafc;
                      color: #64748b;
                      font-size: 0.9rem;
                  }
                  
                  .footer p {
                      margin: 5px 0;
                  }
                  
                  .thank-you {
                      font-size: 1.1rem;
                      font-weight: 600;
                      color: #10325f;
                      margin-bottom: 10px;
                  }
                  
                  @media print {
                      body { background: white; }
                      .invoice-container { box-shadow: none; }
                  }
              </style>
          </head>
          <body>
              <div class="invoice-container">
                  <div class="invoice-header">
                      <div class="salon-name">Silk Saloon</div>
                      <div class="salon-tagline">Premium Beauty & Wellness Services</div>
                  </div>
                  <div class="invoice-content">
                      <div class="invoice-info">
                          <div class="info-section">
                              <h3>Invoice Details</h3>
                              <div class="info-item">
                                  <span class="info-label">Invoice #</span>
                                  <span class="info-value">${escapeHtml(billLabel(bill))}</span>
                              </div>
                              <div class="info-item">
                                  <span class="info-label">Date</span>
                                  <span class="info-value">${new Date(bill.date).toLocaleDateString()}</span>
                              </div>
                              <div class="info-item">
                                  <span class="info-label">Time</span>
                                  <span class="info-value">${new Date(bill.date).toLocaleTimeString()}</span>
                              </div>
                          </div>
                          <div class="info-section">
                              <h3>Customer Information</h3>
                              <div class="info-item">
                                  <span class="info-label">Name</span>
                                  <span class="info-value">${escapeHtml(bill.clientName)}</span>
                              </div>
                              <div class="info-item">
                                  <span class="info-label">Mobile</span>
                                  <span class="info-value">${escapeHtml(bill.clientMobile)}</span>
                              </div>
                              <div class="info-item">
                                  <span class="info-label">Staff</span>
                                  <span class="info-value">${escapeHtml(bill.staffName)}</span>
                              </div>
                          </div>
                      </div>

                      <table class="services-table">
                          <thead>
                              <tr>
                                  <th>#</th>
                                  <th>Service</th>
                                  <th>Staff</th>
                                  <th>Price</th>
                                  <th>Qty</th>
                                  <th>Total</th>
                              </tr>
                          </thead>
                          <tbody>
                              ${servicesHtml}
                          </tbody>
                      </table>

                      <div class="totals-section">
                          <div class="totals-row">
                              <span class="total-label">Subtotal</span>
                              <span class="total-value">₹${num(bill.subtotal).toFixed(2)}</span>
                          </div>
                          <div class="totals-row">
                              <span class="total-label">Discount</span>
                              <span class="total-value">-₹${num(bill.discount).toFixed(2)}</span>
                          </div>
                          <div class="grand-total">
                              <div class="totals-row">
                                  <span>Total Amount</span>
                                  <span>₹${num(bill.total).toFixed(2)}</span>
                              </div>
                          </div>
                      </div>

                      <div class="payment-info">
                          <h4>Payment Information</h4>
                          <div class="info-item">
                              <span class="info-label">Payment Method</span>
                              <span class="info-value">${escapeHtml(bill.paymentMethod)}</span>
                          </div>
                          ${bill.paymentNotes ? `
                          <div class="info-item">
                              <span class="info-label">Notes</span>
                              <span class="info-value">${escapeHtml(bill.paymentNotes)}</span>
                          </div>
                          ` : ''}
                      </div>
                  </div>

                  <div class="footer">
                      <div class="thank-you">Thank you for choosing Silk Saloon!</div>
                      <p>We appreciate your business and look forward to serving you again.</p>
                      <p>For any queries, please contact us at +91-XXXX-XXXX</p>
                      <p>Printed on ${new Date().toLocaleString()}</p>
                  </div>
              </div>
          </body>
          </html>
        `)
        printWindow.document.close()
        printWindow.print()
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

      // Reload Page Function
      function reloadPage() {
        setTimeout(() => {
          window.location.reload()
        }, 1000)
      }

      // Helper function for payment method colors
      function getPaymentMethodColor(method) {
        switch(method) {
          case 'Cash': return '#43e97b'
          case 'Card': return '#4facfe'
          case 'UPI': return '#ffa502'
          default: return '#10325f'
        }
      }

      // Handle Logout
      function handleLogout() {
        console.log("Logging out...")
        
        // Attempt Supabase sign out if available
        try {
          if (salonAuth) {
            salonAuth.logout().catch(function(){})
          }
        } catch(_) {}
        
        // Clear all session storage items
        try {
          sessionStorage.removeItem('salon_user_authenticated')
          sessionStorage.removeItem('salon_user_role')
          sessionStorage.removeItem('userSession')
          sessionStorage.removeItem('salon_user_id')
          sessionStorage.removeItem('salon_user_email')
        } catch(_) {}
        
        showToast("Logged out successfully!", "success")
        
        // Redirect to index.html (which has the login overlay)
        setTimeout(() => {
          window.location.href = "index.html"
        }, 200)
      }

      // Make functions globally accessible
      window.switchBillingTab = switchBillingTab
      window.calculateBillTotal = calculateBillTotal
      // Backward-compat stub to avoid ReferenceError if called elsewhere
      function updateStaffName() {}
      window.updateStaffName = updateStaffName
      window.addServiceRow = addServiceRow
      window.updateServicePrice = updateServicePrice
      window.calculateServiceTotal = calculateServiceTotal
      window.removeServiceRow = removeServiceRow
      window.generateBill = generateBill
      window.showBillSummary = showBillSummary
      window.shareBill = shareBill
      window.resetBillForm = resetBillForm
      window.fetchClientDetails = fetchClientDetails
      window.viewBillDetails = viewBillDetails
      window.editBill = editBill
      window.printBillFromBillJS = printBill
      window.refreshStaffData = refreshStaffData
      window.updateStaffDropdown = updateStaffDropdown
      window.getPaymentMethodColor = getPaymentMethodColor
      window.reloadPage = reloadPage
      window.handleLogout = handleLogout
      // ---- Offer creation modal logic (Supabase-backed) ----
      let offersList = []
      
      // Load offers for current user from Supabase
      async function loadOffers() {
        try {
          if (!db) return
          const snap = await db.collection('offers')
            .where('userId', '==', currentUser?.uid || 'salon-user')
            .get()
          offersList = snap.docs.map(d => ({ id: d.id, ...d.data() }))
          updateOfferDropdown()
        } catch (e) {
          console.error('Error loading offers:', e)
        }
      }
      
      function openOfferModal() {
        const modal = document.getElementById('offerModal')
        if (modal) modal.style.display = 'flex'
      }
      function closeOfferModal() {
        const modal = document.getElementById('offerModal')
        if (modal) modal.style.display = 'none'
        const name = document.getElementById('offerName'); if (name) name.value = ''
        const type = document.getElementById('offerType'); if (type) type.value = 'percentage'
        const value = document.getElementById('offerValue'); if (value) value.value = ''
        const desc = document.getElementById('offerDescription'); if (desc) desc.value = ''
      }
      async function saveOffer() {
        const name = document.getElementById('offerName')?.value.trim()
        const type = document.getElementById('offerType')?.value
        const value = parseFloat(document.getElementById('offerValue')?.value)
        const description = document.getElementById('offerDescription')?.value.trim()
        if (!name || isNaN(value) || value <= 0) {
          showToast('Please enter valid offer name and value', 'error')
          return
        }
        try {
          if (!db) {
            // Fallback local (should rarely happen)
            const offer = { id: 'offer_' + Date.now(), name, type, value, description }
            offersList.push(offer)
          } else {
            const docRef = await db.collection('offers').add({
              name,
              type,
              value,
              description: description || '',
              userId: currentUser?.uid || 'salon-user',
              createdAt: new Date().toISOString()
            })
            offersList.push({ id: docRef.id, name, type, value, description })
          }
          updateOfferDropdown()
          showToast('Offer added!', 'success')
          closeOfferModal()
        } catch (e) {
          console.error('Error saving offer:', e)
          showToast('Error saving offer: ' + e.message, 'error')
        }
      }
      function updateOfferDropdown() {
        const select = document.getElementById('offerSelect')
        if (!select) return
        select.innerHTML = '<option value="">-- Select Offer --</option>'
        offersList.forEach(offer => {
          const label = `${offer.name} (${offer.type === 'percentage' ? (offer.value + '%') : ('₹' + offer.value)})`
          const opt = document.createElement('option')
          opt.value = offer.id
          opt.textContent = label
          opt.dataset.type = offer.type
          opt.dataset.value = offer.value
          select.appendChild(opt)
        })
      }
      function openCreateOfferModal() { openOfferModal() }
      
      // Apply selected offer to discount fields
      function onOfferSelected() {
        const select = document.getElementById('offerSelect')
        if (!select) return
        const selected = select.selectedOptions[0]
        const discountTypeEl = document.getElementById('discountType')
        const discountValueEl = document.getElementById('discountValue')
        if (!selected || !discountTypeEl || !discountValueEl) return
        const type = selected.dataset.type
        const value = parseFloat(selected.dataset.value || '0')
        if (!type || isNaN(value)) {
          discountTypeEl.value = 'none'
          discountValueEl.value = '0'
        } else {
          discountTypeEl.value = type === 'percentage' ? 'percentage' : 'amount'
          discountValueEl.value = String(value)
        }
        calculateBillTotal()
      }
      
      // Expose to global
      window.openCreateOfferModal = openCreateOfferModal
      window.openOfferModal = openOfferModal
      window.closeOfferModal = closeOfferModal
      window.saveOffer = saveOffer
      window.onOfferSelected = onOfferSelected
