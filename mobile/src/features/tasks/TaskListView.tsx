import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, friendlyError } from '../../api'
import type { Cell, Product, TaskDisplay, WarehouseTask } from './types'
import { TASK_TYPE_LABELS } from './types'
import './tasks.css'

interface Props {
  onSelect: (selection: TaskDisplay) => void
}

export default function TaskListView({ onSelect }: Props) {
  const [tasks, setTasks] = useState<WarehouseTask[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [cells, setCells] = useState<Cell[]>([])
  const [operations, setOperations] = useState<{ task_id: number; actual_quantity: number }[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const alive = useRef(true)

  const load = useCallback(async (silent = false) => {
    if (inFlight.current) return
    inFlight.current = true
    if (!silent) setLoading(true)
    try {
      const [taskList, productList, cellList, operationList] = await Promise.all([
        api<WarehouseTask[]>('/api/tasks'),
        api<Product[]>('/api/products'),
        api<Cell[]>('/api/cells'),
        api<{ task_id: number; actual_quantity: number }[]>('/api/operations').catch(() => [])
      ])
      if (!alive.current) return
      setTasks(taskList ?? [])
      setProducts(productList ?? [])
      setCells(cellList ?? [])
      setOperations(operationList ?? [])
      setError('')
    } catch (e) {
      if (alive.current) setError(friendlyError(e, 'Не удалось загрузить задания'))
    } finally {
      inFlight.current = false
      if (alive.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    alive.current = true
    void load()
    const timer = window.setInterval(() => void load(true), 3000)
    return () => {
      alive.current = false
      window.clearInterval(timer)
    }
  }, [load])

  const pendingTasks = useMemo(() => tasks.filter((task) => task.status === 'pending').sort((a,b) => b.id - a.id), [tasks])
  const completedTasks = useMemo(() => tasks.filter((task) => task.status === 'completed').sort((a,b) => b.id - a.id).slice(0,3), [tasks])
  const facts = useMemo(() => new Map(operations.map(operation => [operation.task_id, operation.actual_quantity])), [operations])
  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products])
  const cellById = useMemo(() => new Map(cells.map((cell) => [cell.id, cell])), [cells])

  function productName(task: WarehouseTask) {
    return productById.get(task.product_id)?.name ?? `Товар #${task.product_id}`
  }

  function productUnit(task: WarehouseTask) {
    return productById.get(task.product_id)?.unit || 'шт.'
  }

  function cellAddress(id: number | null) {
    if (id === null) return '—'
    return cellById.get(id)?.address ?? `Ячейка #${id}`
  }

  function selectTask(task: WarehouseTask) {
    onSelect({
      task,
      productName: productName(task),
      unit: productUnit(task),
      fromAddress: cellAddress(task.from_cell_id),
      toAddress: cellAddress(task.to_cell_id)
    })
  }

  return (
    <>
      <header className="mobile-bar tasks-toolbar">
        <h1>Мои задания</h1>
        <button className="refresh" type="button" disabled={loading} onClick={() => void load()}>
          {loading ? 'Загрузка…' : '⟳ Обновить'}
        </button>
      </header>
    <main className="tasks-view task-list">
      {error && <div className="connection-card" role="alert"><strong>{error}</strong><button type="button" onClick={() => void load()}>Повторить</button></div>}

      {!loading && !error && pendingTasks.length === 0 && <p className="empty">Нет активных заданий.</p>}

      {pendingTasks.map((task) => (
        <button key={task.id} className="task-card" type="button" onClick={() => selectTask(task)}>
          <span className="task-head">
            <span className={`badge ${task.type}`}>{TASK_TYPE_LABELS[task.type]}</span>
            <span className="badge pending">Новое</span>
          </span>
          <strong>{productName(task)}</strong>
          <span className="route">
            {task.from_cell_id !== null && <span>Откуда <b>{cellAddress(task.from_cell_id)}</b></span>}
            {task.to_cell_id !== null && <span>Куда <b>{cellAddress(task.to_cell_id)}</b></span>}
            <span>План <b>{task.planned_quantity} {productUnit(task)}</b></span>
          </span>
        </button>
      ))}
      {completedTasks.map(task => <article key={task.id} className="task-card completed-card">
        <span className="task-head"><span className="badge completed">Выполнено</span></span>
        <strong>{productName(task)}</strong>
        <span className="route">
          {task.from_cell_id !== null && <span>Откуда <b>{cellAddress(task.from_cell_id)}</b></span>}
          {task.to_cell_id !== null && <span>Куда <b>{cellAddress(task.to_cell_id)}</b></span>}
          <span>{facts.has(task.id) ? 'Факт' : 'План'} <b>{facts.get(task.id) ?? task.planned_quantity} {productUnit(task)}</b></span>
        </span>
      </article>)}
    </main>
    </>
  )
}
