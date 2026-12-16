import { runFlow } from './windFlow'

// Owns the streamline canvas once the page hands it over, so a step costs the page
// nothing: the page only says what to draw, and whether it is on screen.
const schedule = typeof requestAnimationFrame === 'function'
  ? { next: f => requestAnimationFrame(f), cancel: h => cancelAnimationFrame(h) }
  : { next: f => setTimeout(() => f(performance.now()), 16), cancel: h => clearTimeout(h) }

let canvas = null, ctx = null, run = null, seen = true

self.onmessage = ({ data }) => {
  if (data.type === 'canvas') { canvas = data.canvas; ctx = canvas.getContext('2d') }
  else if (data.type === 'draw') {
    run?.stop()
    run = runFlow(canvas, ctx, data.opts, schedule)
    if (!seen) run.pause()
  } else if (data.type === 'stop') { run?.stop(); run = null }
  else if (data.type === 'seen') { seen = data.seen; if (seen) run?.resume(); else run?.pause() }
}
