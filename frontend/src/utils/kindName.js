/**
 * What a type is called on a page.
 *
 * The four kinds the product ships and names itself are said in the reader's language, and
 * an identity is a persona, as it is in the sidebar. Any other type goes by the label its
 * owner gave it. The Hierarchy page said it this way first; a container's page and the
 * rows of what is inside it printed the stored label, so a Chinese page read
 * "Organization" and "Identity" (ADR-0193).
 */
const KNOWN = new Set(['project', 'identity', 'organization', 'goal'])

export const isKnownKind = type => KNOWN.has(type)

export const kindName = (type, { t, types }) => (KNOWN.has(type) ? t(`hierarchy.kind.${type}`) : types?.get(type)?.label || type)
