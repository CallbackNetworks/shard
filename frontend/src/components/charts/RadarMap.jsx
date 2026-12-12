import { useEffect, useMemo, useRef, useState } from 'react'
import { countOverdue } from '../../utils/overdue'
import { footprint, RECENCY_DAYS } from './ContourMap'

const MONO = "'JetBrains Mono', 'SFMono-Regular', ui-monospace, Menlo, Consolas, monospace"

// Reflectivity, light to heavy. The ends keep the page's own meanings (ADR-0088): the
// lightest echo is the green of done work, the core of a cell with overdue work is the
// red of late.
export const BANDS = [
  { fill: '#1f6f5c', label: 'nearly all done' },
  { fill: '#3fb37f', label: 'some left' },
  { fill: '#d6c94a', label: 'half open' },
  { fill: '#f0902f', label: 'mostly open' },
  { fill: '#f0465a', label: 'overdue' },
]

function hash(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

/**
 * Each project as a weather cell. How much ground it covers is how much work it holds;
 * how heavy the echo gets toward its core is how much of that work is still open, and
 * a core in the heaviest band means some of it is overdue. A finished project is a
 * light patch — it is still there, it is just clear weather.
 */
export function scopeOf(W, H) {
  const R = Math.min(H * 0.45, W * 0.34)
  return { cx: W * 0.58, cy: H * 0.5, R }
}

export function cellsOf(projects, W, H) {
  const { cx, cy, R } = scopeOf(W, H)
  const golden = Math.PI * (3 - Math.sqrt(5))
  const cells = projects.filter(p => p.tasks.length > 0)
    .sort((a, b) => b.tasks.length - a.tasks.length || a.name.localeCompare(b.name))
    .map((p, i) => {
      const done = p.tasks.filter(t => t.status === 'done').length
      const open = p.tasks.length - done
      const late = countOverdue(p.tasks)
      // Range is time: a project that moved today sits at the centre of the scope, one
      // that has been still for the whole window sits on the outer ring.
      const idle = Math.min(p.lastActive ?? RECENCY_DAYS, RECENCY_DAYS) / RECENCY_DAYS
      const range = (0.12 + 0.76 * idle) * R
      const bearing = i * golden - Math.PI / 2
      return {
        ...p,
        open,
        late,
        progress: done / p.tasks.length,
        sigma: Math.min(R * 0.36, footprint(p.tasks.length) * 0.8),
        // 1 (all done) up to 4 (all open); overdue work lifts the core into the last band.
        peak: late > 0 ? 5 : 1 + (open / p.tasks.length) * 3,
        x: cx + Math.cos(bearing) * range,
        y: cy + Math.sin(bearing) * range * 0.86,
      }
    })
  // Cells that land on each other are eased apart, so each can be read and pointed at.
  for (let pass = 0; pass < 60; pass += 1) {
    for (let a = 0; a < cells.length; a += 1) {
      for (let b = a + 1; b < cells.length; b += 1) {
        const A = cells[a], B = cells[b]
        const dx = B.x - A.x, dy = B.y - A.y
        const d = Math.hypot(dx, dy) || 0.01
        const min = (A.sigma + B.sigma) * 1.05
        if (d >= min) continue
        const push = (min - d) / 2
        A.x -= (dx / d) * push; A.y -= (dy / d) * push
        B.x += (dx / d) * push; B.y += (dy / d) * push
      }
    }
  }
  return cells
}

export function valueAt(cells, x, y) {
  let top = 0
  for (const c of cells) {
    // A ragged edge: the distance is stretched by a slow noise, so no cell is a disc.
    const d = Math.hypot(x - c.x, y - c.y) * (0.78 + 0.5 * noise(x / 38 + c.x, y / 38 - c.y))
    const v = (c.peak + 0.6) * Math.exp(-((d / (c.sigma * 1.25)) ** 1.7))
    if (v > top) top = v
  }
  return top
}

export function levelAt(cells, x, y) {
  const top = valueAt(cells, x, y)
  return top < 0.75 ? 0 : Math.min(BANDS.length, Math.floor(top))
}

export default function RadarMap({ look = 'soft', projects, width = 960, height = 560, onOpen, actions = null, caption = null, extraViews = [], emptyLabel = 'Nothing on the radar yet' }) {
  const W = width, H = height
  const ref = useRef(null)
  const [view, setView] = useState('radar')
  const [keyOpen, setKeyOpen] = useState(false)
  const cells = useMemo(() => cellsOf(projects, W, H), [projects, W, H])
  const extra = extraViews.find(v => v.key === view)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext?.('2d')
    if (!ctx) return
    const scale = 2
    canvas.width = W * scale; canvas.height = H * scale
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.clearRect(0, 0, W, H)
    if (look === 'soft') {
      // Weather radar as it is printed: fine returns, translucent, each band a little
      // stronger than the one around it, softened so the steps read as a gradient.
      // Drawn sharp on a scratch canvas and blurred once on the way across: a filter
      // set on the visible context is applied to every one of thousands of fills.
      const scratch = document.createElement('canvas')
      scratch.width = W; scratch.height = H
      const sx = scratch.getContext('2d')
      const step = 3
      for (let y = 0; y < H; y += step) {
        for (let x = 0; x < W; x += step) {
          const v = valueAt(cells, x, y)
          if (v < 0.75) continue
          const level = Math.max(1, Math.min(BANDS.length, Math.floor(v)))
          sx.globalAlpha = Math.min(0.9, 0.16 + 0.15 * v) * (0.7 + 0.3 * hash(x, y))
          sx.fillStyle = BANDS[level - 1].fill
          sx.fillRect(x, y, step, step)
        }
      }
      ctx.filter = 'blur(1.4px)'
      ctx.drawImage(scratch, 0, 0, W, H)
      ctx.filter = 'none'
    } else if (look === 'scope') {
      // A phosphor scope: one colour, the echo drawn as a scatter of returns whose
      // density is its strength. The page's signal amber, nothing else.
      const step = 3
      for (let y = 0; y < H; y += step) {
        for (let x = 0; x < W; x += step) {
          const v = valueAt(cells, x, y)
          if (v < 0.6) continue
          const p = Math.min(1, (v - 0.6) / 4.2)
          if (hash(x * 1.3, y * 0.7) > 0.12 + 0.88 * p) continue
          ctx.globalAlpha = 0.35 + 0.65 * p
          ctx.fillStyle = v >= 5 ? '#f0465a' : '#ffb224'
          ctx.fillRect(x, y, 1.6, 1.6)
        }
      }
    } else {
      // Isolines of reflectivity: the band edges drawn as thin lines, coloured by the
      // stronger side — the terrain's line language with the radar's colour.
      const step = 2
      const cols = Math.ceil(W / step) + 1, rows = Math.ceil(H / step) + 1
      const grid = new Uint8Array(cols * rows)
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) grid[j * cols + i] = levelAt(cells, i * step, j * step)
      ctx.lineWidth = 1
      for (let j = 0; j < rows - 1; j++) {
        for (let i = 0; i < cols - 1; i++) {
          const g = grid[j * cols + i]
          const r = grid[j * cols + i + 1], d = grid[(j + 1) * cols + i]
          if (g) { ctx.globalAlpha = 0.05 + 0.03 * g; ctx.fillStyle = BANDS[g - 1].fill; ctx.fillRect(i * step, j * step, step, step) }
          if (g !== r) { const k = Math.max(g, r); ctx.globalAlpha = 0.85; ctx.fillStyle = BANDS[k - 1].fill; ctx.fillRect(i * step + step - 0.5, j * step, 1, step) }
          if (g !== d) { const k = Math.max(g, d); ctx.globalAlpha = 0.85; ctx.fillStyle = BANDS[k - 1].fill; ctx.fillRect(i * step, j * step + step - 0.5, step, 1) }
        }
      }
    }
    ctx.globalAlpha = 1
  }, [cells, W, H, view, look])

  const { cx, cy, R } = scopeOf(W, H)
  // Three rings, a month apart: how long since a project last moved.
  const rings = [1 / 3, 2 / 3, 1].map(f => (0.12 + 0.76 * f) * R)
  const far = R * 1.08

  return (
    <div style={{ position: 'relative' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 2, marginBottom: 4, paddingRight: 28 }}>
        {actions && <div style={{ marginRight: 12 }}>{actions}</div>}
        {[['radar', 'Radar'], ...extraViews.map(v => [v.key, v.label])].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            aria-pressed={view === key}
            style={{
              padding: '3px 9px', fontSize: 10, fontWeight: 800, textTransform: 'uppercase', cursor: 'pointer',
              border: '1px solid var(--kt-line)',
              background: view === key ? 'rgba(var(--kt-ink-rgb), 0.14)' : 'transparent',
              color: view === key ? 'var(--kt-ink)' : 'var(--kt-muted)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {extra ? extra.render() : cells.length === 0 ? (
        <div style={{ padding: '80px 0', color: 'var(--kt-muted)', textAlign: 'center' }}>{emptyLabel}</div>
      ) : (
        <div style={{ position: 'relative' }}>
          <canvas ref={ref} style={{ display: 'block', width: '100%', aspectRatio: `${W} / ${H}` }} aria-hidden="true" />
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            role="img"
            aria-label={cells.map(c => `${c.name}: ${c.open} open of ${c.tasks.length} tasks${c.late ? `, ${c.late} overdue` : ''}`).join('; ')}
            style={{ position: 'absolute', inset: 0, display: 'block', overflow: 'visible' }}
          >
            {/* The scope: range rings and a cross, drawn under the readouts. */}
            <g fill="none" stroke="rgba(var(--kt-ink-rgb), 0.13)" strokeWidth="1">
              {rings.map(r => <ellipse key={r} cx={cx} cy={cy} rx={r} ry={r * 0.86} />)}
              <line x1={cx - far} y1={cy} x2={cx + far} y2={cy} />
              <line x1={cx} y1={cy - far * 0.86} x2={cx} y2={cy + far * 0.86} />
            </g>
            <g fontFamily={MONO} fontSize={9} letterSpacing={1} fill="rgba(var(--kt-ink-rgb), 0.5)">
              <text x={cx + 5} y={cy - 5}>NOW</text>
              {rings.map((r, i) => (
                <text key={r} x={cx + r + 5} y={cy - 5}>{i === 2 ? `${RECENCY_DAYS}D+` : `${Math.round(((i + 1) * RECENCY_DAYS) / 3)}D`}</text>
              ))}
            </g>
            {/* The sweep. */}
            <g className="kt-radar-sweep" style={{ transformOrigin: `${cx}px ${cy}px` }}>
              <path d={`M${cx},${cy} L${cx + far},${cy} A${far},${far} 0 0 0 ${cx + far * Math.cos(-0.5)},${cy + far * Math.sin(-0.5)} Z`} fill="var(--share-signal, #ffb224)" opacity="0.06" />
              <line x1={cx} y1={cy} x2={cx + far} y2={cy} stroke="var(--share-signal, #ffb224)" strokeWidth="1" opacity="0.55" />
            </g>

            {cells.map(c => {
              const name = (c.name.length > 24 ? `${c.name.slice(0, 23)}…` : c.name).toUpperCase()
              const data = `${String(c.open).padStart(2, '0')}/${String(c.tasks.length).padStart(2, '0')} OPEN · ${Math.round(c.progress * 100)}% DONE${c.late ? ` · ${c.late} LATE` : ''}`
              const left = c.x + Math.max(name.length * 7.6, data.length * 6.1) + 30 > W - 4 && c.x > W - c.x
              const dir = left ? -1 : 1
              const lx = c.x + (c.sigma * 0.9 + 14) * dir, ly = c.y - c.sigma * 0.7
              const halo = { paintOrder: 'stroke', stroke: 'var(--kt-bg, #070b10)', strokeWidth: 3 }
              return (
                <g
                  key={c.id}
                  fontFamily={MONO}
                  data-ask={`project:${c.name}`}
                  style={{ cursor: onOpen ? 'pointer' : 'default' }}
                  onClick={() => onOpen?.(c.id)}
                >
                  <circle cx={c.x} cy={c.y} r={c.sigma * 1.1} fill="transparent" />
                  <line x1={c.x} y1={c.y} x2={lx - 4 * dir} y2={ly + 4} stroke="var(--kt-ink)" strokeOpacity="0.6" strokeWidth="1" />
                  <circle cx={c.x} cy={c.y} r="3" fill="none" stroke="var(--kt-ink)" strokeWidth="1.2" />
                  <text x={lx} y={ly} textAnchor={left ? 'end' : 'start'} fontSize={12} fontWeight={700} letterSpacing={0.6} fill="var(--kt-ink)" style={halo}>{name}</text>
                  <text x={lx} y={ly + 14} textAnchor={left ? 'end' : 'start'} fontSize={10} fill="var(--kt-ink)" fillOpacity={0.72} style={halo}>{data}</text>
                </g>
              )
            })}
          </svg>
        </div>
      )}

      <div className={`kt-terrain-key${keyOpen ? ' is-open' : ''}`}>
        <button type="button" className="kt-terrain-key-toggle" aria-expanded={keyOpen} aria-label="How to read this map" onClick={() => setKeyOpen(o => !o)}>?</button>
        <div className="kt-terrain-key-pop">
          {caption && <span>{caption}</span>}
          {BANDS.map(b => (
            <span key={b.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <i style={{ width: 10, height: 10, background: b.fill, display: 'inline-block' }} />{b.label}
            </span>
          ))}
          {onOpen && <span>click a cell to open that project</span>}
        </div>
      </div>
    </div>
  )
}
