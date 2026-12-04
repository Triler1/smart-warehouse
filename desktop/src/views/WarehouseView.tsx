import { useState } from 'react'
import DeskIcon from '../components/DeskIcon'
import { number, type Warehouse } from '../warehouse'

interface Props { warehouse: Warehouse; initialCell: number; initialProduct: number | null; onProduct: (id: number) => void }

export default function WarehouseView({ warehouse, initialCell, initialProduct, onProduct }: Props) {
  const [selectedId, setSelectedId] = useState(initialCell)
  const [filterProduct, setFilterProduct] = useState(initialProduct)
  const { cells, zones, occupiedCells, getCell, getProduct, contentsOf, locationsFor } = warehouse
  const selectedCell = getCell(selectedId) ?? cells[0]
  const contents = selectedCell ? contentsOf(selectedCell.id) : []
  const filteredProduct = filterProduct !== null ? getProduct(filterProduct) : undefined
  const matches = new Set(filteredProduct ? locationsFor(filteredProduct.id).map(item => item.cell.id) : [])
  const groups = zones.map(zone => {
    const slots = cells.filter(cell => cell.zone === zone)
    return { zone, slots, occupied: slots.filter(cell => occupiedCells.has(cell.id)).length }
  })
  return <>
    <div className="page-heading"><h1>Карта склада</h1><span className="page-meta">Зоны: {zones.length} <b>·</b> Ячейки: {cells.length}</span></div>
    <div className="split-view map-layout">
      <section className="map-surface" aria-label="Схема склада">
        <div className="plan-toolbar">
          <div className="plan-key"><span><i className="free"/>Свободна</span><span><i className="used"/>Занята</span>{filteredProduct && <span><i className="found"/>Товар</span>}</div>
          {filteredProduct && <button className="filter-token" title="Снять подсветку товара" onClick={() => setFilterProduct(null)}>{filteredProduct.code}<DeskIcon name="close"/></button>}
        </div>
        {!groups.length && <p className="quiet-note">На складе пока нет ячеек.</p>}
        {groups.map(group => <div key={group.zone} className="zone-block">
          <div className="zone-heading"><h2>Зона {group.zone}</h2><span>{group.occupied} из {group.slots.length} занято</span></div>
          <div className="cell-grid">
            {group.slots.map(cell => <button key={cell.id} className={['cell', occupiedCells.has(cell.id) && 'occupied', matches.has(cell.id) && 'match', selectedCell?.id === cell.id && 'chosen'].filter(Boolean).join(' ')}
              aria-pressed={selectedCell?.id === cell.id} onClick={() => setSelectedId(cell.id)}>
              <strong className="mono">{cell.address}</strong><span>{occupiedCells.has(cell.id) ? number(contentsOf(cell.id).reduce((sum, item) => sum + item.quantity, 0)) + ' шт.' : 'Пусто'}</span>
            </button>)}
          </div>
        </div>)}
      </section>
      {selectedCell && <aside className="surface inspector cell-inspector" aria-label="Содержимое ячейки">
        <div className="cell-plate"><span><DeskIcon name="pin"/>Адрес хранения</span><strong className="mono">{selectedCell.address}</strong>
          <small>Зона {selectedCell.zone} / ряд {selectedCell.row} / место {selectedCell.slot}</small>
        </div>
        <div className="inspector-body"><h2>Содержимое ячейки</h2>
          {!contents.length && <p className="quiet-note">Ячейка свободна.</p>}
          {contents.map(item => <button key={item.product.id} className="cell-product" onClick={() => onProduct(item.product.id)}>
            <span><strong>{item.product.name}</strong><small className="item-code mono">{item.product.code}</small></span>
            <b>{number(item.quantity)} шт.</b><DeskIcon name="arrow"/>
          </button>)}
        </div>
      </aside>}
    </div>
  </>
}
