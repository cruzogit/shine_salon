// Adds the signed-in user card to the bottom of the sidebar (visual only).
(function () {
  function addUserCard() {
    const nav = document.getElementById('mainNavbar') || document.querySelector('.navbar')
    if (!nav || nav.querySelector('.sidebar-user')) return
    let name = 'Salon Admin'
    let role = 'Admin'
    try {
      const s = JSON.parse(sessionStorage.getItem('userSession') || 'null')
      if (s && s.username && s.username !== 'admin') name = s.username
    } catch (_) {}
    const initials = name.split(/\s+/).map(function (w) { return w[0] }).join('').slice(0, 2).toUpperCase()
    const card = document.createElement('div')
    card.className = 'sidebar-user'
    card.innerHTML = '<div class="avatar"></div><div><div class="name"></div><div class="role"></div></div>'
    card.querySelector('.avatar').textContent = initials
    card.querySelector('.name').textContent = name
    card.querySelector('.role').textContent = role
    nav.appendChild(card)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addUserCard)
  else addUserCard()
})()
