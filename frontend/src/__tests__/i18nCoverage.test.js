import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import en from '../i18n/en.json'
import zh from '../i18n/zh-TW.json'

/**
 * Two guards for the same defect (ADR-0088): the rail, the settings page and
 * most of the app translated, while ProjectDetail — the page you spend the day
 * on — and the dashboard's main view were hardcoded English. Switching to
 * zh-TW translated the chrome and left the work in English, and nothing failed,
 * because a missing `useTranslation` is not an error and a `t()` call for a key
 * nobody added just renders the key.
 */

const SRC = resolve(__dirname, '..')

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      return name === '__tests__' ? [] : walk(full)
    }
    return full.endsWith('.jsx') ? [full] : []
  })
}

// Files that render no user-facing prose of their own: pure SVG chart
// primitives, layout wrappers, and components whose every string is a prop.
const NO_PROSE = new Set([
  'components/ProgressBar.jsx',
  'components/MarkdownPreview.jsx',
  'components/shared/Button.jsx',
  'components/shared/EmptyState.jsx',
  'components/shared/FormField.jsx',
  'components/shared/TabBar.jsx',
  'components/shared/TypeChip.jsx',
  'components/settings/primitives.jsx',
  // A scrolling row: its label and buttons are handed to it.
  'components/overview/FilterRow.jsx',
  // State and a provider. Every string the tour shows is a key in `tourSteps.js`,
  // translated by TourOverlay, which is on this list's other side.
  'components/tour/TourContext.jsx',
  'components/TaskIcons.jsx',
  // A section frame: its title, count and blurb are props, translated by the page.
  'components/share/ShareSection.jsx',
  // The frame around the login and the PIN page: every word is a prop from the page.
  'components/GateScene.jsx',
  // The bulletin's lower third: the segment that shows it hands it every word.
  'components/bulletin/Third.jsx',
  // A goal's chart: lines, a face and two squares. Its words are drawn by whoever mounts it.
  'components/goals/GoalClimb.jsx',
  // One row's lines on the share page: its name and its numbers stand beside them.
  'components/share/WeekLayers.jsx',
  'App.jsx',
])

// Chart primitives draw what they are handed. The public share page used to be
// excluded too, as a deliberately English-only copy; it now reads in the visitor's
// language through its own translator (`useShareT`, ADR-0172), so it is held to the
// same rule as the app.
const isChart = (rel) => rel.startsWith('components/charts/')

describe('every page and component that shows prose is translatable', () => {
  const files = walk(SRC)
    .map(f => relative(SRC, f).replaceAll('\\', '/'))
    .filter(rel => rel.startsWith('pages/') || rel.startsWith('components/'))
    .filter(rel => !NO_PROSE.has(rel) && !isChart(rel))

  it('finds the app source', () => {
    expect(files.length).toBeGreaterThan(40)
  })

  it.each(files)('%s reads its strings from i18n', (rel) => {
    const source = readFileSync(join(SRC, rel), 'utf8')
    const translatable = /useTranslation|i18n\.t\(|useShareT/.test(source)
    expect(translatable, `${rel} renders text but never calls the translator`).toBe(true)
  })
})

describe('a key a component asks for is a key the locales have', () => {
  /**
   * The third direction, and the one the other two cannot see (ADR-0160).
   *
   * The guard above asks whether a component *calls* the translator, and the one
   * below asks whether the two locale files describe the same app. Both pass for a
   * `t('pwa.install')` whose key exists in neither file: the call is there, and the
   * two files agree — they agree that the key is absent. What renders is the key
   * itself, which is how a button came to read literally `SETTINGS.SAVE` in a real
   * browser while every automated layer stayed green (the component test mocks `t`
   * as the identity function, so it cannot tell a right key from a wrong one).
   *
   * `defaultValue:` in an options object is the declared escape hatch — ADR-0058's
   * derived rule names resolve English that way on purpose. A *positional* string
   * default is not: `t('pwa.install', 'Install')` renders "Install" in every
   * language, which is a hardcoded English string wearing a translator call, i.e.
   * exactly the defect ADR-0088 set out to end.
   */
  const base = (key) => key.replace(/_(one|other|zero|few|many)$/, '')
  const known = new Set([...Object.keys(en), ...Object.keys(zh)].map(base))

  const files = walk(SRC)
    .map(f => relative(SRC, f).replaceAll('\\', '/'))
    .filter(rel => rel.startsWith('pages/') || rel.startsWith('components/'))

  const missing = []
  for (const rel of files) {
    const source = readFileSync(join(SRC, rel), 'utf8')
    // Literal keys only. A template literal is a computed name (ADR-0058) and is
    // checked by the locale-parity guard instead.
    const call = /\bt\(\s*'([A-Za-z0-9_.]+)'\s*(,\s*\{[^)]*?\})?/g
    let m
    while ((m = call.exec(source)) !== null) {
      if (known.has(base(m[1]))) continue
      if (m[2] && /defaultValue\s*:/.test(m[2])) continue
      missing.push(`${rel}: t('${m[1]}')`)
    }
  }

  it('has no call site asking for a string neither locale carries', () => {
    expect(missing).toEqual([])
  })
})

describe('the two locales describe the same app', () => {
  // i18next resolves `key` from `key_one` / `key_other` for languages that have
  // plurals; zh-TW has none, so a single form there is complete.
  const base = (key) => key.replace(/_(one|other|zero|few|many)$/, '')
  const enKeys = new Set(Object.keys(en).map(base))
  const zhKeys = new Set(Object.keys(zh).map(base))

  it('has no English-only strings', () => {
    expect([...enKeys].filter(k => !zhKeys.has(k))).toEqual([])
  })

  it('has no orphaned Chinese strings', () => {
    // `rules.*` names are derived from the engine's own key and translated only
    // where the derived name misleads (ADR-0058, utils/ruleTerms.js). English
    // resolves through `defaultValue`, so a zh-only entry there is the design,
    // not a gap — every other namespace must exist in both.
    const derivedNamespace = (k) => /^rules\.(field|op|action|triggerName|reason)\./.test(k)
    expect([...zhKeys].filter(k => !enKeys.has(k) && !derivedNamespace(k))).toEqual([])
  })

  it('leaves nothing untranslated by copy-paste', () => {
    // A zh-TW value identical to English is either a proper noun or a gap. The
    // known proper nouns are listed so a new one is a deliberate decision.
    const PROPER_NOUNS = new Set([
      'project.cicd', 'integrations.typeJenkins', 'integrations.typeDrone',
      'integrations.typeGithub', 'integrations.typeGitlab', 'integrations.typeBitbucket',
      'integrations.typeCircleci', 'integrations.typeEmail', 'integrations.webhookUrl',
      'integrations.webhookUrlPlaceholder', 'integrations.recipientsPlaceholder',
      'integrations.signingSecretPlaceholder', 'integrations.authBearer',
      'integrations.authBasic', 'integrations.authApiKey', 'integrations.taskCreated',
      'project.colId', 'overview.colPct',
      'project.repoUrlPlaceholder', 'settings.llmBaseUrl', 'bulletin.hand.ci',
    ])
    const identical = Object.keys(en).filter(k => zh[k] === en[k] && !PROPER_NOUNS.has(k))
    expect(identical).toEqual([])
  })
})
