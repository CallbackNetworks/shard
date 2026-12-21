import { useLocation } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Compass } from 'lucide-react'
import { useTour } from './TourContext'
import { tourForPath } from './tours'
import s from './PageTourLauncher.module.css'

/**
 * The way into this page's tour (ADR-0152).
 *
 * One mount point, in the layout, rather than a button added to eighteen page
 * headers. Those headers are not one component — some are `.kt-page-header`, the
 * project page and the assistant each roll their own — so "put it in the header"
 * means eighteen edits and eighteen chances for it to drift out of one of them.
 * This asks the registry which tour belongs to the current path and draws itself, or
 * does not.
 *
 * Fixed to the top-right, beside the notification bell (ADR-0174). It used to sit
 * bottom-left, over the first column of whatever page was open — on the Overview,
 * over the reason chip of the first task — because a fixed control in a corner
 * the page also uses covers the page. The top-right corner is already a band of
 * fixed controls above the content, so one more there covers nothing new.
 *
 * The dot is the whole reason this is discoverable at all: a tour nobody knows about
 * is a tour nobody takes, and a page you have never had explained is exactly the
 * page where a quiet marker earns its ink. It goes away for good once you have
 * walked that page's tour, so it is a fact about you rather than a permanent
 * decoration.
 */
export default function PageTourLauncher() {
  const { t } = useTranslation()
  const location = useLocation()
  const { start, active, hasSeen } = useTour()

  const tour = tourForPath(location.pathname)
  if (!tour) return null

  const unseen = !hasSeen(tour.id)
  // While a tour runs it stays drawn but inert. Hiding it removed the anchor of the
  // one step that explains it, so that step spotlighted whatever was there before
  // and the tour ended early (ADR-0174).
  const inert = !!active

  return (
    <button
      type="button"
      data-tour="page-tour"
      className={s.launcher}
      onClick={inert ? undefined : () => start(tour.id)}
      tabIndex={inert ? -1 : undefined}
      aria-disabled={inert || undefined}
      aria-label={t('tour.launch')}
      title={t('tour.launchTitle', { name: t(tour.nameKey) })}
    >
      <Compass size={14} />
      <span className={s.label}>{t('tour.launch')}</span>
      {unseen && <span className={s.dot} aria-hidden="true" />}
      {unseen && <span className="kt-sr-only">{t('tour.launchUnseen')}</span>}
    </button>
  )
}
