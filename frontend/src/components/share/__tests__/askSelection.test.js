import { describe, expect, it } from 'vitest'

import { MAX_ABOUT, askCandidates, selectionOf, withAbout } from '../askSelection'

const at = (ask, left, top, w = 40, h = 20) => ({ ask, rects: [{ left, top, right: left + w, bottom: top + h }] })
const box = (left, top, right, bottom) => ({ left, top, right, bottom })

describe('selectionOf', () => {
  it('collects what the box touches, in page order, and nothing outside it', () => {
    const got = selectionOf(box(0, 0, 100, 100), [
      at('project:Alpha', 10, 10),
      at('task:Wire it up', 90, 90),
      at('decision:Elsewhere', 300, 300),
    ])
    expect(got).toEqual([{ kind: 'project', name: 'Alpha' }, { kind: 'task', name: 'Wire it up' }])
  })

  it('names a thing once however many of its marks the box covers', () => {
    const got = selectionOf(box(0, 0, 500, 500), [at('project:Alpha', 10, 10), at('project:Alpha', 200, 200)])
    expect(got).toEqual([{ kind: 'project', name: 'Alpha' }])
  })

  it('keeps a colon that belongs to the name', () => {
    expect(selectionOf(box(0, 0, 50, 50), [at('decision:Auth: per-user tokens', 5, 5)]))
      .toEqual([{ kind: 'decision', name: 'Auth: per-user tokens' }])
  })

  it('stops at a number a question can still be about', () => {
    const many = Array.from({ length: 40 }, (_, i) => at(`task:t${i}`, 5, 5))
    expect(selectionOf(box(0, 0, 50, 50), many)).toHaveLength(MAX_ABOUT)
  })
})

describe('withAbout', () => {
  it('sends the question alone when nothing is selected', () => {
    expect(withAbout([], 'How far along is it?')).toBe('How far along is it?')
  })

  it('names the selection ahead of the question', () => {
    expect(withAbout([{ kind: 'project', name: 'Alpha' }], 'Is it late?')).toBe('About project "Alpha":\nIs it late?')
  })

  it('asks something sensible when only a selection was given', () => {
    expect(withAbout([{ kind: 'task', name: 'Wire it up' }], '')).toContain('What should I know about this?')
  })
})

describe('askCandidates', () => {
  const put = (parent, attrs, left) => {
    const el = parent.appendChild(document.createElement('div'))
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.getBoundingClientRect = () => ({ left, right: left + 40, top: 10, bottom: 30, width: 40, height: 20 })
    return el
  }

  it('is what stands for something, not the box that asks', () => {
    const root = document.createElement('div')
    put(root, { 'data-ask-box': '' }, 0)
    put(root, { 'data-ask': 'task:Wire it up' }, 0)
    expect(askCandidates(root).map(c => c.ask)).toEqual(['task:Wire it up'])
  })

  it('has a mountain where it is drawn as well as where its name is', () => {
    const root = document.body.appendChild(document.createElement('div'))
    put(root, { 'data-ask': 'project:Alpha' }, 0).askArea = () => [{ left: 200, right: 220, top: 100, bottom: 160 }]
    expect(selectionOf(box(205, 120, 215, 130), askCandidates(root))).toEqual([{ kind: 'project', name: 'Alpha' }])
    expect(selectionOf(box(100, 120, 150, 130), askCandidates(root))).toEqual([])
    // With its name not shown, it is only where it is drawn.
    root.firstChild.style.visibility = 'hidden'
    expect(selectionOf(box(205, 120, 215, 130), askCandidates(root))).toHaveLength(1)
    expect(selectionOf(box(5, 12, 20, 20), askCandidates(root))).toEqual([])
    root.remove()
  })

  it('leaves out what an open side panel stands over', () => {
    const root = document.createElement('div')
    put(root, { 'data-ask': 'project:In sight' }, 0)
    put(root, { 'data-ask': 'project:Behind' }, 100)
    const sheet = put(root, { class: 'kt-share-peek' }, 90)
    sheet.getBoundingClientRect = () => ({ left: 90, right: 400, top: 0, bottom: 400, width: 310, height: 400 })
    put(sheet, { 'data-ask': 'task:In the panel' }, 100)
    expect(askCandidates(root).map(c => c.ask)).toEqual(['project:In sight', 'task:In the panel'])
  })
})
