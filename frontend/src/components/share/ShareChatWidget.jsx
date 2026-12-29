import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { SquareDashedMousePointer, X } from 'lucide-react'
import { streamShareChatMessage } from '../../api/client'
import { askCandidates, selectionOf, withAbout } from './askSelection'
import { useShareT } from './shareLang'
import s from './ShareChatWidget.module.css'

/**
 * Public read-only Q&A assistant (ADR-0098). Answers only from this share's own data —
 * the server injects exactly what `GET /share/node/{token}` already returns as context,
 * nothing more. Stateless per request: this widget is the only place a "conversation"
 * exists, sent back in full on every question (same shape the LLM APIs already need).
 * Its words follow the share page's own language (`useShareT`), not the app's: the
 * visitor has no session and no settings.
 *
 * It is a dock, not a section (ADR-0157). Sat in the scroll flow it was one bare input
 * between two blocks of content, which reads as a comment box for whatever is above it;
 * and a question is asked *about* what you are looking at, so the control has to stay
 * reachable while you look. `open` is lifted so the page's section nav can raise it —
 * removing it from the flow must not remove it from the page's own table of contents.
 */
export default function ShareChatWidget({ token, open, onOpenChange }) {
  const { t } = useShareT()
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [streamingText, setStreamingText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // What the next question is about, chosen by dragging a box over the page (ADR-0168).
  const [about, setAbout] = useState([])
  const [picking, setPicking] = useState(false)
  const [box, setBox] = useState(null)
  const [missed, setMissed] = useState(false)
  const listRef = useRef(null)
  const inputRef = useRef(null)
  const cancelRef = useRef(null)

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
  }, [messages, streamingText])

  // Whatever opened the box gets the keyboard back when it closes: the word on the top
  // line, or the one in the bar of sections further down the page.
  const opener = useRef(null), wasOpen = useRef(open)
  if (open && !wasOpen.current) opener.current = document.activeElement
  useEffect(() => {
    if (!open && wasOpen.current) {
      const back = opener.current?.isConnected && opener.current !== document.body ? opener.current : launcher.current
      back?.focus?.({ preventScroll: true })
    }
    wasOpen.current = open
  }, [open])
  // On opening, and again when choosing a part of the page is over, the next thing is to type.
  useEffect(() => { if (open && !picking) inputRef.current?.focus() }, [open, picking])

  // The line along the top makes room for the word and the count after it, however wide.
  const launcher = useRef(null)
  const asked = messages.filter(m => m.role === 'user').length
  useLayoutEffect(() => {
    const el = launcher.current
    if (!el) return
    const css = getComputedStyle(el), ink = el.getBoundingClientRect().width - parseFloat(css.paddingLeft || 0) - parseFloat(css.paddingRight || 0)
    if (ink > 0) el.closest('.kt-share-page')?.style.setProperty('--share-ask', `${Math.ceil(ink)}px`)
  }, [open, asked, t])

  useEffect(() => {
    if (!open) return undefined
    // Escape leaves the nearest thing first: the selection mode, then the dock. While either
    // is there the key is its own: a chart being read under it keeps its reading. And while
    // a word is being composed, the key belongs to the input method.
    const onKey = (e) => {
      // The page is behind the cover while a part of it is being chosen.
      if (e.key === 'Tab' && picking) {
        e.preventDefault()
        e.stopImmediatePropagation()
        cancelRef.current?.focus()
      }
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      if (e.isComposing) return
      e.preventDefault()
      if (picking) setPicking(false)
      else onOpenChange(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, onOpenChange, picking])

  const startBox = (e) => {
    setBox({ x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY })
  }
  const moveBox = (e) => {
    if (box) setBox({ ...box, x1: e.clientX, y1: e.clientY })
  }
  const endBox = () => {
    if (!box) return
    // A click without a drag is a box a few pixels wide around the point.
    const rect = {
      left: Math.min(box.x0, box.x1) - 3, right: Math.max(box.x0, box.x1) + 3,
      top: Math.min(box.y0, box.y1) - 3, bottom: Math.max(box.y0, box.y1) + 3,
    }
    const found = selectionOf(rect, askCandidates())
    setBox(null)
    setPicking(false)
    setMissed(found.length === 0)
    if (found.length) setAbout(found)
  }

  const send = async (e) => {
    e.preventDefault()
    const content = withAbout(about, input.trim())
    if (!content || busy) return
    // The button is about to go dead, and with it the keyboard's place. On a phone the
    // keyboard goes instead, off the answer.
    if (window.matchMedia?.('(pointer: coarse)').matches) inputRef.current?.blur()
    else inputRef.current?.focus()
    const nextMessages = [...messages, { role: 'user', content }]
    setMessages(nextMessages)
    setInput('')
    setAbout([])
    setMissed(false)
    setBusy(true)
    setError('')
    let acc = ''
    try {
      await streamShareChatMessage(token, nextMessages, (event) => {
        if (event.type === 'text') {
          acc += event.text
          setStreamingText(acc)
        } else if (event.type === 'error') {
          setError(event.message)
        }
      })
      if (acc) setMessages(prev => [...prev, { role: 'assistant', content: acc }])
    } catch (err) {
      const msg = err.message || t('share.chat.unreachable')
      setError(msg === 'PIN verification required' ? t('share.chat.sessionExpired') : msg)
    } finally {
      setStreamingText('')
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button type="button" data-ask-box ref={launcher} className={s.launcher} onClick={() => onOpenChange(true)} aria-label={t('share.chat.askAboutPage')}>
        <span>{t('share.chat.launcher')}</span>
        {messages.length > 0 && <b>{asked}</b>}
      </button>
    )
  }

  if (picking) {
    const r = box && { left: Math.min(box.x0, box.x1), top: Math.min(box.y0, box.y1), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }
    return (
      // The whole window, above the page: the drag belongs to the selection and never
      // reaches the map under it, which would otherwise pan.
      <div data-ask-box className={s.picker} onMouseDown={startBox} onMouseMove={moveBox} onMouseUp={endBox} role="application" aria-label={t('share.chat.dragHint')}>
        {r && <div className={s.box} style={r} />}
        <div className={s.pickerHint}>
          {t('share.chat.dragHint')}
          <button type="button" autoFocus ref={cancelRef} onMouseDown={e => e.stopPropagation()} onClick={() => setPicking(false)}>{t('share.chat.cancel')}</button>
        </div>
      </div>
    )
  }

  return (
    <div data-ask-box className={s.dock} role="dialog" aria-label={t('share.chat.askAboutPage')} onClick={e => e.stopPropagation()}>
      <div className={s.head}>
        <span>{t('share.chat.title')}</span>
        <button type="button" onClick={() => onOpenChange(false)} aria-label={t('share.close')}><X size={14} /></button>
      </div>

      {messages.length === 0 && !streamingText && (
        <div className={s.hint}>{t('share.chat.scopeHint')}</div>
      )}
      {(messages.length > 0 || streamingText) && (
        // A log: each reply is read out once it is whole. The streaming bubble is hidden
        // from that, or every fragment would be announced as it arrived (WCAG 4.1.3).
        <div className="kt-share-chat-list" ref={listRef} role="log" aria-live="polite">
          {messages.map((m, i) => (
            <div key={i} className={m.role === 'user' ? 'kt-share-chat-msg is-user' : 'kt-share-chat-msg'}>
              {m.content}
            </div>
          ))}
          {busy && <div className="kt-share-chat-msg is-pending" aria-hidden="true">{streamingText || '…'}</div>}
        </div>
      )}
      {error && <div className="kt-share-note-error" role="alert">{error}</div>}
      {about.length > 0 && (
        <div className={s.about}>
          <span>{t('share.chat.about')}</span>
          {about.map(a => (
            <b key={`${a.kind}:${a.name}`} title={a.name}>{a.name}</b>
          ))}
          <button type="button" onClick={() => { setAbout([]); inputRef.current?.focus() }} aria-label={t('share.chat.clearSelection')}><X size={12} /></button>
        </div>
      )}
      {missed && <div className={s.hint}>{t('share.chat.missed')}</div>}
      <form onSubmit={send} className="kt-share-chat-form">
        <input
          ref={inputRef}
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder={about.length ? t('share.chat.placeholderSelection') : t('share.chat.placeholder')}
          maxLength={4000}
          aria-label={t('share.chat.inputLabel')}
          readOnly={busy}
        />
        {/* Pointing needs a pointer and room to drag; a phone asks in words. */}
        {window.innerWidth >= 800 && (
          <button type="button" className={s.pick} onClick={() => { setMissed(false); setPicking(true) }} disabled={busy} aria-label={t('share.chat.pickLabel')} title={t('share.chat.pickTitle')}>
            <SquareDashedMousePointer size={14} />
          </button>
        )}
        <button type="submit" disabled={busy || (!input.trim() && about.length === 0)}>
          {busy ? '...' : t('share.chat.send')}
        </button>
      </form>
    </div>
  )
}
