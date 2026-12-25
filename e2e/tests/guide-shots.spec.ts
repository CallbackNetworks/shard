import { test, expect, Page } from '@playwright/test'
import { mkdirSync, copyFileSync, existsSync, chownSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The in-app guide's pictures, captured from the running app (ADR-0148).
 *
 * `docs/screenshots/` was hand-captured once and then diverged from the product it
 * documents — two layout ADRs later, images described a UI nobody could still see.
 * The fix is not "recapture more carefully" but "capture from the app, on demand":
 * this spec is the source of every tutorial image, so a picture is never older than
 * the run that made it.
 *
 * Both destinations are written in one pass because the two copies cannot be the
 * same file: `Dockerfile.prod`'s build context is `./frontend`, so an image under
 * `docs/` is unreachable from the SPA build no matter how it is referenced. The app
 * serves its own copy out of `public/guide`; the repo docs keep theirs.
 *
 * Not part of the CI check suite. It writes into the working tree and needs a
 * populated database to produce anything worth looking at — `scripts/screenshots.sh`
 * seeds, runs it and reports what changed.
 */

const API = process.env.API_URL || 'http://localhost:8000'
const GUIDE_DIR = process.env.GUIDE_SHOT_DIR || '/out/guide'
const DOCS_DIR = process.env.DOCS_SHOT_DIR || '/out/docs'
// This container runs as root and the destinations are bind mounts, so every PNG
// lands owned by root in the host's working tree — unstageable without a second
// privileged command, which is the ownership trap ADR-0138/0139 hit at a larger
// scale. The caller passes its own uid and the file is handed over as it is written.
const SHOT_UID = Number(process.env.SHOT_UID || 0)
const SHOT_GID = Number(process.env.SHOT_GID || 0)

// The guide is written against the dark theme with the rail expanded, which is what
// a new install looks like. A viewport wide enough for the two-column command layout
// but not so wide the screenshots become unreadable when scaled into a page column.
test.use({
  viewport: { width: 1440, height: 960 },
  colorScheme: 'dark',
  // 1x, not retina. These images ship inside the SPA build and are drawn at roughly
  // half the capture width in a guide column, so 2x bought nothing visible and cost
  // ~2.5MB per file — 60MB of screenshots in a frontend image.
  deviceScaleFactor: 1,
})

// Each of these tests walks a handful of pages, and every page waits for the routed
// content to actually render. The suite default of 30s is sized for a single
// assertion and cut the last capture off mid-run — a failure that looks like a
// broken page and is really a stopwatch.
test.setTimeout(180000)

for (const dir of [GUIDE_DIR, DOCS_DIR]) mkdirSync(dir, { recursive: true })

/** Capture once, land in both destinations. */
async function shoot(page: Page, name: string, opts: { full?: boolean } = {}) {
  const file = join(GUIDE_DIR, `${name}.png`)
  await page.screenshot({ path: file, fullPage: opts.full ?? false, animations: 'disabled' })
  expect(existsSync(file), `${name}.png was not written — the output mount is missing`).toBe(true)
  const docsFile = join(DOCS_DIR, `${name}.png`)
  copyFileSync(file, docsFile)
  if (SHOT_UID) for (const f of [file, docsFile]) chownSync(f, SHOT_UID, SHOT_GID)
}

/**
 * Arrive at a page and wait for it to have actually rendered.
 *
 * `networkidle` alone is not enough and the dashboard spec says why: the shell
 * renders, the routed page does not, and every assertion about "the page loaded"
 * still holds. A screenshot taken in that state is a picture of an empty column,
 * and it is a picture that never fails — which is the whole failure mode this file
 * exists to avoid.
 */
async function open(page: Page, path: string, { scene = false } = {}) {
  await page.goto(path)
  await page.waitForLoadState('networkidle')
  // A page that opens on a picture mounts it only once its data is in. Without this the
  // check below finds no scene yet, takes that for a page that has none, and the
  // Overview was photographed as an empty column for three releases.
  if (scene) await page.waitForSelector('[data-scene-root]', { timeout: 60000 })
  const shell = page.locator('.kt-route-shell')
  await expect(shell).toBeVisible({ timeout: 15000 })
  await expect
    .poll(async () => (await shell.innerText()).trim().length, {
      message: `${path} rendered the app shell but no content`,
      timeout: 15000,
    })
    .toBeGreaterThan(50)
  // The land under the Overview and a project takes seconds to rise and says when it is
  // done (ADR-0176). Without this the guide shipped a picture of an empty sky.
  await page.waitForFunction(() => {
    const scene = document.querySelector('[data-scene-root]')
    return !scene || !scene.querySelector('canvas') || !!scene.querySelector('[data-settled="1"]')
  }, undefined, { timeout: 120000 })
  // Entrance animations are staggered per card; a shot mid-stagger shows half the
  // page at partial opacity (ADR-0133 is the same mechanism from the other side).
  await page.waitForTimeout(700)
}

test.describe('guide screenshots', () => {
  test.describe.configure({ mode: 'serial' })

  let projectId: string
  let taskIds: string[] = []
  let keyId = ''
  let goalId = ''

  test.beforeAll(async ({ request }) => {
    // The pictures are only worth taking against work that looks like work. A shot
    // of an empty board teaches nothing, and an empty board is exactly what a fresh
    // CI database produces.
    const project = await request.post(`${API}/api/nodes`, {
      data: { type: 'project', title: 'Guide Tour', description: 'The project the tutorial walks through' },
    })
    projectId = (await project.json()).id
    const now = Date.now()
    const seeds = [
      { title: 'Draft the launch note', status: 'done', priority: 'medium' },
      { title: 'Wire the export endpoint', status: 'in_progress', priority: 'high' },
      { title: 'Review the migration', status: 'todo', priority: 'high', due_date: new Date(now + 2 * 86400000).toISOString() },
      { title: 'Chase the missing invoice', status: 'todo', priority: 'low', due_date: new Date(now - 86400000).toISOString() },
      { title: 'Schedule the retro', status: 'todo', priority: 'medium' },
      // Enough that slipped to raise a mountain worth photographing.
      { title: 'Rotate the staging keys', status: 'todo', priority: 'high', due_date: new Date(now - 34 * 86400000).toISOString() },
      { title: 'Answer the security review', status: 'in_progress', priority: 'high', due_date: new Date(now - 31 * 86400000).toISOString() },
      { title: 'Trim the image size', status: 'todo', priority: 'medium', due_date: new Date(now - 29 * 86400000).toISOString() },
      { title: 'Replace the flaky upload test', status: 'failed', priority: 'medium', due_date: new Date(now - 27 * 86400000).toISOString() },
      { title: 'Document the retry policy', status: 'todo', priority: 'low', due_date: new Date(now - 24 * 86400000).toISOString() },
      { title: 'Agree the support rota', status: 'todo', priority: 'medium', due_date: new Date(now - 20 * 86400000).toISOString() },
      // The agents below finish or fail three of the late ones. Below six late and open
      // the land falls back to creation dates, which are all today, and nothing rises:
      // these keep the mountain standing. Added at the end so the indices above hold.
      { title: 'Renew the signing certificate', status: 'todo', priority: 'high', due_date: new Date(now - 40 * 86400000).toISOString() },
      { title: 'Close the audit findings', status: 'todo', priority: 'medium', due_date: new Date(now - 37 * 86400000).toISOString() },
      { title: 'Update the on-call runbook', status: 'todo', priority: 'low', due_date: new Date(now - 26 * 86400000).toISOString() },
      { title: 'Archive the old exports', status: 'todo', priority: 'low', due_date: new Date(now - 22 * 86400000).toISOString() },
    ]
    for (const seed of seeds) {
      const res = await request.post(`${API}/api/nodes`, { data: { type: 'task', container_id: projectId, ...seed } })
      taskIds.push((await res.json()).id)
    }

    // A cycle with tasks in it. The first capture of the Cycles tab was a picture of
    // "No cycles yet" filed under a chapter explaining burndown and velocity — an
    // empty screen photographs perfectly and teaches nothing, which is the failure
    // this file's own header warns about.
    const cycle = await request.post(`${API}/api/nodes`, {
      data: {
        type: 'cycle',
        container_id: projectId,
        title: 'Sprint 14',
        start_date: new Date(now - 6 * 86400000).toISOString(),
        due_date: new Date(now + 8 * 86400000).toISOString(),
        status: 'active',
      },
    })
    if (cycle.ok()) {
      const cycleId = (await cycle.json()).id
      for (const taskId of taskIds.slice(0, 3)) {
        await request.post(`${API}/api/projects/${projectId}/cycles/${cycleId}/tasks/${taskId}`)
      }
    }
  })

  // The Goals page asks whether a goal will land (ADR-0181), which needs a goal with work
  // in it and a date to hold it against. It keeps score from the project seeded above.
  test.beforeAll(async ({ request }) => {
    const goal = await request.post(`${API}/api/nodes`, {
      data: { type: 'goal', title: 'Close the security review', status: 'active', due_date: new Date(Date.now() + 21 * 86400000).toISOString() },
    })
    if (!goal.ok()) return
    goalId = (await goal.json()).id
    await request.post(`${API}/api/nodes/${goalId}/edges`, { data: { target_id: projectId, rel_type: 'contains' } })
  })

  // The Activity page tells what others did while you were away (ADR-0179), so somebody
  // else has to have done something: an agent, through the door agents use.
  test.beforeAll(async ({ request }) => {
    const made = await request.post(`${API}/api/api-keys`, { data: { name: 'guide', scopes: ['read', 'write'] } })
    if (!made.ok()) return
    const { id, key } = await made.json()
    keyId = id
    const work: Array<[string, number, string[]]> = [
      ['claude', 4, ['in_progress', 'done']], ['claude', 7, ['in_progress', 'done']], ['claude', 1, ['todo', 'in_progress']],
      ['codex', 9, ['in_progress', 'done']], ['codex', 10, ['in_progress', 'failed']],
    ]
    for (const [agent, i, steps] of work) {
      for (const status of steps) {
        await request.patch(`${API}/api/v1/nodes/${taskIds[i]}`, { headers: { 'X-API-Key': key, 'X-Agent-Id': agent }, data: { status } })
      }
    }
  })

  test.afterAll(async ({ request }) => {
    if (keyId) await request.delete(`${API}/api/api-keys/${keyId}`)
    // Before its project: deleting a goal leaves what it contains alone (ADR-0131).
    if (goalId) await request.delete(`${API}/api/nodes/${goalId}`)
    // Deleting the container cascades its tasks (ADR-0131), so a rerun does not
    // accumulate a new "Guide Tour" project every time.
    if (projectId) await request.delete(`${API}/api/nodes/${projectId}`)
  })

  test('overview', async ({ page }) => {
    await open(page, '/', { scene: true })
    await shoot(page, '01-overview')
    // The two the guide's "jump from anywhere" chapter needs: the numbers, and a
    // narrowed list arrived at by clicking one of them.
    await open(page, '/?tab=tasks&only=overdue')
    await shoot(page, '02-overview-overdue')
    await open(page, '/?tab=projects')
    await shoot(page, '28-overview-projects')
  })

  test('project views', async ({ page }) => {
    await open(page, `/projects/${projectId}`, { scene: true })
    await shoot(page, '03-project-issues')
    for (const [tab, name] of [['board', '04-project-board'], ['timeline', '05-project-timeline'], ['calendar', '06-project-calendar'], ['table', '07-project-table']]) {
      await open(page, `/projects/${projectId}?tab=${tab}`, { scene: true })
      await shoot(page, name)
    }
  })

  test('the rest of the app', async ({ page }) => {
    // Two of these pages wait for a land to rise before they are photographed (Activity,
    // Goals), and on a machine with no GPU that alone can take a minute each.
    test.setTimeout(480000)
    // The numbering is capture order and nothing else — it is deliberately *not*
    // reading order. `docs/screenshots.md` and `README.md` reference these by name,
    // so renumbering to match a rewritten guide would rename eighteen files to move
    // some pictures around inside one page, and break two documents doing it.
    const pages: Array<[string, string]> = [
      ['/analytics', '08-analytics'],
      ['/decisions', '10-decisions'],
      ['/activity', '11-activity'],
      ['/assistant', '12-assistant'],
      ['/workflow-rules', '13-workflow-rules'],
      ['/identities', '15-identities'],
      ['/graph-types', '16-item-types'],
      ['/explorer', '17-node-explorer'],
      ['/settings', '18-settings'],
      // Added with the rewritten guide (ADR-0152): every one of these was a chapter
      // describing a screen the reader had never been shown.
      ['/goals', '20-goals'],
      ['/templates', '21-templates'],
      ['/api-keys', '24-api-keys'],
      ['/guide', '27-guide'],
    ]
    for (const [path, name] of pages) {
      await open(page, path)
      await shoot(page, name)
    }
  })

  /**
   * The Webhook Logs page (ADR-0186) draws two weeks of deliveries, and one of its lines
   * has to stop for the picture to show what the page is for. Two weeks of history and a
   * receiver that has been refusing since Tuesday cannot be made through the API in a test
   * run, so this one picture is of the real page over a summary written here.
   */
  test('the webhook deliveries', async ({ page }) => {
    const now = Date.now(), HOUR = 3600000
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const place = (id: string, name: string, perDay: number, miss: (h: number) => string | null, more = {}) => {
      const sent = Array.from({ length: perDay * 14 }, (_, i) => {
        const h = rnd() * 14 * 24, why = miss(h)
        const at = new Date(now - h * HOUR).toISOString()
        return { id: `${id}-${i}`, event: rnd() < 0.6 ? 'task.done' : 'task.created', at, state: why ? (h < 4 ? 'again' : 'gave') : 'ok', why, tries: why ? Math.min(5, 1 + Math.floor(h)) : 1, delivered_at: why ? null : at }
      }).sort((a, b) => (a.at < b.at ? -1 : 1))
      return { id, name, kind: 'web', host: `${id}.example.com`, events: ['task.done', 'task.created'], since: null, code: null, said: null, sent, ...more }
    }
    const summary = {
      days: 14,
      now: new Date(now).toISOString(),
      places: [
        place('build', 'Build bot', 7, h => (h < 52 ? 'key' : null), { code: 401, said: 'token expired' }),
        place('chat', 'Team chat', 11, h => (h > 170 && h < 174 ? 'down' : null)),
        place('wall', 'Wall display', 30, () => null),
        place('nightly', 'Nightly build', 3, () => null),
      ],
    }
    await page.route('**/api/deliveries/summary*', route => route.fulfill({ json: summary }))
    await open(page, '/webhook-logs')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Build')
    await shoot(page, '23-webhook-logs')

    // The integrations page says the same reading in one line per card (ADR-0189), so its
    // picture is taken from the same places: a card and its line must agree with the page
    // above.
    const kinds: Record<string, string> = { chat: 'slack' }
    const cards = summary.places.map(p => ({
      id: p.id, name: p.name, type: kinds[p.id] || 'webhook', url: `https://${p.host}/hooks/shard`, events: p.events,
      active: true, project_id: null, email_to: null, auth_type: 'bearer', auth_config: {}, custom_headers: {}, secret_set: true, template_id: null,
    }))
    await page.route(url => url.pathname === '/api/integrations', route => (route.request().method() === 'GET' ? route.fulfill({ json: cards }) : route.fallback()))
    await open(page, '/integrations')
    await expect(page.getByRole('link', { name: /not delivered/ }).first()).toBeVisible()
    await shoot(page, '14-integrations')
  })

  /**
   * The Hierarchy page (ADR-0185) says who has the work and what waits for what, so it
   * needs people who have some and tasks that wait. Made here and taken away here: the
   * other pictures are of one project and must not fill up with these.
   */
  test('the hierarchy', async ({ page, request }) => {
    const made: string[] = []
    const make = async (data: Record<string, unknown>) => {
      const res = await request.post(`${API}/api/nodes`, { data })
      expect(res.ok(), `${data.type} was refused: ${res.status()}`).toBe(true)
      const { id } = await res.json()
      made.push(id)
      return id as string
    }
    const tie = async (from: string, to: string, rel_type: string) => {
      const res = await request.post(`${API}/api/nodes/${from}/edges`, { data: { target_id: to, rel_type } })
      expect(res.ok(), `${rel_type} was refused: ${res.status()}`).toBe(true)
    }
    const late = (days: number) => new Date(Date.now() - days * 86400000).toISOString()
    try {
      const maria = await make({ type: 'identity', title: 'Maria Garcia' })
      const alex = await make({ type: 'identity', title: 'Alex Chen' })
      await tie(maria, projectId, 'contains')
      const plans: Array<[string, string, 'contains' | 'owns', string[]]> = [
        ['Mobile App Redesign', maria, 'contains', ['Agree the new navigation', 'Redraw the empty states', 'Test it with five people', 'Ship it to the beta group']],
        ['Billing', maria, 'owns', ['Move to the new provider', 'Reconcile last month', 'Retire the old invoices']],
        ['Data Pipeline', alex, 'contains', ['Pick a scheduler', 'Port the nightly jobs', 'Backfill the gaps', 'Turn the old one off', 'Write down who to call']],
        ['Support Desk', alex, 'contains', ['Answer the oldest ten', 'Write the three missing articles']],
      ]
      const tasks: string[][] = []
      for (const [title, who, how, names] of plans) {
        const project = await make({ type: 'project', title })
        await tie(who, project, how)
        const ids: string[] = []
        for (const [i, name] of names.entries()) {
          ids.push(await make({ type: 'task', container_id: project, title: name, status: 'todo', priority: 'medium', ...(i === 0 ? { due_date: late(6) } : {}) }))
        }
        tasks.push(ids)
      }
      const [app, billing, pipeline] = tasks
      // The one that waits is where `depends_on` starts.
      const waits: Array<[string, string]> = [
        [pipeline[1], pipeline[0]], [pipeline[2], pipeline[1]], [pipeline[3], pipeline[1]], [billing[1], pipeline[2]],
        [app[1], app[0]], [app[2], app[1]], [app[3], app[2]],
        [billing[2], billing[0]],
      ]
      for (const [task, first] of waits) await tie(task, first, 'depends_on')
      await open(page, '/structure')
      await page.waitForSelector('[data-tour="structure-map"]')
      await shoot(page, '09-structure-map')
      await open(page, '/structure?view=waits')
      await page.waitForSelector('[data-tour="structure-map"]')
      await shoot(page, '29-what-waits')
    } finally {
      for (const id of made.reverse()) await request.delete(`${API}/api/nodes/${id}`)
    }
  })

  /**
   * The decision graph, reached the way a person reaches it.
   *
   * `/decisions?tab=graph` looks like it should work and does not: the tab is
   * component state, not URL state, so that address renders the list and the capture
   * silently produced a picture of the wrong view under the right filename — which is
   * the exact failure this whole spec exists to prevent, arriving from inside it.
   */
  test('the decision graph', async ({ page }) => {
    await open(page, '/decisions')
    await page.getByRole('button', { name: /^Relations$/i }).click()
    await page.waitForTimeout(1200)
    await shoot(page, '22-decisions-graph')
  })

  test('the project cycles tab', async ({ page }) => {
    await open(page, `/projects/${projectId}?tab=cycles`, { scene: true })
    await shoot(page, '19-project-cycles')
  })

  /**
   * The public share page, captured through the door a visitor uses.
   *
   * Not `/projects/{id}` with something hidden: the whole point of the sharing
   * chapter is what a person outside your account sees, and a picture of the owner's
   * page with a caption claiming otherwise is the kind of documentation that is
   * wrong in the one way nobody checks. The token is minted here and the page is
   * opened at its real address.
   */
  test('the public share page', async ({ page, request }) => {
    const res = await request.post(`${API}/api/nodes/${projectId}/share/rotate-token`)
    if (!res.ok()) test.skip(true, `share token could not be minted: ${res.status()}`)
    const token = (await res.json()).share_token
    await page.goto(`/share/n/${token}`)
    await page.waitForSelector('[data-settled="1"]', { timeout: 60_000 })
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(1200)
    await shoot(page, '25-share-page')
  })

  test('the command palette', async ({ page }) => {
    await open(page, '/', { scene: true })
    // The palette is a keyboard gesture, so it is opened by the gesture. Reaching
    // into the app's state to force it open would photograph a state a user cannot
    // produce, and would keep passing if the shortcut broke.
    await page.keyboard.press('Control+k')
    await page.waitForTimeout(600)
    await shoot(page, '26-command-palette')
  })
})
