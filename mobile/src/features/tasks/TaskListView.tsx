import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, getPendingTasks } from '../../api'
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
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const alive = useRef(true)

  const load = useCallback(async (silent = false) => {
    if (inFlight.current) return
    inFlight.current = true
    if (!silent) setLoading(true)
    try {
      const [taskList, productList, cellList] = await Promise.all([
        getPendingTasks(),
        api<Product[]>('/api/products'),
        api<Cell[]>('/api/cells')
      ])
      if (!alive.current) return
      setTasks(taskList)
      setProducts(productList)
      setCells(cellList)
      setError('')
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'Не удалось загрузить задания')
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

  const pendingTasks = useMemo(() => tasks.filter((task) => task.status === 'pending'), [tasks])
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
    <main className="tasks-view">
      <div className="toolbar">
        <h2>Мои задания</h2>
        <button className="refresh" type="button" disabled={loading} onClick={() => void load()}>
          {loading ? 'Загрузка…' : 'Обновить'}
        </button>
      </div>

      {error && <p className="error">{error}</p>}

      {!loading && !error && pendingTasks.length === 0 && <p className="empty">Нет активных заданий.</p>}

      {pendingTasks.map((task) => (
        <button key={task.id} className="task-card" type="button" onClick={() => selectTask(task)}>
          <span className="task-head">
            <span className={`badge ${task.type}`}>{TASK_TYPE_LABELS[task.type]}</span>
            <span className="quantity">{task.planned_quantity} {productUnit(task)}</span>
          </span>
          <strong>{productName(task)}</strong>
          <span className="route">
            <span>Из: {cellAddress(task.from_cell_id)}</span>
            <span>В: {cellAddress(task.to_cell_id)}</span>
          </span>
        </button>
      ))}
    </main>
  )
}
