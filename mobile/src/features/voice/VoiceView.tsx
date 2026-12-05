import { useEffect, useRef, useState, type FormEvent } from 'react'
import { isRussianTtsAvailable, listenOnce, openTtsInstall, speak, stopListening, stopSpeaking, VoiceError } from './speech'
import { addToHistory, loadHistory, saveHistory, type HistoryItem } from './history'
import { EXTRA_HINTS, HINT_PHRASE, runVoiceQuery, type VoiceResult } from './voiceQuery'
import { WaveIcon } from '../../components/BrandIcons'
import VoiceSettingsPanel from './VoiceSettingsPanel'
import './voice.css'

export default function VoiceView() {
  const [listening, setListening] = useState(false)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<VoiceResult | null>(null)
  const [error, setError] = useState('')
  const [manual, setManual] = useState('')
  const [ttsMissing, setTtsMissing] = useState(false)
  const [history, setHistory] = useState<HistoryItem[]>(() => loadHistory())
  const last = useRef<VoiceResult | null>(null)
  const request = useRef(0)
  const mounted = useRef(true)
  const active = (id: number) => mounted.current && request.current === id
  const columnTitle = result?.intent === 'product' ? 'Ячейка / товар' : result?.intent === 'tasks' ? 'Задание' : 'Товар'
  const stateText = listening ? 'Слушаю…' : loading ? 'Запрашиваю остатки…' : 'Готов'

  useEffect(() => {
    mounted.current = true
    void isRussianTtsAvailable().then(available => { if (mounted.current) setTtsMissing(!available) })
    return () => { mounted.current = false; request.current++; void stopListening(); void stopSpeaking() }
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
      const response = await runVoiceQuery(phrases, last.current)
      if (!active(id)) return
      setResult(response)
      if (response.intent !== 'repeat') {
        last.current = response
        if (response.status !== 'error') setHistory(current => saveHistory(addToHistory(current, response)))
      }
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
      <p className="voice__hint">Нажмите кнопку и скажите:<br/>«{HINT_PHRASE}»</p>
      <p className="voice__extra">Ещё: {EXTRA_HINTS.map(h => <span key={h}>«{h}» </span>)}«Повтори»</p>
    </header>
    <button className={['mic', listening && 'mic--active', loading && 'mic--busy'].filter(Boolean).join(' ')}
      disabled={loading} aria-label={listening ? 'Остановить' : 'Говорить'} data-testid="voice-mic" onClick={onMic}>
      <WaveIcon size={68}/>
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
      {result.status === 'error' ? <button type="button" className="link" disabled={loading || listening} onClick={() => void handle([result.heard], ++request.current)}>Повторить запрос</button> : <button type="button" className="link" onClick={() => say(result.answer)}>🔊 Повторить ответ</button>}
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
    {history.length > 0 && <section className="voice-history" aria-label="Последние запросы">
      <h2>Последние запросы</h2>
      <ul>{history.map(item => <li key={item.at + item.phrase}>
        <button type="button" className="voice-history__item" disabled={loading || listening}
          onClick={() => void handle([item.phrase], ++request.current)}>
          <span className="voice-history__phrase">«{item.phrase}»</span>
          {item.subject && <span className="voice-history__subject">{item.subject}</span>}
        </button>
      </li>)}</ul>
    </section>}
    <VoiceSettingsPanel/>
    {ttsMissing && <p className="warn">Русский голос для озвучки не установлен. <button className="link" type="button" onClick={() => void openTtsInstall()}>Установить</button></p>}
  </section>
}
