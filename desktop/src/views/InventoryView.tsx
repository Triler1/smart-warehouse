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

type SortKey = 'name' | 'address' | 'quantity'
type SortOrder = { key: SortKey; direction: 'ascending' | 'descending' }
type StockFilter = '' | 'available' | 'low' | 'empty' | 'normal'

const lowStockThreshold = 5
const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' })
const sortLabels: Record<SortKey, string> = {
  name: 'названию товара', address: 'первому адресу хранения', quantity: 'количеству'
}

function stockLevel(quantity: number) {
  return quantity === 0 ? 'empty' : quantity <= lowStockThreshold ? 'low' : 'normal'
}

function matchesStock(quantity: number, filter: StockFilter) {
  return filter === '' || (filter === 'available' ? quantity > 0 : stockLevel(quantity) === filter)
}

function stockHint(quantity: number) {
  return stockLevel(quantity) === 'empty' ? 'Нет остатков' : stockLevel(quantity) === 'low' ? 'Мало остатков (1–5 ед.)' : 'Остаток более 5 ед.'
}

function SortHeader({ field, label, sort, onSort, numeric }: {
  field: SortKey; label: string; sort: SortOrder | null; onSort: (key: SortKey) => void; numeric?: boolean
}) {
  const order = sort?.key === field ? sort.direction : undefined
  const title = order === 'ascending' ? 'По убыванию' : order === 'descending' ? 'Исходный порядок' : 'По возрастанию'
  return <th scope="col" className={numeric ? 'numeric' : undefined} aria-sort={order}>
    <button type="button" className={'sort-button' + (order ? ' sorted' : '')} title={'Сортировка по ' + sortLabels[field] + ': ' + title.toLocaleLowerCase('ru')}
      aria-label={label + ' — ' + title} onClick={() => onSort(field)}>
      {label}<DeskIcon name={order === 'ascending' ? 'sortUp' : order === 'descending' ? 'sortDown' : 'sort'}/>
    </button>
  </th>
}

