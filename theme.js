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
