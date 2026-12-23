import { useTranslation } from 'react-i18next'
import { dateOf, isLate, shortOf, tagOf, whenOf } from './words'
import b from '../bulletin/Bulletin.module.css'
import s from './Goals.module.css'

/** Every goal there is, open or closed, as a list (ADR-0181). A row opens its sheet. */
export default function AllGoals({ open, goals, now, onEdit, onNew }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const sections = [
    ['open', open],
    ['reached', goals.filter(g => g.status === 'completed')],
    ['dropped', goals.filter(g => g.status === 'cancelled')],
  ].filter(([, list]) => list.length)
  return (
    <section className={s.all} aria-label={t('goals.all.title')} tabIndex={-1}>
      <div className={s.top}>
        <h1>{t('goals.all.title')}</h1>
        <button type="button" className={s.link} data-new onClick={onNew}>{t('goals.new')}</button>
      </div>
      {!sections.length && <p className={b.sr}>{t('goals.none.tag')}</p>}
      {sections.map(([key, list]) => (
        <div key={key}>
          <h2>{t(`goals.all.${key}`)} <span>{list.length}</span></h2>
          {list.map(g => (
            <button key={g.id} type="button" className={s.line} data-row data-goal={g.id} onClick={() => onEdit(g.id)}>
              <b>{g.name}</b>
              <span>{g.total ? t('goals.progressOf', { done: g.done, total: g.total }) : t('goals.tag.empty')}</span>
              <span>{g.end ? dateOf(g.end, lang) : t('goals.tag.nodate')}</span>
              <small className={isLate(g) ? s.lateInk : undefined}>{g.status === 'active' ? shortOf(g, t, now) || tagOf(g, t) : whenOf(g, t, lang)}</small>
              <u>{g.status === 'active' ? t('goals.act.edit') : t('goals.act.reopen')}</u>
            </button>
          ))}
        </div>
      ))}
    </section>
  )
}