export default function InventoryView({ warehouse, selectedId, onSelect, onMap }: Props) {
  const [search, setSearch] = useState('')
  const [zone, setZone] = useState('')
  const [category, setCategory] = useState('')
  const [stockFilter, setStockFilter] = useState<StockFilter>('')
  const [sort, setSort] = useState<SortOrder | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const { products, cells, locationsFor, zones, occupiedCells, totalQuantity } = warehouse
  const activeZone = zones.includes(zone) ? zone : ''
  const catalog = useMemo(() => products.map(product => ({ product, locations: locationsFor(product.id) })), [warehouse])
  const categories = useMemo(() => Array.from(new Set(products.map(product => product.category?.trim() || '')))
    .sort((a, b) => a === '' ? 1 : b === '' ? -1 : collator.compare(a, b)), [products])
  const activeCategory = categories.some(item => JSON.stringify(item) === category) ? category : ''
  const hasFilters = Boolean(search || activeZone || activeCategory || stockFilter)
  const query = search.trim().toLocaleLowerCase('ru')
  const rows = catalog.flatMap(({ product, locations }) => {
    const visible = activeZone ? locations.filter(({ cell }) => cell.zone === activeZone) : locations
    const quantity = visible.reduce((sum, item) => sum + item.quantity, 0)
    // Only the explicit zero-stock filter includes products missing from a selected zone.
    if (activeZone && visible.length === 0 && stockFilter !== 'empty') return []
    if (activeCategory && JSON.stringify(product.category?.trim() || '') !== activeCategory) return []
    if (!matchesStock(quantity, stockFilter)) return []
    const found = product.name.toLocaleLowerCase('ru').includes(query)
      || product.code.toLowerCase().includes(query)
      || product.sku?.toLowerCase().includes(query)
      || String(product.id).toLowerCase().includes(query)
      || product.category?.toLocaleLowerCase('ru').includes(query)
      || visible.some(({ cell }) => matchesAddress(cell.address, query))
    return found ? [{ product, visible, quantity }] : []
  })
  if (sort) rows.sort((a, b) => {
    const factor = sort.direction === 'ascending' ? 1 : -1
    let comparison: number
    if (sort.key === 'quantity') comparison = a.quantity - b.quantity
    else if (sort.key === 'name') comparison = collator.compare(a.product.name, b.product.name)
    else {
      const firstA = a.visible[0]?.cell.address
      const firstB = b.visible[0]?.cell.address
      if (!firstA && firstB) return 1
      if (firstA && !firstB) return -1
      comparison = collator.compare(firstA ?? '', firstB ?? '')
    }
    return comparison * factor || collator.compare(String(a.product.id), String(b.product.id))
  })
  const selected = rows.find(row => row.product.id === selectedId) ?? rows[0]
  const allLocations = selected ? locationsFor(selected.product.id) : []
  const highlighted = allLocations.map(({ cell }) => cell.id)
  const selectedTotal = allLocations.reduce((sum, item) => sum + item.quantity, 0)
  const selectedLevel = stockLevel(selectedTotal)

  function clearFilters() {
    setSearch('')
    setZone('')
    setCategory('')
    setStockFilter('')
    input.current?.focus()
  }

  function toggleSort(key: SortKey) {
    setSort(current => current?.key !== key ? { key, direction: 'ascending' }
      : current.direction === 'ascending' ? { key, direction: 'descending' } : null)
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
      <button className="btn btn-primary" title="Перейти к 2D- и 3D-карте склада" onClick={() => onMap()}><DeskIcon name="map"/>Открыть карту</button>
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
    <div className="split-view inventory-split">
      <section className="surface register" aria-label="Список товаров">
        <div className="section-title"><h2>Номенклатура</h2><span className="counter" aria-live="polite" title="Количество найденных товаров">{hasFilters ? rows.length + ' из ' + products.length : rows.length}</span><div className="stock-legend" aria-label="Обозначения остатков"><span><i className="stock-dot low"/>Мало: 1–5</span><span><i className="stock-dot empty"/>Нет: 0</span></div></div>
        <div className="filters inventory-filters">
          <label className="search-field"><DeskIcon name="search"/>
            <input ref={input} value={search} onChange={event => setSearch(event.target.value)} type="search" aria-label="Поиск по названию, SKU, штрихкоду или адресу"
                   placeholder="Название, SKU, код или адрес" title="Поиск по товару или адресу. Нажмите / для быстрого перехода" aria-keyshortcuts="/" onKeyDown={event => { if (event.key === 'Escape') setSearch('') }}/>
            <kbd aria-hidden="true">/</kbd>
          </label>
          <select value={activeZone} onChange={event => setZone(event.target.value)} className="select-field" aria-label="Фильтр по зоне" title="Остатки в выбранной зоне">
            <option value="">Все зоны</option>
            {zones.map(item => <option key={item} value={item}>Зона {item}</option>)}
          </select>
          <div className="inventory-filter-options">
            <select className="select-field" value={activeCategory} onChange={event => setCategory(event.target.value)} aria-label="Фильтр по категории" title="Категория товара">
              <option value="">Все категории</option>
              {categories.map(item => <option key={item} value={JSON.stringify(item)}>{item || 'Без категории'}</option>)}
            </select>
            <select className="select-field" value={stockFilter} onChange={event => setStockFilter(event.target.value as StockFilter)} aria-label="Фильтр по остаткам" title="Остатки в выбранной зоне или на всём складе">
              <option value="">Все остатки</option>
              <option value="available">В наличии</option>
              <option value="low">Мало (1–5)</option>
              <option value="empty">Нет остатков (0)</option>
              <option value="normal">Более 5</option>
            </select>
            {hasFilters && <button type="button" className="clear-filters" onClick={clearFilters} title="Сбросить все фильтры"><DeskIcon name="close"/>Сбросить</button>}
          </div>
        </div>
        <div className="table-wrap"><table className="inventory-table">
          <thead><tr><SortHeader field="name" label="Товар" sort={sort} onSort={toggleSort}/><SortHeader field="address" label="Ячейки" sort={sort} onSort={toggleSort}/><SortHeader field="quantity" label={activeZone ? 'В зоне' : 'Остаток'} sort={sort} onSort={toggleSort} numeric/></tr></thead>
          <tbody>
            {rows.map(row => <tr key={row.product.id} className={selected?.product.id === row.product.id ? 'selected' : ''} onClick={() => onSelect(row.product.id)}>
              <td><button className="row-button" title={'Показать карточку: ' + row.product.name} aria-pressed={selected?.product.id === row.product.id} onClick={event => { event.stopPropagation(); onSelect(row.product.id) }}>
                <span>{row.product.name}</span><small className="mono">{row.product.sku && <>{row.product.sku} · </>}{row.product.code}</small>
              </button></td>
              <td>{row.visible.length ? <div className="addresses">
                {row.visible.map(({ cell, quantity }) => <button key={cell.id} className="address" type="button"
                  title={cell.address + ' · ' + number(quantity) + ' ' + row.product.unit}
                  aria-label={'Открыть ячейку ' + cell.address + ' на карте, ' + row.product.name + ', ' + number(quantity) + ' ' + row.product.unit}
                  onClick={event => { event.stopPropagation(); onSelect(row.product.id); onMap(cell.id, row.product.id) }}>{cell.address}</button>)}
              </div> : <span className="muted">—</span>}</td>
              <td className="numeric amount" aria-label={number(row.quantity) + ' ' + row.product.unit + ', ' + stockHint(row.quantity)}><span className={'stock-amount ' + stockLevel(row.quantity)} title={stockHint(row.quantity)}>{stockLevel(row.quantity) !== 'normal' && <i className={'stock-dot ' + stockLevel(row.quantity)} aria-hidden="true"/>}{number(row.quantity)} <small className="quantity-unit">{row.product.unit}</small></span></td>
            </tr>)}
            {!rows.length && <tr><td colSpan={3} className="empty-message">
              <strong>{products.length ? 'Товаров по запросу нет' : 'На складе пока нет товаров'}</strong>
              {hasFilters && <button className="text-button" onClick={clearFilters}>Сбросить фильтры</button>}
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
          <div className="detail-total"><span>Всего на складе</span><strong className={'detail-stock ' + selectedLevel} title={stockHint(selectedTotal)}>{number(selectedTotal)} <small>{selected.product.unit}</small></strong></div>
          <h3>Адреса хранения</h3>
          {allLocations.map(({ cell, quantity }) => <button key={cell.id} className="location-link" title={'Показать ячейку ' + cell.address + ' на карте'} aria-label={'Открыть на карте ' + cell.address} onClick={() => onMap(cell.id, selected.product.id)}>
            <span className="address">{cell.address}</span><span className="location-qty">{number(quantity)} {selected.product.unit}</span><DeskIcon name="arrow"/>
          </button>)}
          {!allLocations.length && <p className="quiet-note">В ячейках нет остатков этой позиции.</p>}
        </div>
      </aside>}
    </div>
  </>
}
