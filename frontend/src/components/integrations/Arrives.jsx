import { useMemo } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { getDeliverySummary } from '../../api/client'
import { qk } from '../../api/queryKeys'
import { boardOf, fromSummary } from '../../utils/deliveryStanding'
import { standingOf } from '../deliveries/words'
import s from './Arrives.module.css'

/**
 * Does it arrive, in one line under an integration: the delivery page's own reading of
 * this place (ADR-0186), and the way to its deliveries. The numbers and the table live
 * on that page; here is only the answer.
 */
export default function Arrives({ integrationId, name, active = true }) {
  const { t, i18n } = useTranslation()
  const { data, isPending, isError } = useQuery({ queryKey: qk.deliverySummary(), queryFn: getDeliverySummary, staleTime: 15000 })
  const line = useMemo(() => {
    if (!data) return null
    const { now, places } = fromSummary(data)
    const b = boardOf(places).find(x => x.p.id === integrationId)
    return b ? standingOf(b, { t, lang: i18n.language, now }) : null
  }, [data, integrationId, t, i18n.language])
  const log = `/webhook-logs?view=log&to=${encodeURIComponent(integrationId)}`
  const whose = <span className="kt-sr-only"> – {name}</span>
  // The row is held while the answer is on its way, so the card does not grow when it lands.
  if (isPending) return active ? <p className={s.line} aria-hidden="true">&nbsp;</p> : null
  if (isError) return <p className={s.line}><span className={s.rest}><span>{t('deliveries.error')}</span><Link to={log}>{t('deliveries.see')}{whose}</Link></span></p>
  if (!line || (!line.head && !line.any)) return null
  const to = line.missed ? `${log}&only=missed` : log
  // Failing now: the link is how much was lost. One lost is already what the line says.
  const label = line.bad && line.missed > 1 ? t('deliveries.missed', { count: line.missed })
    : t(line.missed === 1 ? 'deliveries.which1' : line.missed ? 'deliveries.which' : 'deliveries.see')
  return (
    <p className={s.line}>
      {line.head && <span className={line.bad ? s.bad : s.head}>{line.head}</span>}
      {(line.more || line.any) && (
        <span className={s.rest}>
          {line.more && <span>{line.more}</span>}
          {line.any && <Link to={to}>{label}{whose}</Link>}
        </span>
      )}
    </p>
  )
}
