import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { hang } from '../../utils/hang'
import b from '../bulletin/Bulletin.module.css'
import s from './Structure.module.css'

/** Putting something under somebody: who, then the act itself, so a wrong pick is not one. */
function Holders({ id, among, busy, onFile, onClose }) {
  const { t } = useTranslation()
  const [under, setUnder] = useState(''), box = useRef(null)
  useEffect(() => { box.current.focus({ preventScroll: true }) }, [])
  return (
    <form
      className={s.holders} onSubmit={e => { e.preventDefault(); if (under && !busy) onFile({ id, under }) }}
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }}
    >
      <label>
        <span>{t('hierarchy.file.under')}</span>
        <select ref={box} className="kt-select" value={under} onChange={e => setUnder(e.target.value)}>
          <option value="">{t('hierarchy.file.choose')}</option>
          {among.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      <button type="submit" disabled={!under} aria-disabled={busy || undefined}>{t('hierarchy.file.there')}</button>
      <button type="button" onClick={onClose}>{t('hierarchy.file.cancel')}</button>
    </form>
  )
}

/** In Chinese the only spaces are those inside a name, and a short name stays on one line. */
const whole = title => title.replace(/[!-~]+(?: [!-~]+)+/g, name => (name.length <= 18 ? name.replace(/ /g, '\u00a0') : name))

/**
 * The words over a picture: what kind of thing is being talked about, one sentence that
 * answers the question, and what can be done about it. It changes in place as names are
 * pressed, so nothing here moves in or out.
 */
export default function Plate({ words, everything, onAll, onFile, busy }) {
  const { t, i18n } = useTranslation()
  const [filing, setFiling] = useState(null), row = useRef(null)
  const choice = words.actions?.find(x => x.choose)?.choose, asks = choice && filing === choice.id
  // Filed, so the question is answered: taking it back does not ask it again.
  useEffect(() => { if (!choice) setFiling(null) }, [choice])
  // A name or two in a sentence can make it long, and a low page has no room for four lines.
  const wide = [...words.title].reduce((n, x) => n + (x > '\u2e80' ? 2 : 1), 0)
  return (
    <section className={b.third} data-tour="structure-answer">
      <div className={`${b.strap} ${s.strap}`}>
        <span className={b.tag}>{words.tag}</span>
        {onAll && words.path && <span className={`${b.where} ${s.path}`} title={words.path}>{words.path}</span>}
        {onAll ? <button type="button" className={`${b.where} ${s.back}`} onClick={onAll}>{t('hierarchy.showAll')}</button> : everything && <span className={b.where}>{everything}</span>}
      </div>
      <div className={`${b.head} ${s.head}`}>
        <h1 tabIndex={-1} aria-live="polite" className={wide > 60 ? s.long : ''} style={hang(words.title)}>{i18n.language.startsWith('zh') ? whole(words.title) : words.title}</h1>
      </div>
      <div className={`${b.more} ${s.more}`}>
        {words.line && <p>{words.line}</p>}
        {asks && <Holders key={choice.id} {...choice} busy={busy} onFile={onFile} onClose={() => { setFiling(null); requestAnimationFrame(() => row.current?.querySelector('[data-choose]')?.focus()) }} />}
        {!asks && words.actions?.length > 0 && (
          <div ref={row}>
            {words.actions.map(({ to, file, press, choose, label }) => (to
              ? <Link key={label} to={to}>{label}</Link>
              : <button key={label} type="button" data-choose={choose ? '' : undefined} aria-disabled={busy || undefined} onClick={busy ? undefined : press || (() => (choose ? setFiling(choose.id) : onFile(file)))}>{label}</button>))}
          </div>
        )}
      </div>
    </section>
  )
}
