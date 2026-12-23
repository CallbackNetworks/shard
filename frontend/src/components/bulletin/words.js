import { clockOf } from '../../utils/bulletin'

/** Whose hand, as a word: an agent's own name, CI, or what stands in for a rule. */
export function handName(hand, name, t) {
  switch (hand) {
    case 'agent': return name || t('bulletin.hand.agent')
    case 'ci': return t('bulletin.hand.ci')
    case 'automation': return name || t('bulletin.hand.automation')
    case 'visitor': return t('bulletin.hand.visitor')
    default: return name || t('bulletin.hand.you')
  }
}

/** The state of a story in two words: the plate over its headline. */
export function tagOf(story, t) {
  switch (story.kind) {
    case 'failed': return story.hand === 'ci' ? t('bulletin.tag.ciFailed') : t('bulletin.tag.failed')
    case 'late': return t('bulletin.tag.late')
    case 'build_failed': return t('bulletin.tag.buildFailed')
    case 'unread_build': return t('bulletin.tag.unreadBuild')
    case 'done': return t('bulletin.tag.done')
    case 'working': return t('bulletin.tag.open')
    case 'comments': return t('bulletin.tag.comments')
    case 'created': return t('bulletin.tag.created')
    case 'stuck': return t('bulletin.tag.stuck')
    case 'progress': return t('bulletin.tag.progress')
    case 'build_passed': return t('bulletin.tag.buildPassed')
    default: return t('bulletin.tag.updated')
  }
}

/** What happened, in a sentence made from the facts. Nothing here is generated prose. */
export function lineOf(story, t, lang) {
  const who = handName(story.hand, story.name, t)
  const time = clockOf(story.at, lang)
  switch (story.kind) {
    case 'failed': return t('bulletin.line.failed', { who, time })
    case 'late': return t('bulletin.line.late', { time })
    case 'build_failed': return t('bulletin.line.buildFailed', { time })
    case 'unread_build': return t('bulletin.line.unreadBuild', { time })
    case 'done': return story.failures
      ? t('bulletin.line.doneAfter', { who, time, count: story.failures })
      : t('bulletin.line.done', { who, time })
    case 'working': return story.comments
      ? t('bulletin.line.workingComments', { who, time, count: story.comments })
      : t('bulletin.line.working', { who, time })
    case 'comments': return t('bulletin.line.comments', { who, time, count: story.comments })
    case 'created': return t('bulletin.line.created', { who, time })
    case 'stuck': return t('bulletin.line.stuck', { time })
    case 'progress': return t('bulletin.line.progress', { who, time })
    case 'build_passed': return t('bulletin.line.buildPassed', { time })
    default: return t('bulletin.line.updated', { who, time })
  }
}

export function groupName(key, t) {
  switch (key) {
    case 'needs_you': return t('bulletin.group.needsYou')
    case 'finished': return t('bulletin.group.finished')
    case 'open': return t('bulletin.group.open')
    default: return t('bulletin.group.changed')
  }
}

/** "Since 18:41 yesterday": when the owner left, or that nobody knows. */
export function sinceWords(data, t, lang, now = new Date()) {
  if (!data) return ''
  if (!data.left) return t('bulletin.lastDay')
  const at = new Date(data.since), time = at.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hour12: false })
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(at.getFullYear(), at.getMonth(), at.getDate())) / 864e5)
  if (days === 0) return t('bulletin.sinceToday', { time })
  if (days === 1) return t('bulletin.sinceYesterday', { time })
  return t('bulletin.sinceDate', { date: at.toLocaleDateString(lang, { month: 'short', day: 'numeric' }), time })
}
