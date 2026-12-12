import { useEffect, useRef, useState } from 'react'
import { MessageSquare, SquareDashedMousePointer, X } from 'lucide-react'
import { streamShareChatMessage } from '../../api/client'
import { askCandidates, selectionOf, withAbout } from './askSelection'
import s from './ShareChatWidget.module.css'

/**
 * Public read-only Q&A assistant (ADR-0098). Answers only from this share's own data —
 * the server injects exactly what `GET /share/node/{token}` already returns as context,
 * nothing more. Stateless per request: this widget is the only place a "conversation"
 * exists, sent back in full on every question (same shape the LLM APIs already need).
 * No i18n here, matching the rest of `components/share/` — a public page rendered for a
 * guest with no session (see i18nCoverage.test.js's exclusion for this directory).
 *
 * It is a dock, not a section (ADR-0157). Sat in the scroll flow it was one bare input
 * between two blocks of content, which reads as a comment box for whatever is above it;
 * and a question is asked *about* what you are looking at, so the control has to stay
 * reachable while you look. `open` is lifted so the page's section nav can raise it —
 * removing it from the flow must not remove it from the page's own table of contents.
 */
export default function ShareChatWidget({ token, open, onOpenChange }) {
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

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
  }, [messages, streamingText])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    // Escape leaves the nearest thing first: the selection mode, then the dock.
    const onKey = (e) => { if (e.key === 'Escape') (picking ? setPicking(false) : onOpenChange(false)) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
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
      const msg = err.message || 'Could not reach the assistant'
      setError(msg === 'PIN verification required' ? 'Your session expired — please refresh the page.' : msg)
    } finally {
      setStreamingText('')
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button type="button" className={s.launcher} onClick={() => onOpenChange(true)} aria-label="Ask a question about this page">
        <MessageSquare size={14} />
        <span>ASK</span>
        {messages.length > 0 && <b>{messages.filter(m => m.role === 'user').length}</b>}
      </button>
    )
  }

  if (picking) {
    const r = box && { left: Math.min(box.x0, box.x1), top: Math.min(box.y0, box.y1), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }
    return (
      // The whole window, above the page: the drag belongs to the selection and never
      // reaches the map under it, which would otherwise pan.
      <div className={s.picker} onMouseDown={startBox} onMouseMove={moveBox} onMouseUp={endBox} role="application" aria-label="Drag a box over what you want to ask about">
        {r && <div className={s.box} style={r} />}
        <div className={s.pickerHint}>
          Drag a box over what you want to ask about
          <button type="button" onMouseDown={e => e.stopPropagation()} onClick={() => setPicking(false)}>Cancel</button>
        </div>
      </div>
    )
  }

  return (
    <div className={s.dock} role="dialog" aria-label="Ask a question about this page" onClick={e => e.stopPropagation()}>
      <div className={s.head}>
        <MessageSquare size={13} />
        <span>ASK A QUESTION</span>
        <button type="button" onClick={() => onOpenChange(false)} aria-label="Close"><X size={14} /></button>
      </div>

      {messages.length === 0 && !streamingText && (
        <div className={s.hint}>Answers come only from what this page already shows.</div>
      )}
      {(messages.length > 0 || streamingText) && (
        <div className="kt-share-chat-list" ref={listRef}>
          {messages.map((m, i) => (
            <div key={i} className={m.role === 'user' ? 'kt-share-chat-msg is-user' : 'kt-share-chat-msg'}>
              {m.content}
            </div>
          ))}
          {busy && <div className="kt-share-chat-msg is-pending">{streamingText || '…'}</div>}
        </div>
      )}
      {error && <div className="kt-share-note-error">{error}</div>}
      {about.length > 0 && (
        <div className={s.about}>
          <span>About</span>
          {about.map(a => (
            <b key={`${a.kind}:${a.name}`} title={a.name}>{a.name}</b>
          ))}
          <button type="button" onClick={() => setAbout([])} aria-label="Clear the selection"><X size={12} /></button>
        </div>
      )}
      {missed && <div className={s.hint}>Nothing there to ask about. Try a project, a task or a decision.</div>}
      <form onSubmit={send} className="kt-share-chat-form">
        <input
          ref={inputRef}
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder={about.length ? 'Ask about the selection...' : 'Ask about this project...'}
          maxLength={4000}
          aria-label="Ask a question"
          disabled={busy}
        />
        {/* Pointing needs a pointer and room to drag; a phone asks in words. */}
        {window.innerWidth >= 800 && (
          <button type="button" className={s.pick} onClick={() => { setMissed(false); setPicking(true) }} disabled={busy} aria-label="Select part of the page to ask about" title="Select part of the page">
            <SquareDashedMousePointer size={14} />
          </button>
        )}
        <button type="submit" disabled={busy || (!input.trim() && about.length === 0)}>
          {busy ? '...' : 'ASK'}
        </button>
      </form>
    </div>
  )
}
