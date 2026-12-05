import { Fragment, useState } from 'react'
import DeskIcon from '../components/DeskIcon'
import TaskDialog from '../components/TaskDialog'
import { number, operationNames, type Activity, type CreateTaskRequest, type EntityId, type Task, type Warehouse } from '../warehouse'

interface Props {
  warehouse: Warehouse
  activity: Activity
  journal: boolean
  canCreate: boolean
  onCreate: (request: CreateTaskRequest) => Promise<Task>
  onMap: (cellId: EntityId) => void
  onProduct: (productId: EntityId) => void
}

const statusNames = { pending: 'Открыто', completed: 'Выполнено' }
const time = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' })
const day = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short' })

export default function ActivityView({ warehouse, activity, journal, canCreate, onCreate, onMap, onProduct }: Props) {
  const [filter, setFilter] = useState<'all' | Task['status']>('all')
  const [showDialog, setShowDialog] = useState(false)
  const [createdTask, setCreatedTask] = useState<number | null>(null)
  const { tasks, operations } = activity
  const openTasks = tasks.filter(task => task.status === 'pending').length
  const statusFilters = [
    { id: 'all', title: 'Все', count: tasks.length },
    { id: 'pending', title: 'Открытые', count: openTasks },
    { id: 'completed', title: 'Выполненные', count: tasks.length - openTasks }
  ] as const
  const rows = journal
    ? operations.map(operation => ({ ...operation, quantity: operation.actual_quantity, status: 'completed' as const }))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || b.id - a.id)
    : tasks.filter(task => filter === 'all' || task.status === filter)
      .map(task => ({ ...task, quantity: task.planned_quantity })).sort((a, b) => b.id - a.id)

  return <>
    <div className="page-heading">
      <h1>{journal ? 'Журнал операций' : 'Задания кладовщику'}</h1>
      {!journal && <button className="btn btn-primary" title="Создать складское задание: размещение, перемещение или отбор" disabled={!canCreate} onClick={() => { setCreatedTask(null); setShowDialog(true) }}>
        <DeskIcon name="plus"/>Создать задание
      </button>}
    </div>
    {createdTask !== null && <div className="task-notice" role="status">
      <DeskIcon name="check"/><span>Задание № {String(createdTask).padStart(3, '0')} создано.</span>
      <button type="button" aria-label="Закрыть уведомление" onClick={() => setCreatedTask(null)}><DeskIcon name="close"/></button>
    </div>}
    <section className="surface activity-surface">
      {!journal ? <div className="tab-strip" role="group" aria-label="Статус задания">
        {statusFilters.map(option => <button key={option.id} aria-pressed={filter === option.id} onClick={() => setFilter(option.id)}>
          {option.title} <span>{option.count}</span></button>)}
      </div> : <div className="section-title"><h2>Подтверждения</h2><span className="counter">{rows.length}</span></div>}
      <div className="table-wrap"><table className="activity-table">
        <thead><tr><th>{journal ? 'Время, МСК' : 'Задание'}</th><th>Операция и товар</th><th>Адреса</th><th className="numeric">{journal ? 'Факт' : 'План'}</th>{!journal && <th>Статус</th>}</tr></thead>
        <tbody>
          {rows.map(task => {
            const product = warehouse.getProduct(task.product_id)
            return <tr key={task.id}>
              <td>{journal ? <><strong className="time mono">{time.format(new Date(task.created_at))}</strong><small className="subline">{day.format(new Date(task.created_at))}</small></> : <span className="item-code mono">№ {String(task.id).padStart(3, '0')}</span>}</td>
              <td><div className="operation-cell"><span className={'op-icon op-' + task.type}><DeskIcon name={task.type}/></span>
                <span><strong>{operationNames[task.type]}</strong>
                  {product ? <button className="inline-link" title={'Открыть карточку: ' + product.name} onClick={() => onProduct(task.product_id)}>{product.name}</button> : <small className="subline">Товар № {task.product_id}</small>}
                </span></div></td>
              <td><div className="route">
                {[task.from_cell_id, task.to_cell_id].map((id, index) => {
                  const cell = id !== null ? warehouse.getCell(id) : undefined
                  return <Fragment key={index}>
                    {index === 1 && task.from_cell_id !== null && id !== null && <DeskIcon name="arrow"/>}
                    {cell ? <button className="address" title={'Открыть ячейку ' + cell.address + ' на карте'} aria-label={'Открыть ячейку ' + cell.address} onClick={() => onMap(cell.id)}>{cell.address}</button> : id !== null && <small className="mono muted">№ {id}</small>}
                  </Fragment>
                })}
              </div></td>
              <td className="numeric amount">{number(task.quantity)} <small className="quantity-unit">{product?.unit ?? 'ед.'}</small></td>
              {!journal && <td><span className={'task-status ' + task.status}><DeskIcon name={task.status === 'completed' ? 'check' : 'clock'}/>{statusNames[task.status]}</span></td>}
            </tr>
          })}
          {!rows.length && <tr><td colSpan={journal ? 4 : 5} className="empty-message"><DeskIcon name={journal ? 'operations' : 'tasks'}/><strong>{journal ? 'Подтверждённых операций пока нет' : 'Заданий с таким статусом нет'}</strong>{!journal && <button className="btn btn-secondary" type="button" disabled={!canCreate} onClick={() => { setCreatedTask(null); setShowDialog(true) }}>Создать задание</button>}</td></tr>}
        </tbody>
      </table></div>
    </section>
    {!journal && showDialog && <TaskDialog warehouse={warehouse} tasks={tasks} onCreate={onCreate}
      onClose={() => setShowDialog(false)}
      onCreated={task => { setCreatedTask(task.id); setFilter(task.status); setShowDialog(false) }}/>}
  </>
}
