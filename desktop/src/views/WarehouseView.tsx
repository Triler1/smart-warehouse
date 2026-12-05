import { useState } from 'react'
import DeskIcon from '../components/DeskIcon'
import WarehouseScene from '../components/WarehouseScene'
import TaskDialog from '../components/TaskDialog'
import { capacityLoad, loadBand, loadLabel, loadLegend, number, operationNames, type CreateTaskRequest, type EntityId, type Task, type Warehouse } from '../warehouse'

interface Props { warehouse: Warehouse; initialCell: EntityId | null; initialProduct: EntityId | null; onProduct: (id: EntityId) => void; tasks: Task[]; activityAvailable: boolean; canCreate: boolean; onCreate: (request: CreateTaskRequest) => Promise<Task>; onTasks: () => void }

export default function WarehouseView({ warehouse, initialCell, initialProduct, onProduct, tasks, activityAvailable, canCreate, onCreate, onTasks }: Props) {
  const [selectedId, setSelectedId] = useState(initialCell)
  const [filterProduct, setFilterProduct] = useState(initialProduct)
  const [mode, setMode] = useState<'2d' | '3d'>('2d')
  const [heatmap, setHeatmap] = useState(false)
  const [dialogCell, setDialogCell] = useState<EntityId | null>(null)
  const [createdTask, setCreatedTask] = useState<number | null>(null)
  const { cells, zones, occupiedCells, getCell, getProduct, contentsOf, locationsFor } = warehouse
  const selectedCell = (selectedId === null ? undefined : getCell(selectedId)) ?? cells[0]
  const contents = selectedCell ? contentsOf(selectedCell.id) : []
  const storedQuantity = contents.reduce((sum, item) => sum + item.quantity, 0)
  const selectedLoad = capacityLoad(storedQuantity, selectedCell?.capacity)
  const loads = new Map(cells.map(cell => {
    const quantity = contentsOf(cell.id).reduce((sum, item) => sum + item.quantity, 0)
    return [cell.id, { quantity, percent: capacityLoad(quantity, cell.capacity) }] as const
  }))
  const capacitySummary = cells.reduce((summary, cell) => {
    const load = loads.get(cell.id)!
    if (load.percent === null) { summary.unknown++; return summary }
    const capacity = cell.capacity!
    summary.capacity += capacity
    summary.quantity += load.quantity
    summary.free += Math.max(0, capacity - load.quantity)
    if (load.percent >= 75) summary.high++
    return summary
  }, { capacity: 0, quantity: 0, free: 0, high: 0, unknown: 0 })
  const filteredProduct = filterProduct !== null ? getProduct(filterProduct) : undefined
  const matches = new Set(filteredProduct ? locationsFor(filteredProduct.id).map(item => item.cell.id) : [])
  const groups = zones.map(zone => {
    const slots = cells.filter(cell => cell.zone === zone)
    return { zone, slots, occupied: slots.filter(cell => occupiedCells.has(cell.id)).length }
  })
  const activeTasks = tasks.filter(task => task.status === 'pending').sort((a, b) => b.id - a.id).slice(0, 5)
  return <>
    <div className="page-heading"><h1>Карта склада</h1>
      <div className="map-heading-controls">
        <span className="page-meta">Зоны: {zones.length} <b>·</b> Ячейки: {cells.length}</span>
        <div className="map-mode" role="group" aria-label="Режим карты">
          <button type="button" title="Показать плоский план склада" aria-pressed={mode === '2d'} onClick={() => setMode('2d')}>2D <span>План</span></button>
          <button type="button" title="Показать интерактивную 3D-модель" aria-pressed={mode === '3d'} onClick={() => setMode('3d')}>3D <span>Модель</span></button>
        </div>
      </div>
    </div>
    {createdTask !== null && <div className="task-notice" role="status"><DeskIcon name="check"/>Задание № {createdTask} создано.<button type="button" aria-label="Закрыть уведомление" onClick={() => setCreatedTask(null)}><DeskIcon name="close"/></button></div>}
    <div className="split-view map-layout">
      <section className={'map-surface' + (mode === '3d' ? ' map-surface-3d' : '') + (heatmap ? ' heatmap' : '')} aria-label="Схема склада">
        <div className="plan-toolbar">
          {heatmap ? <div className="plan-key"><strong className="heatmap-heading">Загрузка ячеек</strong>{filteredProduct && <span><i className="heat-match"/>Товар</span>}<span><i className="heat-selected"/>Выбрана</span></div>
            : <div className="plan-key"><span><i className="free"/>Свободна</span><span><i className="used"/>Занята</span>{filteredProduct && <span><i className="found"/>Товар</span>}{mode === '3d' && <span><i className="active"/>Выбрана</span>}</div>}
          <div className="plan-actions">
            {filteredProduct && <button className="filter-token" title="Снять подсветку товара" onClick={() => setFilterProduct(null)}>{filteredProduct.code}<DeskIcon name="close"/></button>}
            <button type="button" className="heat-toggle" title="Показать заполненность ячеек относительно вместимости" aria-pressed={heatmap} onClick={() => setHeatmap(value => !value)}><i aria-hidden="true"/>Тепловая карта</button>
          </div>
        </div>
        {heatmap && cells.length > 0 && <div className="heat-overview">
          <div className="heat-stats">
            <div><span>Общая загрузка</span><strong>{loadLabel(capacityLoad(capacitySummary.quantity, capacitySummary.capacity))}</strong></div>
            <div><span>Свободная вместимость</span><strong>{capacitySummary.capacity ? number(capacitySummary.free) + ' ед.' : '—'}</strong></div>
            <div><span>Ячейки ≥ 75%</span><strong>{capacitySummary.capacity ? capacitySummary.high : '—'}</strong></div>
          </div>
          <div className="heat-legend" aria-label="Шкала заполнения">{loadLegend.filter(item => item.band !== 'unknown' || capacitySummary.unknown > 0).map(item =>
            <span key={item.band}><i className={'heat-' + item.band}/>{item.label}</span>)}</div>
          {capacitySummary.unknown > 0 && <p className="heat-note">Нет вместимости для {capacitySummary.unknown} из {cells.length} ячеек. Сводка учитывает только известные значения.</p>}
        </div>}
        {!groups.length && <p className="quiet-note">На складе пока нет ячеек.</p>}
        {mode === '3d' && cells.length > 0 && <WarehouseScene warehouse={warehouse} selectedId={selectedCell?.id} matches={matches} heatmap={heatmap} onSelect={setSelectedId}/>}
        {mode === '2d' && groups.map(group => <div key={group.zone} className="zone-block">
          <div className="zone-heading"><h2>Зона {group.zone}</h2><span>{group.occupied} из {group.slots.length} занято</span></div>
          <div className={'cell-grid' + (group.slots.length > 12 ? ' dense' : '')}>
            {group.slots.map(cell => {
              const load = loads.get(cell.id)!
              return <button key={cell.id} className={['cell', heatmap && 'heat-cell heat-' + loadBand(load.percent), occupiedCells.has(cell.id) && 'occupied', matches.has(cell.id) && 'match', selectedCell?.id === cell.id && 'chosen'].filter(Boolean).join(' ')}
                aria-label={heatmap ? cell.address + ', ' + number(load.quantity) + ' ед., загрузка ' + (load.percent === null ? 'неизвестна' : loadLabel(load.percent)) : undefined}
                title={cell.address + ' · ' + number(load.quantity) + ' ед. · загрузка ' + loadLabel(load.percent)}
                aria-pressed={selectedCell?.id === cell.id} onClick={() => setSelectedId(cell.id)}>
                <strong className="mono">{cell.address}</strong>
                {heatmap ? <><b className="heat-value">{loadLabel(load.percent)}</b><span>{number(load.quantity)} ед.{load.percent === null && ' · нет вместимости'}</span></>
                  : <span>{occupiedCells.has(cell.id) ? number(load.quantity) + ' ед.' : 'Пусто'}</span>}
              </button>
            })}
          </div>
        </div>)}
      </section>
      {selectedCell && <aside className="cell-inspector map-inspector" aria-label="Содержимое ячейки">
        <div className="cell-plate"><span><DeskIcon name="pin"/>Адрес хранения</span><strong className="mono">{selectedCell.address}</strong>
          <small>Зона {selectedCell.zone} / проход {selectedCell.row} / стеллаж {selectedCell.slot}{selectedCell.level !== undefined && ' / уровень ' + selectedCell.level}</small>
          {selectedCell.locationType && <small>{selectedCell.locationType === 'PICK_FACE' ? 'Ячейка отбора' : selectedCell.locationType === 'STORAGE' ? 'Ячейка хранения' : selectedCell.locationType}</small>}
        </div>
        <div className="inspector-body surface"><h2>Содержимое ячейки</h2>
          {selectedCell.capacity !== undefined && selectedCell.capacity > 0 && (
            <div className={'cell-capacity heat-' + loadBand(selectedLoad)}>
              <span>Заполнено</span>
              <strong>{number(storedQuantity)} из {number(selectedCell.capacity)} ед.</strong>
              <progress value={Math.min(storedQuantity, selectedCell.capacity)} max={selectedCell.capacity} aria-label="Заполнение ячейки"/>
              <span className="capacity-detail">{loadLabel(selectedLoad)}</span><strong className="capacity-detail">{storedQuantity > selectedCell.capacity ? 'Переполнение: ' + number(storedQuantity - selectedCell.capacity) + ' ед.' : 'Свободно ' + number(selectedCell.capacity - storedQuantity) + ' ед.'}</strong>
            </div>
          )}
          {!contents.length && <p className="quiet-note">Ячейка свободна.</p>}
          {contents.map(item => <button key={item.product.id} className="cell-product" onClick={() => onProduct(item.product.id)}>
            <span><strong>{item.product.name}</strong><small className="item-code mono">{item.product.sku && <>{item.product.sku} · </>}{item.product.code}</small></span>
            <b>{number(item.quantity)} {item.product.unit}</b><DeskIcon name="arrow"/>
          </button>)}
          <button className="btn btn-secondary cell-create" type="button" title={'Создать задание для ячейки ' + selectedCell.address} disabled={!canCreate} onClick={() => { setCreatedTask(null); setDialogCell(selectedCell.id) }}>Создать задание на ячейку</button>
        </div>
        <div className="surface map-overview">
          <div className="map-overview-heading"><h2>Активные задания</h2><button className="text-button" type="button" onClick={onTasks}>Все</button></div>
          {!activityAvailable ? <p className="quiet-note">Данные заданий недоступны.</p> : activeTasks.length === 0 ? <p className="quiet-note">Нет активных заданий.</p> : activeTasks.map(task => {
            const product = getProduct(task.product_id)
            const from = task.from_cell_id === null ? undefined : getCell(task.from_cell_id)
            const to = task.to_cell_id === null ? undefined : getCell(task.to_cell_id)
            return <button type="button" className="map-task" key={task.id} onClick={onTasks}>
              <span><strong>{operationNames[task.type]} · {product?.name ?? 'Товар № ' + task.product_id}</strong>
                <small>{[from?.address, to?.address].filter(Boolean).join(' → ')} · {number(task.planned_quantity)} {product?.unit ?? 'ед.'}</small></span>
              <span className="task-status pending">Открыто</span>
            </button>
          })}
          <div className="map-zone-load"><h2>Загрузка зон</h2><small>Доля занятых ячеек</small>
            {groups.map(group => {
              const percent = group.slots.length ? Math.round(group.occupied / group.slots.length * 100) : 0
              return <div className="zone-load" key={group.zone}>
                <span>Зона {group.zone} <b>{percent}%</b></span>
                <div className="zone-load-track" role="progressbar" aria-label={'Занято ячеек в зоне ' + group.zone} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: percent + '%' }}/></div>
              </div>
            })}
          </div>
        </div>
      </aside>}
    </div>
    {dialogCell !== null && <TaskDialog warehouse={warehouse} tasks={tasks} initialCell={dialogCell} onCreate={onCreate}
      onClose={() => setDialogCell(null)} onCreated={task => { setCreatedTask(task.id); setDialogCell(null) }}/>}
  </>
}
