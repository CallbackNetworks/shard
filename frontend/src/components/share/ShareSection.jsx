// Every section on the share page opens the same way: a title, an optional count and
// one line saying what the section answers. Before this only Decisions had a heading,
// so a visitor scrolling past the map or the charts had nothing telling them where they were.
export default function ShareSection({ id, title, count, blurb, children }) {
  return (
    <section id={`share-section-${id}`} className="kt-share-section" aria-labelledby={`share-section-${id}-title`}>
      <header className="kt-share-section-head">
        <h2 id={`share-section-${id}-title`}>{title}</h2>
        {count != null && <span>{count}</span>}
        {blurb && <p>{blurb}</p>}
      </header>
      {children}
    </section>
  )
}
