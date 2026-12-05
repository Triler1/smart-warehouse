import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import DeskIcon from './components/DeskIcon'
import InventoryView from './views/InventoryView'
import WarehouseView from './views/WarehouseView'
import ActivityView from './views/ActivityView'
import { baseUrl } from './api'
import { createTask, createWarehouse, loadActivity, loadInventory, type Activity, type CreateTaskRequest, type EntityId, type Inventory, type Page } from './warehouse'
import brandMark from './assets/4stack.svg'

const sections = [
  { id: 'products', label: 'Товары', icon: 'products' },
  { id: 'tasks', label: 'Задания', icon: 'tasks' },
  { id: 'warehouse', label: 'Карта склада', icon: 'map' },
  { id: 'operations', label: 'Журнал', icon: 'operations' }
] as const

const refreshIntervalMs = 3000
const syncTime = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit', second: '2-digit' })

function errorMessage(error: unknown) {
  if (error instanceof TypeError) return 'Нет соединения с сервером'
  if (error instanceof Error && error.name === 'TimeoutError') return 'Сервер не ответил за 8 секунд'
  return error instanceof Error ? error.message : 'Не удалось получить данные'
}

export default function App() {
  const [page, setPage] = useState<Page>('products')
  const [selectedProduct, setSelectedProduct] = useState<EntityId | null>(null)
  const [mapCell, setMapCell] = useState<EntityId | null>(null)
  const [mapProduct, setMapProduct] = useState<EntityId | null>(null)
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [activity, setActivity] = useState<Activity | null>(null)
  const [inventoryError, setInventoryError] = useState('')
  const [activityError, setActivityError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [creating, setCreating] = useState(false)
  const [inventoryUpdatedAt, setInventoryUpdatedAt] = useState<number | null>(null)
  const [activityUpdatedAt, setActivityUpdatedAt] = useState<number | null>(null)
  const refreshInFlight = useRef<Promise<void> | null>(null)
  const creationInFlight = useRef(false)
  const main = useRef<HTMLElement>(null)
  const warehouse = useMemo(() => inventory && createWarehouse(inventory), [inventory])
  const activityPage = page === 'tasks' || page === 'operations'
  const currentError = inventoryError || (activityPage ? activityError : '')
  const currentReady = warehouse !== null && (!activityPage || activity !== null)
  const openTasks = activity?.tasks.filter(task => task.status === 'pending').length ?? 0
  const lastUpdatedAt = activityPage
    ? inventoryUpdatedAt !== null && activityUpdatedAt !== null ? Math.min(inventoryUpdatedAt, activityUpdatedAt) : null
    : inventoryUpdatedAt
  const updatedTime = lastUpdatedAt === null ? null : syncTime.format(lastUpdatedAt)

  const refresh = useCallback((foreground: boolean) => {
    if (creationInFlight.current) return Promise.resolve()
    if (foreground) setRefreshing(true)
    if (refreshInFlight.current) return refreshInFlight.current

    const request = Promise.all([
      loadInventory().then(snapshot => {
        setInventory(snapshot)
        setInventoryUpdatedAt(Date.now())
        setInventoryError('')
      }).catch(error => setInventoryError(errorMessage(error))),
      loadActivity().then(snapshot => {
        setActivity(snapshot)
        setActivityUpdatedAt(Date.now())
        setActivityError('')
      }).catch(error => setActivityError(errorMessage(error)))
    ]).then(() => {}).finally(() => {
      refreshInFlight.current = null
      setRefreshing(false)
    })
    refreshInFlight.current = request
    return request
  }, [])

  const submitTask = useCallback(async (request: CreateTaskRequest) => {
    if (creationInFlight.current) throw new Error('Задание уже отправляется.')
    creationInFlight.current = true
    setCreating(true)
    try {
      // Complete any pending read before starting the write to avoid replacing a new task with an older list.
      await refreshInFlight.current
      const task = await createTask(request)
      // A successful POST creates a task only. Inventory remains the latest server snapshot.
      setActivity(previous => previous && ({
        ...previous,
        tasks: [task, ...previous.tasks.filter(item => item.id !== task.id)]
      }))
      return task
    } finally {
      creationInFlight.current = false
      setCreating(false)
    }
  }, [])

  useEffect(() => {
    void refresh(true)
    const timer = window.setInterval(() => { void refresh(false) }, refreshIntervalMs)
    const onFocus = () => { void refresh(false) }
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [refresh])
  useEffect(() => {
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [page])

  function openMap(cellId?: EntityId, productId?: EntityId) {
    setMapCell(cellId ?? warehouse?.cells[0]?.id ?? null)
    setMapProduct(productId ?? null)
    setPage('warehouse')
  }

  function openProduct(productId: EntityId) {
    setSelectedProduct(productId)
    setPage('products')
  }

  function openSection(destination: Page) {
    if (destination === 'warehouse' && page !== 'warehouse') openMap()
    else setPage(destination)
  }

  return (
    <div className={'app-shell' + (page === 'products' && currentReady && !currentError ? ' inventory-layout' : '')}>
      <aside className="sidebar">
        <div className="brand" aria-label="4Stack">
          <img className="brand-sign" src={brandMark} alt=""/>
          <span><b>4</b>Stack</span>
        </div>
        <nav aria-label="Разделы рабочего места">
          {sections.map(section => (
            <button key={section.id} type="button" aria-label={section.label} title={section.label}
                    aria-current={page === section.id ? 'page' : undefined}
                    onClick={() => openSection(section.id)}>
              <DeskIcon name={section.icon} /><span className="nav-name">{section.label}</span>
              {section.id === 'tasks' && activity && !activityError && <span className="nav-count">{openTasks}</span>}
            </button>
          ))}
        </nav>
        <div className="operator">
          <span className="operator-icon"><DeskIcon name="user"/></span>
          <div><strong>Оператор склада</strong><small>Hack iN Home 2026</small></div>
        </div>
      </aside>
      <div className="workspace">
        <header className="workspace-bar">
          <div className="facility"><DeskIcon name="warehouse"/><span>Основной склад</span></div>
          <div className="server-controls">
            <span className={'data-source' + (currentError ? ' disconnected' : currentReady ? ' connected' : '')} role="status" title={baseUrl}>
              <i/>{refreshing ? 'Загрузка…' : currentError ? 'Ошибка загрузки' : currentReady ? 'Подключено' : 'Подключение…'}
            </span>
            {lastUpdatedAt !== null && <time className="sync-time" dateTime={new Date(lastUpdatedAt).toISOString()}
              title="Время последнего успешного обновления (МСК). Автообновление каждые 3 секунды.">{updatedTime}</time>}
            <button className="refresh-button" type="button" title="Получить актуальные остатки и задания с сервера" disabled={refreshing || creating} onClick={() => void refresh(true)}><DeskIcon name="operations"/>Обновить</button>
          </div>
        </header>
        <main ref={main} className="workspace-content" tabIndex={-1}>
          {currentError && <section className="connection-message" role="alert">
            <strong>{currentReady ? 'Показаны последние загруженные данные' : 'Не удалось загрузить данные'}</strong>
            <p>{currentError} · {baseUrl}</p>
            <p>{currentReady ? 'Последние данные на ' + updatedTime + '. Повторяем подключение автоматически.' : 'Повторяем подключение автоматически.'}</p>
            {!currentReady && <button className="btn btn-primary" disabled={refreshing} onClick={() => void refresh(true)}>Повторить</button>}
          </section>}
          {!currentReady && !currentError && <section className="connection-message" role="status"><strong>Загружаем данные склада…</strong></section>}
          {currentReady && warehouse && (
            page === 'products' ? <InventoryView warehouse={warehouse} selectedId={selectedProduct} onSelect={setSelectedProduct} onMap={openMap}/>
            : page === 'warehouse' ? <WarehouseView warehouse={warehouse} initialCell={mapCell} initialProduct={mapProduct} onProduct={openProduct}
                tasks={activity?.tasks ?? []} activityAvailable={activity !== null && !activityError}
                canCreate={activity !== null && !activityError && !refreshing && !creating && !inventoryError && warehouse.products.length > 0}
                onCreate={submitTask} onTasks={() => setPage('tasks')}/>
            : activity && <ActivityView key={page} warehouse={warehouse} activity={activity} journal={page === 'operations'}
                canCreate={!refreshing && !creating && !currentError && warehouse.products.length > 0 && warehouse.cells.length > 0}
                onCreate={submitTask} onMap={openMap} onProduct={openProduct}/>
          )}
        </main>
      </div>
    </div>
  )
}
