import { test, expect } from '@playwright/test'

const API = process.env.API_URL || 'http://localhost:8000'

// Both tests in this file used to be wrapped in `if (await projectCard.isVisible())`.
// CI runs against a fresh, empty database, so the branch never entered and both tests
// reported pass having asserted nothing — in the only file that covers a project's task
// list, the app's primary surface.
//
// Seeded here instead of assuming data exists. Everything is created through the same
// node write surface the app itself uses (ADR-0040/0042), so the fixture cannot drift
// from a per-entity endpoint that no longer exists.
let projectId: string
let projectTitle: string

async function createNode(request, body: Record<string, unknown>) {
  const resp = await request.post(`${API}/api/nodes`, { data: body })
  expect(resp.status(), `creating ${JSON.stringify(body)} failed: ${await resp.text()}`).toBe(201)
  return resp.json()
}

test.beforeAll(async ({ request }) => {
  projectTitle = `E2E Project ${Date.now()}`
  const project = await createNode(request, { type: 'project', title: projectTitle })
  projectId = project.id

  await createNode(request, {
    type: 'task',
    title: 'E2E seeded todo task',
    container_id: projectId,
    status: 'todo',
  })
  await createNode(request, {
    type: 'task',
    title: 'E2E seeded finished task',
    container_id: projectId,
    status: 'done',
  })
})

test.afterAll(async ({ request }) => {
  // Deleting the container cascades its exclusively-owned tasks, so the two seeded
  // rows go with it and a re-run does not accumulate projects.
  if (projectId) await request.delete(`${API}/api/nodes/${projectId}`)
})

test.describe('Project Detail', () => {
  // `.kt-route-shell` is the routed page, and the activity ticker is its sibling
  // inside <main> (App.jsx). Scoping matters more than it looks: every ticker entry
  // names both a task and the project it was created in, so an unscoped text locator
  // matches a marquee span first — and because that span is animating, the failure
  // arrives as a stability timeout rather than the assertion you wrote.
  const content = (page) => page.locator('.kt-route-shell')

  test('the seeded project is reachable from the dashboard', async ({ page }) => {
    // The project grid is the Overview's Projects tab since ADR-0173 — the default
    // tab is the Next up list — and owner groups start closed above 24 projects, so
    // any closed group is opened before looking for the card.
    await page.goto('/?tab=projects')
    await page.waitForLoadState('networkidle')
    const closed = content(page).locator('button[aria-expanded="false"][class*="groupHeading"]')
    for (const heading of await closed.all()) await heading.click()

    // The card element, not a text node that happens to contain the title: the
    // dashboard also prints project names in its activity and "my work" panels, and
    // clicking one of those does nothing. ProjectCard is a div with an onClick
    // (frontend/src/components/dashboard/ProjectCard.jsx), so there is no link to
    // target by role.
    const card = content(page).locator('[class*="projectCard"]').filter({ hasText: projectTitle }).first()
    await expect(card).toBeVisible()
    await card.click()

    await expect(page).toHaveURL(new RegExp(`projects/${projectId}`))
    await page.waitForLoadState('networkidle')
    await expect(page.locator('body')).not.toContainText('Error')
  })

  test('the project page lists the tasks it contains', async ({ page }) => {
    await page.goto(`/projects/${projectId}`)
    await page.waitForLoadState('networkidle')

    // The titles, not a status vocabulary: the old assertion looked for the strings
    // "todo|in_progress|done" anywhere in the body, which the filter controls satisfy
    // on their own whether or not a single task rendered.
    await expect(content(page).getByText('E2E seeded todo task').first()).toBeVisible()
    await expect(content(page).getByText('E2E seeded finished task').first()).toBeVisible()
  })

  test('the page renders without a client-side crash', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))

    await page.goto(`/projects/${projectId}`)
    await page.waitForLoadState('networkidle')

    expect(errors, `uncaught errors: ${errors.join(' | ')}`).toHaveLength(0)
  })
})
