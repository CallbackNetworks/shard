import { useTranslation } from 'react-i18next'
import { asideOf, rowName, tailOf } from './words'
import s from './Structure.module.css'

const TONE = { late: s.late, failed: s.failed, quiet: s.quiet }

/** A row's name and the numbers behind it. A list says where else it is; a picture draws it. */
export default function RowName({ row, work, told = false }) {
  const { t } = useTranslation()
  const name = rowName(row, t), aside = asideOf(row, work, t, told)
  return (
    <>
      <b title={row.fold ? undefined : name}>{name}{told && aside && <>{' '}<small>{aside}</small></>}</b>
      {!told && aside && <span className={s.sr}> {aside}</span>}
      {tailOf(row, t).map(({ kind, text }) => <em key={kind} className={TONE[kind]}>{text}{kind === 'count' && <span className={s.sr}> {t('hierarchy.unfinished')}</span>}</em>)}
    </>
  )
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
