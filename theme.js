// Sidebar user card (bottom of the menu) with a "Change password" button for the admin.
(function () {
  function toast(message, type) {
    if (typeof window.showToast === 'function') { window.showToast(message, type); return }
    const t = document.createElement('div')
    t.className = 'toast toast-' + (type || 'info')
    t.textContent = message
    document.body.appendChild(t)
    setTimeout(function () { t.classList.add('show') }, 10)
    setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove() }, 300) }, 3000)
  }

  // ---- Change password dialog ----
  function openPasswordDialog() {
    if (document.getElementById('pwOverlay')) return
    const overlay = document.createElement('div')
    overlay.id = 'pwOverlay'
    overlay.className = 'pw-overlay'
    overlay.innerHTML =
      '<div class="pw-dialog" role="dialog" aria-modal="true" aria-labelledby="pwTitle">' +
        '<div class="pw-head"><h3 id="pwTitle"><i class="fas fa-key"></i> Change password</h3>' +
        '<button type="button" class="pw-close" aria-label="Close">&times;</button></div>' +
        '<form id="pwForm" autocomplete="off">' +
          '<label for="pwCurrent">Current password</label>' +
          '<input type="password" id="pwCurrent" autocomplete="current-password" required>' +
          '<label for="pwNew">New password <span class="pw-hint">(at least 8 characters)</span></label>' +
          '<input type="password" id="pwNew" autocomplete="new-password" minlength="8" required>' +
          '<label for="pwConfirm">Confirm new password</label>' +
          '<input type="password" id="pwConfirm" autocomplete="new-password" minlength="8" required>' +
          '<label class="pw-show"><input type="checkbox" id="pwShow"> Show passwords</label>' +
          '<div id="pwError" class="pw-error" role="alert" style="display:none"></div>' +
          '<div class="pw-actions">' +
            '<button type="button" class="btn btn-secondary" id="pwCancel">Cancel</button>' +
            '<button type="submit" class="btn btn-primary" id="pwSave">Change password</button>' +
          '</div>' +
        '</form>' +
      '</div>'
    document.body.appendChild(overlay)

    const $ = function (id) { return document.getElementById(id) }
    const close = function () { overlay.remove(); document.removeEventListener('keydown', onKey) }
    const onKey = function (e) { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey)
    overlay.addEventListener('mousedown', function (e) { if (e.target === overlay) close() })
    overlay.querySelector('.pw-close').addEventListener('click', close)
    $('pwCancel').addEventListener('click', close)
    $('pwShow').addEventListener('change', function () {
      const type = this.checked ? 'text' : 'password'
      ;['pwCurrent', 'pwNew', 'pwConfirm'].forEach(function (id) { $(id).type = type })
    })
    $('pwCurrent').focus()

    $('pwForm').addEventListener('submit', async function (e) {
      e.preventDefault()
      const err = $('pwError')
      const showError = function (m) { err.textContent = m; err.style.display = 'block' }
      err.style.display = 'none'
      const cur = $('pwCurrent').value, next = $('pwNew').value, again = $('pwConfirm').value
      if (next !== again) { showError('The new passwords do not match.'); return }
      const btn = $('pwSave')
      btn.disabled = true
      const label = btn.textContent
      btn.textContent = 'Saving...'
      try {
        await window.salonAuth.changePassword(cur, next)
        close()
        toast('Password changed successfully!', 'success')
      } catch (ex) {
        showError(ex && ex.message ? window.salonAuth.friendlyError(ex) : 'Could not change the password.')
        btn.disabled = false
        btn.textContent = label
      }
    })
  }
  window.openPasswordDialog = openPasswordDialog

  // ---- Sidebar user card ----
  function addUserCard() {
    const nav = document.getElementById('mainNavbar') || document.querySelector('.navbar')
    if (!nav || nav.querySelector('.sidebar-user')) return
    let name = 'Salon Admin'
    const role = 'Admin'
    const initials = name.split(/\s+/).map(function (w) { return w[0] }).join('').slice(0, 2).toUpperCase()
    const card = document.createElement('div')
    card.className = 'sidebar-user'
    card.innerHTML = '<div class="avatar"></div><div class="who"><div class="name"></div><div class="role"></div></div>' +
      '<button type="button" class="pw-btn" title="Change password" aria-label="Change password"><i class="fas fa-key"></i></button>'
    card.querySelector('.avatar').textContent = initials
    card.querySelector('.name').textContent = name
    card.querySelector('.role').textContent = role
    card.querySelector('.pw-btn').addEventListener('click', openPasswordDialog)
    nav.appendChild(card)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addUserCard)
  else addUserCard()
})()

