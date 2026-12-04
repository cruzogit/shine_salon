// Shared category manager (add / rename / delete) for Expenses, Services and Products.
// Categories are stored in the "categories" table as { kind, name }.
// Categories already used on records still show up even if they were never stored.
(function () {
  const store = {}   // kind -> [{ id, name }]

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
  }
  function toast(m, t) { if (typeof window.showToast === 'function') window.showToast(m, t || 'info') }
  function col() { return window.salonDb.collection('categories') }

  // Load the stored categories of one kind. First time ever: seed with the defaults.
  async function load(kind, defaults) {
    try {
      const snap = await window.salonDb.collection('categories').where('kind', '==', kind).get()
      let list = snap.docs.map(d => ({ id: d.id, name: String((d.data() || {}).name || '').trim() })).filter(c => c.name)
      if (!list.length && defaults && defaults.length) {
        for (const name of defaults) {
          const ref = await col().add({ kind: kind, name: name, createdAt: new Date().toISOString() })
          list.push({ id: ref.id, name: name })
        }
      }
      store[kind] = list
    } catch (e) {
      console.error('Could not load categories', e)
      store[kind] = store[kind] || (defaults || []).map(n => ({ id: null, name: n }))
    }
    return names(kind)
  }

  function names(kind) { return (store[kind] || []).map(c => c.name) }

  // opts: { kind, title, used: () => [names used by records], count: (name) => number,
  //         rename: async (old, new) => void (update records), remove: async (name) => void, onChange: () => void }
  function open(opts) {
    const kind = opts.kind
    if (document.getElementById('catModal')) return
    const modal = document.createElement('div')
    modal.className = 'modal'
    modal.id = 'catModal'
    modal.style.display = 'flex'
    document.body.appendChild(modal)

    function all() {
      const set = new Set(names(kind))
      ;(opts.used() || []).forEach(n => { if (n) set.add(n) })
      return [...set].sort((a, b) => a.localeCompare(b))
    }
    function draw() {
      const rows = all().map(n => {
        const c = opts.count(n)
        return '<div class="cat-row" data-name="' + esc(n) + '">' +
          '<span class="cat-name">' + esc(n) + '</span>' +
          '<span class="cat-count">' + c + ' ' + (c === 1 ? 'item' : 'items') + '</span>' +
          '<button type="button" class="cat-btn" data-act="edit" title="Rename"><i class="fas fa-pen"></i></button>' +
          '<button type="button" class="cat-btn cat-del" data-act="del" title="Delete"><i class="fas fa-trash"></i></button></div>'
      }).join('')
      modal.innerHTML =
        '<div class="modal-content" style="max-width:480px;">' +
          '<div class="modal-header"><h2>' + esc(opts.title || 'Manage categories') + '</h2>' +
          '<button class="modal-close" id="catClose">&times;</button></div>' +
          '<div class="modal-body">' +
            '<div class="cat-add"><input type="text" id="catNew" placeholder="New category name" maxlength="40">' +
            '<button type="button" class="btn btn-success" id="catAddBtn"><i class="fas fa-plus"></i> Add</button></div>' +
            '<div class="cat-list">' + (rows || '<div style="padding:14px;color:#64748b;">No categories yet.</div>') + '</div>' +
          '</div>' +
          '<div class="modal-footer"><button class="btn btn-secondary" id="catDone">Done</button></div>' +
        '</div>'
      modal.querySelector('#catClose').onclick = close
      modal.querySelector('#catDone').onclick = close
      modal.querySelector('#catAddBtn').onclick = add
      modal.querySelector('#catNew').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add() } })
      modal.querySelectorAll('.cat-btn').forEach(b => b.onclick = () => {
        const name = b.closest('.cat-row').getAttribute('data-name')
        if (b.getAttribute('data-act') === 'edit') startEdit(b.closest('.cat-row'), name)
        else del(name)
      })
    }
    function close() {
      modal.remove()
      if (opts.onChange) opts.onChange()
    }
    function exists(name, except) {
      return all().some(n => n.toLowerCase() === name.toLowerCase() && n !== except)
    }
    async function add() {
      const input = modal.querySelector('#catNew')
      const name = input.value.trim()
      if (!name) { toast('Type a category name', 'error'); return }
      if (exists(name)) { toast('That category already exists', 'error'); return }
      try {
        const ref = await col().add({ kind: kind, name: name, createdAt: new Date().toISOString() })
        ;(store[kind] = store[kind] || []).push({ id: ref.id, name: name })
        toast('Category added', 'success')
        draw()
        modal.querySelector('#catNew').focus()
      } catch (e) { toast('Could not add: ' + e.message, 'error') }
    }
    function startEdit(row, oldName) {
      row.innerHTML = '<input type="text" class="cat-edit" value="' + esc(oldName) + '" maxlength="40">' +
        '<button type="button" class="cat-btn cat-ok" title="Save"><i class="fas fa-check"></i></button>' +
        '<button type="button" class="cat-btn" title="Cancel"><i class="fas fa-times"></i></button>'
      const inp = row.querySelector('.cat-edit')
      inp.focus(); inp.select()
      const save = () => rename(oldName, inp.value.trim())
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save() } else if (e.key === 'Escape') draw() })
      row.querySelector('.cat-ok').onclick = save
      row.querySelectorAll('.cat-btn')[1].onclick = draw
    }
    async function rename(oldName, newName) {
      if (!newName) { toast('Type a category name', 'error'); return }
      if (newName === oldName) { draw(); return }
      const merging = exists(newName, oldName)
      if (merging && !confirm('"' + newName + '" already exists. Merge "' + oldName + '" into it?')) return
      try {
        await opts.rename(oldName, newName)   // update the records that use it
        const list = (store[kind] = store[kind] || [])
        const mine = list.find(c => c.name === oldName)
        const target = list.find(c => c.name.toLowerCase() === newName.toLowerCase())
        if (mine && !target) {
          await col().doc(mine.id).update({ name: newName })
          mine.name = newName
        } else if (mine && target) {
          await col().doc(mine.id).delete()
          store[kind] = list.filter(c => c !== mine)
        } else if (!target) {
          const ref = await col().add({ kind: kind, name: newName, createdAt: new Date().toISOString() })
          list.push({ id: ref.id, name: newName })
        }
        toast('Category updated', 'success')
        draw()
      } catch (e) { toast('Could not rename: ' + e.message, 'error') }
    }
    async function del(name) {
      const c = opts.count(name)
      const msg = c ? 'Delete "' + name + '"? ' + c + ' item(s) will become Uncategorized.' : 'Delete "' + name + '"?'
      if (!confirm(msg)) return
      try {
        if (c) await opts.remove(name)
        const list = store[kind] || []
        const mine = list.find(x => x.name === name)
        if (mine) { await col().doc(mine.id).delete(); store[kind] = list.filter(x => x !== mine) }
        toast('Category deleted', 'success')
        draw()
      } catch (e) { toast('Could not delete: ' + e.message + ' (only the admin can delete)', 'error') }
    }
    draw()
    modal.querySelector('#catNew').focus()
  }

  // Update many records one after another in small batches
  async function bulkUpdate(tableName, docs, fields) {
    for (let i = 0; i < docs.length; i += 10) {
      await Promise.all(docs.slice(i, i + 10).map(d => window.salonDb.collection(tableName).doc(d.id).update(fields(d))))
    }
  }

  window.CategoryManager = { load: load, names: names, open: open, bulkUpdate: bulkUpdate }
})()
