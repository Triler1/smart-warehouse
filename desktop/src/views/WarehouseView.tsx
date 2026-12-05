import { useState } from 'react'
import DeskIcon from '../components/DeskIcon'
import WarehouseScene from '../components/WarehouseScene'
import { number, type EntityId, type Warehouse } from '../warehouse'

interface Props { warehouse: Warehouse; initialCell: EntityId | null; initialProduct: EntityId | null; onProduct: (id: EntityId) => void }

export default function WarehouseView({ warehouse, initialCell, initialProduct, onProduct }: Props) {
  const [selectedId, setSelectedId] = useState(initialCell)
  const [filterProduct, setFilterProduct] = useState(initialProduct)
  const [mode, setMode] = useState<'2d' | '3d'>('2d')
  const { cells, zones, occupiedCells, getCell, getProduct, contentsOf, locationsFor } = warehouse
  const selectedCell = (selectedId === null ? undefined : getCell(selectedId)) ?? cells[0]
  const contents = selectedCell ? contentsOf(selectedCell.id) : []
  const storedQuantity = contents.reduce((sum, item) => sum + item.quantity, 0)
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
      <section className={'map-surface' + (mode === '3d' ? ' map-surface-3d' : '')} aria-label="Схема склада">
        <div className="plan-toolbar">
          <div className="plan-key"><span><i className="free"/>Свободна</span><span><i className="used"/>Занята</span>{filteredProduct && <span><i className="found"/>Товар</span>}{mode === '3d' && <span><i className="active"/>Выбрана</span>}</div>
          {filteredProduct && <button className="filter-token" title="Снять подсветку товара" onClick={() => setFilterProduct(null)}>{filteredProduct.code}<DeskIcon name="close"/></button>}
        </div>
        {!groups.length && <p className="quiet-note">На складе пока нет ячеек.</p>}
        {mode === '3d' && cells.length > 0 && <WarehouseScene warehouse={warehouse} selectedId={selectedCell?.id} matches={matches} onSelect={setSelectedId}/>}
        {mode === '2d' && groups.map(group => <div key={group.zone} className="zone-block">
          <div className="zone-heading"><h2>Зона {group.zone}</h2><span>{group.occupied} из {group.slots.length} занято</span></div>
          <div className={'cell-grid' + (group.slots.length > 12 ? ' dense' : '')}>
            {group.slots.map(cell => <button key={cell.id} className={['cell', occupiedCells.has(cell.id) && 'occupied', matches.has(cell.id) && 'match', selectedCell?.id === cell.id && 'chosen'].filter(Boolean).join(' ')}
              aria-pressed={selectedCell?.id === cell.id} onClick={() => setSelectedId(cell.id)}>
              <strong className="mono">{cell.address}</strong><span>{occupiedCells.has(cell.id) ? number(contentsOf(cell.id).reduce((sum, item) => sum + item.quantity, 0)) + ' ед.' : 'Пусто'}</span>
            </button>)}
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
            <div className="cell-capacity">
              <span>Заполнено</span>
              <strong>{number(storedQuantity)} из {number(selectedCell.capacity)} ед.</strong>
              <progress value={Math.min(storedQuantity, selectedCell.capacity)} max={selectedCell.capacity} aria-label="Заполнение ячейки"/>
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
