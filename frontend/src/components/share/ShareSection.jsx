// Every section on the share page opens the same way: a title, an optional count and
// one line saying what the section answers. Before this only Decisions had a heading,
// so a visitor scrolling past the map or the charts had nothing telling them where they were.
export default function ShareSection({ id, title, count, blurb, children }) {
  return (
    // It can be handed the keyboard (never by Tab): when a narrower window turns an open
    // panel into this section, the reader's place moves here with it.
    <section id={`share-section-${id}`} className="kt-share-section" aria-labelledby={`share-section-${id}-title`} tabIndex={-1}>
      <header className="kt-share-section-head">
        <h2 id={`share-section-${id}-title`}>{title}</h2>
        {count != null && <span>{count}</span>}
        {blurb && <p>{blurb}</p>}
      </header>
      {children}
    </section>
  )
}
