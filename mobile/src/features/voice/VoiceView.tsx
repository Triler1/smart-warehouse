import { useEffect, useRef, useState, type FormEvent } from 'react'
import { isRussianTtsAvailable, listenOnce, openTtsInstall, speak, stopListening, VoiceError } from './speech'
import { EXTRA_HINTS, HINT_PHRASE, runVoiceQuery, type VoiceResult } from './voiceQuery'
import './voice.css'

export default function VoiceView() {
  const [listening, setListening] = useState(false)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<VoiceResult | null>(null)
  const [error, setError] = useState('')
  const [manual, setManual] = useState('')
  const [ttsMissing, setTtsMissing] = useState(false)
  const request = useRef(0)
  const mounted = useRef(true)
  const active = (id: number) => mounted.current && request.current === id
  const columnTitle = result?.intent === 'product' ? 'Ячейка / товар' : result?.intent === 'tasks' ? 'Задание' : 'Товар'
  const stateText = listening ? 'Слушаю…' : loading ? 'Запрашиваю остатки…' : 'Готов'

  useEffect(() => {
    mounted.current = true
    void isRussianTtsAvailable().then(available => { if (mounted.current) setTtsMissing(!available) })
    return () => { mounted.current = false; request.current++; void stopListening() }
  }, [])

  async function say(text: string) {
    try {
      await speak(text)
    } catch (e) {
      if (mounted.current) setError('Не удалось озвучить ответ: ' + (e instanceof Error ? e.message : String(e)))
    }
  }

  async function handle(phrases: string[], id: number) {
    setLoading(true)
    setError('')
    try {
      const response = await runVoiceQuery(phrases)
      if (!active(id)) return
      setResult(response)
      void say(response.answer)
    } catch (e) {
      if (active(id)) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (active(id)) setLoading(false)
    }
  }

  async function onMic() {
    if (listening) {
      request.current++
      setListening(false)
      await stopListening()
      return
    }
    const id = ++request.current
    setError('')
    setListening(true)
    try {
      const phrases = await listenOnce()
      if (!active(id)) return
      setListening(false)
      await handle(phrases, id)
    } catch (e) {
      if (!active(id)) return
      setListening(false)
      const msg = e instanceof VoiceError ? e.message : 'Ошибка: ' + (e instanceof Error ? e.message : String(e))
      setError(msg)
      setResult(null)
      await say(msg)
    }
  }

  async function onManual(event: FormEvent) {
    event.preventDefault()
    const text = manual.trim()
    if (text && !loading && !listening) await handle([text], ++request.current)
  }

  return <section className="voice">
    <header className="voice__head">
      <h1>Голосовой запрос</h1>
      <p className="voice__hint">Нажмите микрофон и скажите: «{HINT_PHRASE}»</p>
      <p className="voice__extra">Ещё: {EXTRA_HINTS.map(h => <span key={h}>«{h}» </span>)}</p>
    </header>
    <button className={['mic', listening && 'mic--active', loading && 'mic--busy'].filter(Boolean).join(' ')}
      disabled={loading} aria-label={listening ? 'Остановить' : 'Говорить'} data-testid="voice-mic" onClick={onMic}>
      <svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true"><path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2Z"/></svg>
    </button>
    <p className="voice__state" role="status">{stateText}</p>
    <form className="manual" onSubmit={onManual}>
      <input value={manual} onChange={event => setManual(event.target.value)} placeholder="или введите фразу: А-1-1, где лежит шампунь…" aria-label="Фраза вручную"/>
      <button type="submit" disabled={loading || listening || !manual.trim()}>Найти</button>
    </form>
    {result && <div className={'result result--' + result.status} data-testid="voice-result">
      <dl className="result__meta">
        <div><dt>Распознано</dt><dd>«{result.heard || '—'}»</dd></div>
        <div><dt>{result.subjectLabel}</dt><dd className="result__addr" data-testid="voice-address">{result.subject ?? 'не определён'}</dd></div>
      </dl>
      {!!result.lines.length && <table className="result__table">
        <thead><tr><th>{columnTitle}</th><th className="num">Кол-во</th></tr></thead>
        <tbody>{result.lines.map(line => <tr key={line.key}>
          <td><div className="line__title">{line.title}</div>{line.subtitle && <div className="line__sub">{line.subtitle}</div>}</td>
          <td className="num" data-testid="voice-qty">{line.quantity ?? ''}</td>
        </tr>)}</tbody>
      </table>}
      <p className="result__answer">{result.answer}</p>
      <button type="button" className="link" onClick={() => say(result.answer)}>🔊 Повторить ответ</button>
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
    {ttsMissing && <p className="warn">Русский голос для озвучки не установлен. <button className="link" type="button" onClick={() => void openTtsInstall()}>Установить</button></p>}
  </section>
}
