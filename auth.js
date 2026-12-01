// Supabase client, document-style data access (salonDb) and authentication (salonAuth).
// Load AFTER the supabase-js CDN script and BEFORE the page scripts.
//
// The only login is the administrator, a Supabase Auth account: username "admin" is mapped to the
// e-mail admin@salon.app.
// Passwords live only in Supabase Auth - they are never stored in a table.
(function () {
  const SUPABASE_URL = 'https://pfwukvktnutmtwzgautk.supabase.co'
  // Publishable (anon) key: safe in browser code, access is limited by the row level security in schema.sql
  const SUPABASE_KEY = 'sb_publishable_hCuvyUgWUvigeNrNlT3EzA_h329TYEF'

  const LOGIN_DOMAIN = 'salon.app'
  const ADMIN_USERNAME = 'admin'
  const ADMIN_EMAIL = ADMIN_USERNAME + '@' + LOGIN_DOMAIN

  // Keep the login for this browser tab/session only
  const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storage: window.sessionStorage }
  })

  // ---------------------------------------------------------------------------------------------
  // salonDb: a small Firestore-style API (collection().where().get(), add, doc().update/delete)
  // on top of Supabase tables that each hold a jsonb "data" document. See schema.sql.
  // ---------------------------------------------------------------------------------------------
  const DELETE_FIELD = { __salonDeleteField: true }
  const PAGE = 1000

  function fail(error) {
    const err = new Error(error && error.message ? error.message : 'Database error')
    err.code = error && error.code
    throw err
  }

  function makeSnapshot(rows) {
    const docs = rows.map(function (row) {
      return { id: row.id, exists: true, data: function () { return row.data || {} } }
    })
    return {
      docs: docs,
      empty: docs.length === 0,
      size: docs.length,
      forEach: function (cb) { docs.forEach(cb) }
    }
  }

  function Query(table) {
    this.table = table
    this.filters = []
  }
  Query.prototype.where = function (field, op, value) {
    if (op !== '==') throw new Error('salonDb only supports == filters')
    const q = new Query(this.table)
    q.filters = this.filters.concat([[field, value]])
    return q
  }
  // Small reference tables are cached for a minute (in this tab) so moving between pages is instant.
  // Any write to a table clears its cache.
  const CACHE_TABLES = ['staff', 'roles', 'services', 'products', 'offers']
  const CACHE_TTL_MS = 60000
  function cacheKey(table, filters) { return 'salonCache:' + table + ':' + JSON.stringify(filters) }
  function cacheRead(table, filters) {
    if (CACHE_TABLES.indexOf(table) === -1) return null
    try {
      const raw = sessionStorage.getItem(cacheKey(table, filters))
      if (!raw) return null
      const c = JSON.parse(raw)
      return Date.now() - c.t < CACHE_TTL_MS ? c.rows : null
    } catch (_) { return null }
  }
  function cacheWrite(table, filters, rows) {
    if (CACHE_TABLES.indexOf(table) === -1) return
    try { sessionStorage.setItem(cacheKey(table, filters), JSON.stringify({ t: Date.now(), rows: rows })) } catch (_) {}
  }
  function cacheClear(table) {
    try {
      Object.keys(sessionStorage).forEach(function (k) {
        if (table ? k.indexOf('salonCache:' + table + ':') === 0 : k.indexOf('salonCache:') === 0) sessionStorage.removeItem(k)
      })
    } catch (_) {}
  }

  Query.prototype.get = async function () {
    const table = this.table
    const filters = this.filters
    const cached = cacheRead(table, filters)
    if (cached) return makeSnapshot(cached)

    // created_at ties (bulk inserts share a timestamp) so id is a tie-breaker: paging stays stable
    const fetchPage = async function (from, withCount) {
      let q = sb.from(table).select('id,data', withCount ? { count: 'exact' } : undefined)
        .order('created_at', { ascending: true }).order('id', { ascending: true }).range(from, from + PAGE - 1)
      filters.forEach(function (f) { q = q.eq('data->>' + f[0], String(f[1])) })
      const res = await q
      if (res.error) fail(res.error)
      return res
    }

    // One request for small tables. If the first page is full, the response also carries the total
    // row count, so the remaining pages can be requested at the same time (each round trip is slow).
    const first = await fetchPage(0, true)
    const rows = first.data.slice()
    if (first.data.length === PAGE && typeof first.count === 'number' && first.count > PAGE) {
      const starts = []
      for (let from = PAGE; from < first.count; from += PAGE) starts.push(from)
      const pages = await Promise.all(starts.map(function (from) { return fetchPage(from, false) }))
      pages.forEach(function (p) { rows.push.apply(rows, p.data) })
    }
    cacheWrite(table, filters, rows)
    return makeSnapshot(rows)
  }

  Query.prototype.add = async function (data) {
    const res = await sb.from(this.table).insert({ data: data }).select('id').single()
    cacheClear(this.table)
    if (res.error) fail(res.error)
    return { id: res.data.id }
  }
  Query.prototype.doc = function (id) {
    const table = this.table
    return {
      id: id,
      get: async function () {
        const res = await sb.from(table).select('id,data').eq('id', id).maybeSingle()
        if (res.error) fail(res.error)
        return res.data
          ? { id: res.data.id, exists: true, data: function () { return res.data.data || {} } }
          : { id: id, exists: false, data: function () { return undefined } }
      },
      set: async function (data) {
        const res = await sb.from(table).upsert({ id: id, data: data })
        cacheClear(table)
        if (res.error) fail(res.error)
      },
      update: async function (fields) {
        const cur = await sb.from(table).select('data').eq('id', id).maybeSingle()
        if (cur.error) fail(cur.error)
        if (!cur.data) throw new Error('Record not found')
        const merged = Object.assign({}, cur.data.data)
        Object.keys(fields).forEach(function (k) {
          if (fields[k] === DELETE_FIELD) delete merged[k]
          else merged[k] = fields[k]
        })
        const res = await sb.from(table).update({ data: merged }).eq('id', id).select('id')
        cacheClear(table)
        if (res.error) fail(res.error)
        if (!res.data || res.data.length === 0) throw new Error('Update was not permitted')
      },
      delete: async function () {
        const res = await sb.from(table).delete().eq('id', id).select('id')
        cacheClear(table)
        if (res.error) fail(res.error)
        if (!res.data || res.data.length === 0) throw new Error('Delete was not permitted')
      }
    }
  }

  // Printable bill number: INV-00001. Older records without a number fall back to the customer id.
  window.billLabel = function (bill) {
    if (bill && bill.billNo) return 'INV-' + String(bill.billNo).padStart(5, '0')
    return (bill && (bill.customerId || bill.id)) || ''
  }

  window.salonDb = {
    collection: function (name) { return new Query(name) },
    // Write many documents at once: rows = [{ id, data }]
    bulkSet: async function (table, rows) {
      const res = await sb.from(table).upsert(rows.map(function (r) { return { id: r.id, data: r.data } }))
      cacheClear(table)
      if (res.error) fail(res.error)
    },
    // Next unique bill number from the database counter (safe even when several people bill at once)
    nextBillNo: async function () {
      const res = await sb.rpc('next_bill_no')
      if (res.error) fail(res.error)
      return res.data
    },
    FieldValue: { delete: function () { return DELETE_FIELD } }
  }

  // ---------------------------------------------------------------------------------------------
  // salonAuth
  // ---------------------------------------------------------------------------------------------
  // Resolves with the restored user (or null) once Supabase has loaded the stored session
  const ready = sb.auth.getSession().then(function (res) {
    return res.data && res.data.session ? res.data.session.user : null
  }).catch(function () { return null })

  function normalizeUsername(username) {
    return String(username || '').trim().toLowerCase()
  }

  function isValidUsername(username) {
    return /^[a-z0-9._-]{3,40}$/.test(normalizeUsername(username))
  }

  function usernameToEmail(username) {
    return normalizeUsername(username) + '@' + LOGIN_DOMAIN
  }

  function roleForUser(user) {
    return user && user.email === ADMIN_EMAIL ? 'admin' : 'staff'
  }

  // Mirror the verified identity into sessionStorage (only used to drive the UI; real access
  // control is Supabase Auth + the row level security policies in schema.sql).
  function syncSession(user) {
    try {
      if (user) {
        const username = (user.email || '').split('@')[0]
        sessionStorage.setItem('salon_user_authenticated', 'true')
        sessionStorage.setItem('salon_user_role', roleForUser(user))
        sessionStorage.setItem('salon_user_id', user.id)
        sessionStorage.setItem('salon_user_email', user.email || '')
        sessionStorage.setItem('userSession', JSON.stringify({ id: user.id, username: username, role: roleForUser(user) }))
      } else {
        cacheClear();
        // (the semicolon above matters: a line starting with "[" would otherwise be read as an index into cacheClear()'s result)
        const sessionKeys = ['salon_user_authenticated', 'salon_user_role', 'salon_user_id', 'salon_user_email', 'userSession'];
        sessionKeys.forEach(function (k) { sessionStorage.removeItem(k) });
      }
    } catch (_) {}
  }

  function friendlyError(error) {
    const msg = String((error && error.message) || '')
    if (/invalid login credentials|invalid_credentials/i.test(msg + ' ' + (error && error.code))) {
      return 'Invalid username or password.'
    }
    if (/email not confirmed/i.test(msg)) {
      return 'Email confirmation is still turned on in Supabase (Authentication > Providers > Email). Turn "Confirm email" off.'
    }
    if (/already registered|already been registered|user_already_exists/i.test(msg + ' ' + (error && error.code))) {
      return 'That username is already registered. Choose a different username.'
    }
    if (/password should be at least|weak_password/i.test(msg + ' ' + (error && error.code))) {
      return 'Password must be at least 6 characters long.'
    }
    if (/rate limit|too many/i.test(msg)) {
      return 'Too many attempts. Please try again later.'
    }
    if (/failed to fetch|network/i.test(msg)) {
      return 'Network error. Please check your internet connection.'
    }
    return msg || 'Authentication error.'
  }

  // Sign in. Only the administrator account can log in.
  async function login(username, password) {
    const res = await sb.auth.signInWithPassword({ email: usernameToEmail(username), password: password })
    if (res.error) throw res.error
    const user = res.data.user
    const role = roleForUser(user)

    if (role !== 'admin') {
      await sb.auth.signOut()
      syncSession(null)
      const err = new Error('Only the administrator can log in.')
      err.code = 'salon/not-admin'
      throw err
    }

    syncSession(user)
    return { user: user, role: role }
  }
  async function logout() {
    // Ask Supabase to end the session everywhere. If that call fails for any reason, signOut returns an
    // error WITHOUT clearing the local session, so clear it locally as well - logout must always work.
    try {
      const res = await sb.auth.signOut()
      if (res && res.error) await sb.auth.signOut({ scope: 'local' })
    } catch (_) {
      try { await sb.auth.signOut({ scope: 'local' }) } catch (_) {}
    }
    try {
      Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf('sb-') === 0) sessionStorage.removeItem(k) })
    } catch (_) {}
    syncSession(null)
  }

  // For pages other than index.html: wait for auth, redirect to the login page if signed out
  // (or if a non-admin opens an admin-only page). Never resolves when redirecting.
  async function guard(options) {
    const user = await ready
    const adminOnly = !!(options && options.adminOnly)
    if (!user) {
      syncSession(null)
      window.location.href = 'index.html'
      return new Promise(function () {})
    }
    syncSession(user)
    if (adminOnly && roleForUser(user) !== 'admin') {
      alert('Access denied. Only administrators can access this page.')
      window.location.href = 'index.html'
      return new Promise(function () {})
    }
    return user
  }

  // Load the Excel library only when a report is downloaded (it is large and blocks page load otherwise)
  let xlsxPromise = null
  function loadXLSX() {
    if (window.XLSX) return Promise.resolve(window.XLSX)
    if (!xlsxPromise) {
      xlsxPromise = new Promise(function (resolve) {
        const s = document.createElement('script')
        s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
        s.onload = function () { resolve(window.XLSX) }
        s.onerror = function () { resolve(null) } // callers fall back to CSV
        document.head.appendChild(s)
      })
    }
    return xlsxPromise
  }
  window.loadXLSX = loadXLSX

  // Admin changes their own password. The current password is checked first (by signing in again),
  // then the new one is saved in Supabase Auth. The session stays signed in.
  async function changePassword(currentPassword, newPassword) {
    const sess = await sb.auth.getSession()
    const user = sess.data && sess.data.session ? sess.data.session.user : null
    if (!user) throw new Error('You are not signed in. Please log in again.')
    if (roleForUser(user) !== 'admin') throw new Error('Only the administrator can change the password.')
    if (!currentPassword) throw new Error('Enter your current password.')
    if (!newPassword || newPassword.length < 8) throw new Error('The new password must be at least 8 characters long.')
    if (newPassword === currentPassword) throw new Error('The new password must be different from the current one.')

    const check = await sb.auth.signInWithPassword({ email: user.email, password: currentPassword })
    if (check.error) {
      const wrong = new Error('The current password is not correct.')
      wrong.code = 'salon/wrong-current'
      throw wrong
    }
    const res = await sb.auth.updateUser({ password: newPassword })
    if (res.error) throw res.error
  }

  window.salonAuth = {
    changePassword: changePassword,
    ADMIN_EMAIL: ADMIN_EMAIL,
    ready: ready,
    login: login,
    logout: logout,
    guard: guard,
    normalizeUsername: normalizeUsername,
    isValidUsername: isValidUsername,
    usernameToEmail: usernameToEmail,
    roleForUser: roleForUser,
    syncSession: syncSession,
    friendlyError: friendlyError
  }
})()
