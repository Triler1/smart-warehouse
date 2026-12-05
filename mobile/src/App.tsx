import { useState } from 'react'
import VoiceView from './features/voice/VoiceView'
import TaskDetailView from './features/tasks/TaskDetailView'
import TaskListView from './features/tasks/TaskListView'
import type { TaskDisplay } from './features/tasks/types'
import { TaskIcon, WaveIcon } from './components/BrandIcons'
import brandMark from './assets/4stack.svg'

export default function App() {
  const [active, setActive] = useState<'tasks' | 'voice'>('tasks')
  const [selected, setSelected] = useState<TaskDisplay | null>(null)
  const [listKey, setListKey] = useState(0)

  function switchTab(tab: 'tasks' | 'voice') {
    setActive(tab)
    setSelected(null)
  }

  function handleCompleted() {
    setSelected(null)
    setListKey((key) => key + 1)
  }

  return <>
    {active === 'voice' ? <header className="mobile-bar"><h1>Голосовой помощник</h1></header> : selected && <header className="mobile-bar"><div className="mobile-brand"><img src={brandMark} alt=""/><span><b>4</b>Stack</span></div></header>}
    {active === 'tasks'
      ? selected
        ? <TaskDetailView selection={selected} onBack={() => setSelected(null)} onCompleted={handleCompleted}/>
        : <TaskListView key={listKey} onSelect={setSelected}/>
      : <main className="voice-main"><VoiceView/></main>}
    <nav aria-label="Разделы приложения">
      <button type="button" onClick={() => switchTab('tasks')} className={active === 'tasks' ? 'selected' : ''} aria-current={active === 'tasks' ? 'page' : undefined}><TaskIcon/><span>Задания</span></button>
      <button type="button" onClick={() => switchTab('voice')} className={active === 'voice' ? 'selected' : ''} aria-current={active === 'voice' ? 'page' : undefined}><WaveIcon/><span>Голосовой помощник</span></button>
    </nav>
  </>
}
