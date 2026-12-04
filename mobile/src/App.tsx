import { useState } from 'react'
import VoiceView from './features/voice/VoiceView'

export default function App() {
  const [active, setActive] = useState<'tasks' | 'voice'>('tasks')
  return <>
    <header>Smart Warehouse</header>
    {active === 'tasks' ? <main><h2>Мои задания</h2><p>Здесь появится список заданий оператора.</p></main> : <main><VoiceView/></main>}
    <nav aria-label="Разделы приложения">
      <button type="button" onClick={() => setActive('tasks')} className={active === 'tasks' ? 'selected' : ''} aria-current={active === 'tasks' ? 'page' : undefined}>Задания</button>
      <button type="button" onClick={() => setActive('voice')} className={active === 'voice' ? 'selected' : ''} aria-current={active === 'voice' ? 'page' : undefined}>Голос</button>
    </nav>
  </>
}
