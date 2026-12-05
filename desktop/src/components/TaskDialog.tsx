import { useEffect, useRef, useState, type FormEvent } from 'react'
import DeskIcon from './DeskIcon'
import { number, operationNames, placementOptions, type CreateTaskRequest, type EntityId, type OperationType, type Task, type Warehouse } from '../warehouse'

interface Props {
  warehouse: Warehouse
  tasks: Task[]
  initialCell?: EntityId
  onCreate: (request: CreateTaskRequest) => Promise<Task>
  onCreated: (task: Task) => void
  onClose: () => void
}

const types: OperationType[] = ['putaway', 'transfer', 'pick']
const optionValue = (id: EntityId | null) => id === null ? '' : JSON.stringify(id)

function optionId(items: { id: EntityId }[], value: string) {
  return items.find(item => optionValue(item.id) === value)?.id ?? null
}

export default function TaskDialog({ warehouse, tasks, initialCell, onCreate, onCreated, onClose }: Props) {
  const [type, setType] = useState<OperationType>('putaway')
  const [productId, setProductId] = useState<EntityId | null>(null)
  const [from, setFrom] = useState<EntityId | null>(null)
  const [to, setTo] = useState<EntityId | null>(initialCell ?? null)
  const [quantity, setQuantity] = useState('1')
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const submissionLock = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const product = productId === null ? undefined : warehouse.getProduct(productId)
  const requiresSource = type !== 'putaway'
  const requiresDestination = type !== 'pick'
  const locations = product ? warehouse.locationsFor(product.id) : []
  const stockByCell = new Map(locations.map(item => [item.cell.id, item.quantity]))
  const available = from === null ? 0 : stockByCell.get(from) ?? 0
  const count = Number(quantity)
  const validQuantity = Number.isSafeInteger(count) && count >= 1 && count <= 2147483647
  const placement = type === 'putaway' && product ? placementOptions(warehouse, tasks, product.id) : []
  const suggestions = validQuantity ? placement.filter(option => option.available >= count).slice(0, 3) : []
  const selectedPlacement = placement.find(option => option.cell.id === to)
  const query = search.trim().toLocaleLowerCase('ru')
  const visibleProducts = warehouse.products.filter(item => item.id === productId
    || [item.name, item.code, item.sku ?? '', String(item.id)].some(value => value.toLocaleLowerCase('ru').includes(query)))

  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
    return () => { if (element?.open) element.close() }
  }, [])

  function chooseType(next: OperationType) {
    setType(next)
    setError('')
    if (next === 'putaway') setFrom(null)
    if (next === 'pick') setTo(null)
    if (initialCell !== undefined) {
      if (next === 'putaway' && to === null) setTo(initialCell)
      if (next !== 'putaway' && from === null) {
        setFrom(initialCell)
        if (to === initialCell) setTo(null)
      }
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submissionLock.current) return
    if (!product) { setError('Выберите товар.'); return }
    if (requiresSource && (from === null || !warehouse.getCell(from))) {
      setError('Выберите исходную ячейку.'); return
    }
    if (requiresDestination && (to === null || !warehouse.getCell(to))) {
      setError('Выберите целевую ячейку.'); return
    }
    if (type === 'transfer' && from === to) {
      setError('Исходная и целевая ячейки должны различаться.'); return
    }
    if (!validQuantity) {
      setError('Введите целое количество от 1 до 2 147 483 647.'); return
    }
    const request: CreateTaskRequest = {
      type,
      product_id: product.id,
      from_cell_id: requiresSource ? from : null,
      to_cell_id: requiresDestination ? to : null,
      planned_quantity: count
    }
    submissionLock.current = true
    setSubmitting(true)
    setError('')
    let created: Task | null = null
    try {
      created = await onCreate(request)
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Не удалось создать задание.'
      setError(e instanceof TypeError || (e instanceof Error && e.name === 'TimeoutError')
        ? 'Ответ сервера не получен. Проверьте список заданий перед повторной отправкой.'
        : message)
    } finally {
      submissionLock.current = false
      setSubmitting(false)
    }
    if (created) onCreated(created)
  }

  return <dialog ref={dialog} className="task-dialog" aria-labelledby="task-dialog-title"
    onCancel={event => { event.preventDefault(); if (!submissionLock.current) onClose() }}>
    <form noValidate onSubmit={submit} onChange={() => setError('')}>
      <header className="task-dialog-header">
        <div><h2 id="task-dialog-title">Создать задание</h2><p>Параметры складской операции</p></div>
        <button type="button" disabled={submitting} className="task-dialog-close" aria-label="Закрыть форму" onClick={onClose}><DeskIcon name="close"/></button>
      </header>
      <div className="task-dialog-body">
        <fieldset disabled={submitting} className="task-fields">
          <div className="task-field">
            <span className="task-label">Операция</span>
            <div className="operation-choices" role="group" aria-label="Тип операции">
              {types.map(operation => <button key={operation} type="button" aria-pressed={type === operation} onClick={() => chooseType(operation)}>
                <DeskIcon name={operation}/>{operationNames[operation]}
              </button>)}
            </div>
          </div>
          <div className="task-field">
            <label htmlFor="task-product">Товар</label>
            <div className="task-product-search"><DeskIcon name="search"/>
              <input type="search" aria-label="Поиск товара для задания" placeholder="Название, SKU или штрихкод" value={search} onChange={e => setSearch(e.target.value)}/>
            </div>
            <select id="task-product" required value={optionValue(productId)}
              onChange={e => setProductId(optionId(warehouse.products, e.target.value))}>
              <option value="">Выберите товар</option>
              {visibleProducts.map(item => <option key={optionValue(item.id)} value={optionValue(item.id)}>
                {item.sku ? item.sku + ' · ' : ''}{item.name}{!item.sku && ' · ' + item.code}
              </option>)}
            </select>
            {visibleProducts.length === 0 && <small className="muted">По запросу ничего не найдено.</small>}
            {product && <small className="mono muted">{product.code}</small>}
          </div>
          <div className="task-route">
            {requiresSource && <div className="task-field">
              <label htmlFor="task-source">Откуда</label>
              <select id="task-source" required value={optionValue(from)} onChange={e => {
                const value = optionId(warehouse.cells, e.target.value)
                setFrom(value)
                if (value !== null && value === to) setTo(null)
              }}>
                <option value="">Исходная ячейка</option>
                {warehouse.cells.map(cell => <option key={optionValue(cell.id)} value={optionValue(cell.id)}>
                  {cell.address}{product && ' · ' + number(stockByCell.get(cell.id) ?? 0) + ' ' + product.unit}
                </option>)}
              </select>
              {product && from !== null && <small className="muted">В ячейке {number(available)} {product.unit}</small>}
            </div>}
            {requiresDestination && <div className="task-field">
              <label htmlFor="task-target">Куда</label>
              <select id="task-target" required value={optionValue(to)} onChange={e => setTo(optionId(warehouse.cells, e.target.value))}>
                <option value="">Целевая ячейка</option>
                {warehouse.cells.map(cell => <option key={optionValue(cell.id)} value={optionValue(cell.id)}
                  disabled={requiresSource && cell.id === from}>{cell.address}</option>)}
              </select>
              {selectedPlacement && <small className="muted">
                Доступно {number(selectedPlacement.available)} из {number(selectedPlacement.capacity)} ед.
                {selectedPlacement.incoming > 0 && ' · ожидается ' + number(selectedPlacement.incoming) + ' ед.'}
              </small>}
            </div>}
          </div>
          <div className="task-field">
            <label htmlFor="task-quantity">Плановое количество</label>
            <div className="task-quantity">
              <input id="task-quantity" type="number" inputMode="numeric" min="1" max="2147483647" step="1" required value={quantity} onChange={e => setQuantity(e.target.value)}/>
              <span>{product?.unit ?? 'ед.'}</span>
            </div>
          </div>
          {type === 'putaway' && product && validQuantity && <section className="placement-suggestions" aria-label="Рекомендации размещения">
            <div className="placement-heading">
              <h3>Рекомендуемые ячейки</h3>
              <p>С учётом остатков и открытых поступлений.</p>
            </div>
            {!placement.length
              ? <p className="quiet-note">В данных склада отсутствует вместимость ячеек.</p>
              : !suggestions.length
              ? <p className="quiet-note">Нет ячеек, в которых достаточно места для {number(count)} {product.unit}</p>
              : <div className="placement-list">
                {suggestions.map((option, index) => <button type="button" key={option.cell.id}
                  aria-pressed={option.cell.id === to}
                  className={'placement-option' + (option.cell.id === to ? ' selected' : '')}
                  onClick={() => { setTo(option.cell.id); setError('') }}>
                  <span className="placement-address">
                    <strong className="mono">{option.cell.address}</strong>
                    {index === 0 && <small className="placement-preferred">Лучший вариант</small>}
                    <small>{option.reason}</small>
                  </span>
                  <span className="placement-free"><strong>{number(option.available)} ед.</strong><small>доступно</small>
                    {option.incoming > 0 && <small>ожидается {number(option.incoming)} ед.</small>}
                  </span>
                  <DeskIcon name={option.cell.id === to ? 'check' : 'arrow'}/>
                </button>)}
              </div>}
            {selectedPlacement && selectedPlacement.available < count &&
              <p className="task-warning">В выбранной ячейке недостаточно места с учётом открытых поступлений.</p>}
          </section>}
          {requiresSource && product && from !== null && Number.isSafeInteger(count) && count > available &&
            <p className="task-warning">Запрошено больше текущего остатка. Сервер проверит доступное количество при подтверждении.</p>}
          <p className="quiet-note">Остатки изменятся после подтверждения задания кладовщиком.</p>
        </fieldset>
        {error && <p className="task-error" role="alert">{error}</p>}
      </div>
      <footer className="task-dialog-footer">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>Отмена</button>
        <button type="submit" className="btn btn-primary" disabled={submitting}><DeskIcon name="plus"/>{submitting ? 'Создаём…' : 'Создать задание'}</button>
      </footer>
    </form>
  </dialog>
}
