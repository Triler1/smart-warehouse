import { useState } from 'react'
import DeskIcon from '../components/DeskIcon'
import WarehouseScene from '../components/WarehouseScene'
import { capacityLoad, loadBand, loadLabel, loadLegend, number, type EntityId, type Warehouse } from '../warehouse'

interface Props { warehouse: Warehouse; initialCell: EntityId | null; initialProduct: EntityId | null; onProduct: (id: EntityId) => void }

export default function WarehouseView({ warehouse, initialCell, initialProduct, onProduct }: Props) {
  const [selectedId, setSelectedId] = useState(initialCell)
  const [filterProduct, setFilterProduct] = useState(initialProduct)
  const [mode, setMode] = useState<'2d' | '3d'>('2d')
  const [heatmap, setHeatmap] = useState(false)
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
  return <>
    <div className="page-heading"><h1>Карта склада</h1>
      <div className="map-heading-controls">
        <span className="page-meta">Зоны: {zones.length} <b>·</b> Ячейки: {cells.length}</span>
        <div className="map-mode" role="group" aria-label="Режим карты">
          <button type="button" aria-pressed={mode === '2d'} onClick={() => setMode('2d')}>2D <span>План</span></button>
          <button type="button" aria-pressed={mode === '3d'} onClick={() => setMode('3d')}>3D <span>Модель</span></button>
        </div>
      </div>
    </div>
    <div className="split-view map-layout">
      <section className={'map-surface' + (mode === '3d' ? ' map-surface-3d' : '') + (heatmap ? ' heatmap' : '')} aria-label="Схема склада">
        <div className="plan-toolbar">
          {heatmap ? <div className="plan-key"><strong className="heatmap-heading">Загрузка ячеек</strong>{filteredProduct && <span><i className="heat-match"/>Товар</span>}<span><i className="heat-selected"/>Выбрана</span></div>
            : <div className="plan-key"><span><i className="free"/>Свободна</span><span><i className="used"/>Занята</span>{filteredProduct && <span><i className="found"/>Товар</span>}{mode === '3d' && <span><i className="active"/>Выбрана</span>}</div>}
          <div className="plan-actions">
            {filteredProduct && <button className="filter-token" title="Снять подсветку товара" onClick={() => setFilterProduct(null)}>{filteredProduct.code}<DeskIcon name="close"/></button>}
            <button type="button" className="heat-toggle" aria-pressed={heatmap} onClick={() => setHeatmap(value => !value)}><i aria-hidden="true"/>Тепловая карта</button>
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
                aria-pressed={selectedCell?.id === cell.id} onClick={() => setSelectedId(cell.id)}>
                <strong className="mono">{cell.address}</strong>
                {heatmap ? <><b className="heat-value">{loadLabel(load.percent)}</b><span>{number(load.quantity)} ед.{load.percent === null && ' · нет вместимости'}</span></>
                  : <span>{occupiedCells.has(cell.id) ? number(load.quantity) + ' ед.' : 'Пусто'}</span>}
              </button>
            })}
          </div>
        </div>)}
      </section>
      {selectedCell && <aside className="surface inspector cell-inspector" aria-label="Содержимое ячейки">
        <div className="cell-plate"><span><DeskIcon name="pin"/>Адрес хранения</span><strong className="mono">{selectedCell.address}</strong>
          <small>Зона {selectedCell.zone} / проход {selectedCell.row} / стеллаж {selectedCell.slot}{selectedCell.level !== undefined && ' / уровень ' + selectedCell.level}</small>
          {selectedCell.locationType && <small>{selectedCell.locationType === 'PICK_FACE' ? 'Ячейка отбора' : selectedCell.locationType === 'STORAGE' ? 'Ячейка хранения' : selectedCell.locationType}</small>}
        </div>
        <div className="inspector-body"><h2>Содержимое ячейки</h2>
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
        </div>
      </aside>}
    </div>
  </>
}
