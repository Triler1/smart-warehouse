import { useEffect, useMemo, useRef, useState } from 'react'
import DeskIcon from '../components/DeskIcon'
import RackDrawing from '../components/RackDrawing'
import { matchesAddress, number, type EntityId, type OpenMap, type Warehouse } from '../warehouse'

interface Props {
  warehouse: Warehouse
  selectedId: EntityId | null
  onSelect: (id: EntityId) => void
  onMap: OpenMap
}

export default function InventoryView({ warehouse, selectedId, onSelect, onMap }: Props) {
  const [search, setSearch] = useState('')
  const [zone, setZone] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const { products, cells, locationsFor, zones, occupiedCells, totalQuantity } = warehouse
  const activeZone = zones.includes(zone) ? zone : ''
  const catalog = useMemo(() => products.map(product => ({ product, locations: locationsFor(product.id) })), [warehouse])
  const query = search.trim().toLocaleLowerCase('ru')
  const rows = catalog.flatMap(({ product, locations }) => {
    const visible = activeZone ? locations.filter(({ cell }) => cell.zone === activeZone) : locations
    if (activeZone && visible.length === 0) return []
    const found = product.name.toLocaleLowerCase('ru').includes(query)
      || product.code.toLowerCase().includes(query)
      || product.sku?.toLowerCase().includes(query)
      || String(product.id).toLowerCase().includes(query)
      || product.category?.toLocaleLowerCase('ru').includes(query)
      || visible.some(({ cell }) => matchesAddress(cell.address, query))
    return found ? [{ product, visible, quantity: visible.reduce((sum, item) => sum + item.quantity, 0) }] : []
  })
  const selected = rows.find(row => row.product.id === selectedId) ?? rows[0]
  const allLocations = selected ? locationsFor(selected.product.id) : []
  const highlighted = allLocations.map(({ cell }) => cell.id)

  function clearFilters() {
    setSearch('')
    setZone('')
    input.current?.focus()
  }

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== '/' || event.altKey || event.ctrlKey || event.metaKey) return
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      input.current?.focus()
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])

  return <>
    <div className="page-heading">
      <h1>Товары и остатки</h1>
      <button className="btn btn-primary" onClick={() => onMap()}><DeskIcon name="map"/>Открыть карту</button>
    </div>
    <div className="inventory-stats" aria-label="Сводка по всему складу">
      <div className="stat"><span>Товарные позиции</span><strong>{products.length}</strong></div>
      <div className="stat"><span>На складе</span><strong>{number(totalQuantity)} <small>ед.</small></strong></div>
      <div className="stat stock-use"><span>Занято ячеек</span>
        <div className="stat-line"><strong>{occupiedCells.size} <small>из {cells.length}</small></strong>
          <div className="occupancy-ticks" aria-hidden="true">{cells.map(cell => <i key={cell.id} className={occupiedCells.has(cell.id) ? 'filled' : ''}/>)}</div>
        </div>
      </div>
    </div>
    <div className="split-view">
      <section className="surface register" aria-label="Список товаров">
        <div className="section-title"><h2>Номенклатура</h2><span className="counter" aria-live="polite">{rows.length}</span></div>
        <div className="filters">
          <label className="search-field"><DeskIcon name="search"/>
            <input ref={input} value={search} onChange={event => setSearch(event.target.value)} type="search" aria-label="Поиск по названию, SKU, штрихкоду или адресу"
                   placeholder="Название, SKU, код или адрес" aria-keyshortcuts="/" onKeyDown={event => { if (event.key === 'Escape') setSearch('') }}/>
            <kbd aria-hidden="true">/</kbd>
          </label>
          <select value={activeZone} onChange={event => setZone(event.target.value)} className="select-field" aria-label="Фильтр по зоне">
            <option value="">Все зоны</option>
            {zones.map(item => <option key={item} value={item}>Зона {item}</option>)}
          </select>
        </div>
        <div className="table-wrap"><table className="inventory-table">
          <thead><tr><th>Товар</th><th>Ячейки</th><th className="numeric">{activeZone ? 'В зоне' : 'Остаток'}</th></tr></thead>
          <tbody>
            {rows.map(row => <tr key={row.product.id} className={selected?.product.id === row.product.id ? 'selected' : ''} onClick={() => onSelect(row.product.id)}>
              <td><button className="row-button" aria-pressed={selected?.product.id === row.product.id} onClick={event => { event.stopPropagation(); onSelect(row.product.id) }}>
                <span>{row.product.name}</span><small className="mono">{row.product.sku && <>{row.product.sku} · </>}{row.product.code}</small>
              </button></td>
              <td>{row.visible.length ? <div className="addresses">
                {row.visible.map(({ cell, quantity }) => <button key={cell.id} className="address" type="button"
                  title={cell.address + ' · ' + number(quantity) + ' ' + row.product.unit}
                  aria-label={'Открыть ячейку ' + cell.address + ' на карте, ' + row.product.name + ', ' + number(quantity) + ' ' + row.product.unit}
                  onClick={event => { event.stopPropagation(); onSelect(row.product.id); onMap(cell.id, row.product.id) }}>{cell.address}</button>)}
              </div> : <span className="muted">—</span>}</td>
              <td className={'numeric amount' + (row.quantity === 0 ? ' muted' : '')}>{number(row.quantity)} <small className="quantity-unit">{row.product.unit}</small></td>
            </tr>)}
            {!rows.length && <tr><td colSpan={3} className="empty-message">
              <strong>{products.length ? 'Товаров по запросу нет' : 'На складе пока нет товаров'}</strong>
              {(search || activeZone) && <button className="text-button" onClick={clearFilters}>Сбросить фильтры</button>}
            </td></tr>}
          </tbody>
        </table></div>
      </section>
      {selected && <aside className="surface inspector" aria-label="Карточка выбранного товара">
        <div className="drawing-block">
          <div className="drawing-title"><DeskIcon name="warehouse"/><span>Размещение по зонам</span></div>
          <RackDrawing warehouse={warehouse} highlighted={highlighted}/>
          <div className="drawing-key"><i/>Ячейки выбранного товара</div>
        </div>
        <div className="inspector-body">
          <span className="item-code mono">{selected.product.sku && <>{selected.product.sku} · </>}{selected.product.code}</span><h2>{selected.product.name}</h2>
          {selected.product.category && <p className="item-category">{selected.product.category}</p>}
          <div className="detail-total"><span>Всего на складе</span><strong>{number(allLocations.reduce((sum, item) => sum + item.quantity, 0))} <small>{selected.product.unit}</small></strong></div>
          <h3>Адреса хранения</h3>
          {allLocations.map(({ cell, quantity }) => <button key={cell.id} className="location-link" aria-label={'Открыть на карте ' + cell.address} onClick={() => onMap(cell.id, selected.product.id)}>
            <span className="address">{cell.address}</span><span className="location-qty">{number(quantity)} {selected.product.unit}</span><DeskIcon name="arrow"/>
          </button>)}
          {!allLocations.length && <p className="quiet-note">В ячейках нет остатков этой позиции.</p>}
        </div>
      </aside>}
    </div>
  </>
}
