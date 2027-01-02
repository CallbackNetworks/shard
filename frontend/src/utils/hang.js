/**
 * The style for a sentence on a line of its own. A Chinese opening mark fills only the right
 * half of its box, so one that begins with it looks set in: it is moved out by that half.
 */
export const hang = text => (text?.[0] === '\u300c' ? { textIndent: '-0.5em' } : undefined)