// Prefetch/prerender internal pages on hover so navbar clicks feel instant (Chrome/Edge; ignored elsewhere)
;(function () {
  if (!HTMLScriptElement.supports || !HTMLScriptElement.supports('speculationrules')) return
  const s = document.createElement('script')
  s.type = 'speculationrules'
  s.textContent = JSON.stringify({
    prerender: [{ where: { href_matches: '/*.html' }, eagerness: 'moderate' }]
  })
  document.head.appendChild(s)
})()

// Close the sidebar menu as soon as a page link is clicked (and when coming back via the Back button)
;(function () {
  function closeNav() {
    var nav = document.getElementById('mainNavbar') || document.querySelector('.navbar')
    if (!nav) return
    nav.classList.remove('show')
    if (window.matchMedia('(max-width: 1024px)').matches) nav.classList.add('hidden')
    var t = document.getElementById('mobileToggleBtn'); if (t) t.classList.remove('active')
    var o = document.getElementById('navbarOverlay'); if (o) o.classList.remove('active')
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.navbar a.nav-btn')
    if (!a) return
    var href = a.getAttribute('href') || ''
    if (href && href.charAt(0) !== '#') closeNav()
  })
  window.addEventListener('pageshow', function (e) { if (e.persisted) closeNav() })
})()

// Desktop sidebar: closes by itself and opens when the mouse touches the left edge.
// (Tablet & phone keep the menu button in the top bar.)
;(function () {
  var mq = window.matchMedia('(min-width: 1025px)')
  var timer = null
  function nav() { return document.getElementById('mainNavbar') || document.querySelector('.navbar') }
  function open() { clearTimeout(timer); document.body.classList.add('nav-open') }
  function close() { clearTimeout(timer); document.body.classList.remove('nav-open') }
  function later() { clearTimeout(timer); timer = setTimeout(close, 350) }
  function init() {
    var n = nav(); if (!n) return
    document.body.classList.add('nav-auto')
    var edge = document.createElement('div')
    edge.className = 'nav-edge'; edge.title = 'Menu'
    edge.innerHTML = '<span></span>'
    document.body.appendChild(edge)
    edge.addEventListener('mouseenter', function () { if (mq.matches) open() })
    edge.addEventListener('click', function () { if (mq.matches) open() })
    n.addEventListener('mouseenter', function () { if (mq.matches) open() })
    n.addEventListener('mouseleave', function () { if (mq.matches) later() })
    n.addEventListener('click', function (e) { if (mq.matches && e.target.closest('a.nav-btn')) close() })
    // Touch: tap outside the open menu closes it; swipe right from the left edge opens it
    document.addEventListener('touchstart', function (e) {
      if (!mq.matches) return
      var t = e.touches[0]
      if (document.body.classList.contains('nav-open')) { if (!n.contains(e.target)) close() }
      else if (t.clientX < 24) { document.body._navSwipe = t.clientX }
    }, { passive: true })
    document.addEventListener('touchmove', function (e) {
      if (document.body._navSwipe == null) return
      if (e.touches[0].clientX - document.body._navSwipe > 40) { document.body._navSwipe = null; open() }
    }, { passive: true })
    document.addEventListener('touchend', function () { document.body._navSwipe = null }, { passive: true })
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init)
  else init()
})()