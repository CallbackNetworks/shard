import { useTranslation } from 'react-i18next'
import { asideOf, rowName, tailOf } from './words'
import s from './Structure.module.css'

const TONE = { late: s.late, failed: s.failed, quiet: s.quiet }

/**
 * A row's name and the numbers behind it. A list says where else it is; a picture draws it.
 * And in a list the first number stands at the end of the row, over and under the others',
 * so what is late or failed besides goes with the name.
 */
export default function RowName({ row, work, told = false }) {
  const { t } = useTranslation()
  const name = rowName(row, t), aside = asideOf(row, work, t, told)
  const [first, ...more] = tailOf(row, t), besides = told && more.length > 0
  const count = <span className={s.sr}> {t('hierarchy.unfinished')}</span>
  const mark = ({ kind, text }) => <em key={kind} className={TONE[kind]} aria-hidden={(besides && kind === 'count') || undefined}>{text}{kind === 'count' && !besides && count}</em>
  const said = <b title={row.fold ? undefined : name}>{name}{told && aside && <>{' '}<small>{aside}</small></>}</b>
  if (!besides) return <>{said}{!told && aside && <span className={s.sr}> {aside}</span>}{first && mark(first)}{more.map(mark)}</>
  // Read out, the number still comes before what is said besides it.
  return <><span className={s.named}>{said}<span className={s.sr}> {first.text}{count}</span><span className={s.besides}>{more.map(mark)}</span></span>{mark(first)}</>
}

/** Something above projects, with how many unfinished tasks are under it. */
export function StopName({ id, work, silent = false, unit = false }) {
  const { t } = useTranslation()
  const { name } = work.place(id), count = work.under(id).length
  return (
    <>
      <b title={name}>{name}</b>
      {count > 0 && <em className={silent ? s.sr : undefined}>{count}<span className={unit ? undefined : s.sr}> {t('hierarchy.unfinished')}</span></em>}
    </>
  )
}
