// The streamlines' motion, kept free of the DOM so the same code runs in a worker
// (where it cannot hold up the page) or, where a canvas cannot be handed to one, inline.

export function hash(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}

// Bilinear lookup into a velocity grid, as built by `windField`.
export function gridAt({ vx, vy, cols, rows, G }) {
  return (x, y) => {
    const fx = Math.max(1, Math.min(cols - 2.001, x / G + 1)), fy = Math.max(1, Math.min(rows - 2.001, y / G + 1))
    const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j
    const k = j * cols + i
    const lerp = a => (a[k] * (1 - tx) + a[k + 1] * tx) * (1 - ty) + (a[k + cols] * (1 - tx) + a[k + cols + 1] * tx) * ty
    return [lerp(vx), lerp(vy)]
  }
}

export function fadeAt({ a, w, h, S }) {
  return (x, y) => a[Math.min(h - 1, Math.max(0, Math.round(y / S))) * w + Math.min(w - 1, Math.max(0, Math.round(x / S)))]
}

// Particles carried by the flow, each leaving a short fading trail. Returns one step.
export function flowStepper(ctx, { field, fade, W, H, focus }) {
  const at = gridAt(field)
  const fadeOf = fade ? fadeAt(fade) : null
  // Denser for a larger area, but capped: every one is drawn on every step. A bled map
  // spends most of them on the frame, where the eye is.
  const N = focus ? 4500 : Math.min(4000, Math.round(2400 * (W * H) / (960 * 560)))
  const seed = i => {
    const inFocus = focus && hash(i, 2.9) < 0.6
    return inFocus
      ? [focus.x + hash(i, 1.7) * focus.w, focus.y + hash(i, 9.1) * focus.h, Math.floor(hash(i, 4.3) * 60)]
      : [hash(i, 1.7) * W, hash(i, 9.1) * H, Math.floor(hash(i, 4.3) * 60)]
  }
  const ps = Array.from({ length: N }, (_, i) => seed(i))
  const BANDS = fadeOf ? 8 : 1
  const bands = Array.from({ length: BANDS }, () => [])
  return () => {
    ctx.globalCompositeOperation = 'destination-in'
    ctx.fillStyle = 'rgba(0,0,0,0.955)'
    ctx.fillRect(0, 0, W, H)
    ctx.globalCompositeOperation = 'source-over'
    ctx.lineWidth = 0.7
    // The fade is applied per line, in a few bands of opacity, one path each.
    for (const b of bands) b.length = 0
    for (let i = 0; i < N; i++) {
      const p = ps[i]
      const [vx, vy] = at(p[0], p[1])
      const nx = p[0] + vx * 1.4, ny = p[1] + vy * 1.4
      const f = fadeOf ? fadeOf(p[0], p[1]) : 1
      if (f > 0.03) bands[Math.min(BANDS - 1, Math.floor(f * BANDS))].push(p[0], p[1], nx, ny)
      p[0] = nx; p[1] = ny; p[2] += 1
      if (p[2] > 120 || nx < 0 || ny < 0 || nx > W || ny > H) {
        const n = seed(i * 7 + p[2]); p[0] = n[0]; p[1] = n[1]; p[2] = 0
      }
    }
    for (let k = 0; k < BANDS; k++) {
      const q = bands[k]
      if (!q.length) continue
      ctx.strokeStyle = `rgba(236, 244, 252, ${(0.5 * (k + 0.5)) / BANDS})`
      ctx.beginPath()
      for (let j = 0; j < q.length; j += 4) { ctx.moveTo(q[j], q[j + 1]); ctx.lineTo(q[j + 2], q[j + 3]) }
      ctx.stroke()
    }
  }
}

// Sizes the canvas, warms the trails up, and runs at most thirty steps a second until
// stopped; `still` draws a settled frame and never moves.
export function runFlow(canvas, ctx, opts, schedule) {
  const { W, H, k, still } = opts
  canvas.width = Math.round(W * k); canvas.height = Math.round(H * k)
  ctx.setTransform(k, 0, 0, k, 0, 0)
  const step = flowStepper(ctx, opts)
  if (still) { for (let n = 0; n < 40; n++) step(); return { pause() {}, resume() {}, stop() {} } }
  for (let n = 0; n < 30; n++) step()
  let handle = null, last = 0, live = true
  const loop = t => { if (t - last >= 33) { last = t; step() } handle = schedule.next(loop) }
  handle = schedule.next(loop)
  return {
    pause() { if (live) { live = false; schedule.cancel(handle) } },
    resume() { if (!live) { live = true; handle = schedule.next(loop) } },
    stop() { live = false; schedule.cancel(handle) },
  }
}
