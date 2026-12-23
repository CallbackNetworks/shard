import { GRID, light, raise } from './terrain'

// Raising the ground takes seconds and lighting it takes under one, so the raised
// ground is what gets kept: a second visit on the same day skips straight to light.
const DB = 'shard-land'
const KEEP = 12

const open = () => new Promise((resolve, reject) => {
  const req = indexedDB.open(DB, 1)
  req.onupgradeneeded = () => req.result.createObjectStore('ground')
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})
const run = (db, mode, fn) => new Promise((resolve, reject) => {
  const req = fn(db.transaction('ground', mode).objectStore('ground'))
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})

async function ground(key, rows) {
  let db = null
  try {
    db = await open()
    const hit = await run(db, 'readonly', s => s.get(key))
    if (hit?.length === GRID.W * GRID.H) return Float32Array.from(hit, v => v / 65535 * 2.4 - 0.1)
  } catch { /* storage is a convenience: without it the ground is simply raised again */ }
  const h = raise(rows)
  try {
    const keys = await run(db, 'readonly', s => s.getAllKeys())
    if (keys.length >= KEEP) await run(db, 'readwrite', s => s.clear())
    await run(db, 'readwrite', s => s.put(Uint16Array.from(h, v => Math.max(0, Math.min(65535, Math.round((v + 0.1) / 2.4 * 65535)))), key))
  } catch { /* as above */ }
  return h
}

// Said once the script is here. Whoever started this worker may stop it at any time
// after that; stopping it sooner leaves the request for this file open for ever.
self.postMessage('up')

self.onmessage = async ({ data: { key, rows } }) => {
  const [a, b] = light(await ground(key, rows))
  self.postMessage([a, b], [a.buffer, b.buffer])
}
