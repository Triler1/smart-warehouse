import { api } from './api'

export type Page = 'products' | 'tasks' | 'warehouse' | 'operations'
export type Zone = string
export type OperationType = 'putaway' | 'transfer' | 'pick'
export type EntityId = string | number

export interface Product {
  id: EntityId
  name: string
  code: string
  sku?: string
  category?: string
  unit: string
}

interface ApiProduct {
  id: EntityId
  name: string
  code?: string
  barcode?: string
  sku?: string
  category?: string
  unit?: string
}

interface ApiCell {
  id: EntityId
  address?: string
  zone: Zone
  x?: number
  y?: number
  aisle?: number
  rack?: number
  level?: number
  capacity?: number
  location_type?: string
}

export interface Cell {
  id: EntityId
  address: string
  zone: Zone
  row: number
  slot: number
  level?: number
  capacity?: number
  locationType?: string
}

interface Stock {
  product_id: EntityId
  cell_id: EntityId
  quantity: number
}

interface Movement {
  id: number
  type: OperationType
  product_id: EntityId
  from_cell_id: EntityId | null
  to_cell_id: EntityId | null
  created_at: string
}

export interface Task extends Movement {
  planned_quantity: number
  status: 'pending' | 'completed'
  completed_at?: string | null
}

export interface CreateTaskRequest {
  type: OperationType
  product_id: EntityId
  from_cell_id: EntityId | null
  to_cell_id: EntityId | null
  planned_quantity: number
}

export interface Operation extends Movement {
  task_id: number
  actual_quantity: number
}

export interface Inventory {
  products: Product[]
  cells: Cell[]
  stocks: Stock[]
}

export interface Activity {
  tasks: Task[]
  operations: Operation[]
}

export const operationNames: Record<OperationType, string> = {
  putaway: 'Размещение', transfer: 'Перемещение', pick: 'Отбор'
}

function validId(id: EntityId) {
  return typeof id === 'string' ? id.trim().length > 0 : Number.isSafeInteger(id)
}

function normalizeProduct(product: ApiProduct): Product {
  const code = product.barcode || product.code
  if (!validId(product.id) || typeof product.name !== 'string' || typeof code !== 'string') {
    throw new Error('Сервер вернул некорректный товар')
  }
  return { id: product.id, name: product.name, code, sku: product.sku, category: product.category, unit: product.unit || 'шт.' }
}

function normalizeCell(cell: ApiCell): Cell {
  if (!validId(cell.id) || typeof cell.zone !== 'string') throw new Error('Сервер вернул некорректную ячейку')
  const address = cell.address || String(cell.id)
  const parts = address.split('-')
  const row = Number(parts.at(-2))
  const slot = Number(parts.at(-1))
  return {
    id: cell.id,
    address,
    zone: cell.zone,
    row: cell.aisle ?? (parts.length >= 3 && Number.isSafeInteger(row) && row > 0 ? row : cell.x ?? 1),
    slot: cell.rack ?? (parts.length >= 3 && Number.isSafeInteger(slot) && slot > 0 ? slot : cell.y ?? 1),
    level: cell.level,
    capacity: cell.capacity,
    locationType: cell.location_type
  }
}

function compareCells(a: Cell, b: Cell) {
  return a.zone.localeCompare(b.zone, 'ru') || a.row - b.row || a.slot - b.slot
    || (a.level ?? 0) - (b.level ?? 0) || a.address.localeCompare(b.address, 'ru')
}

async function loadList<T>(path: string): Promise<T[]> {
  const list = await api<T[] | null>(path)
  if (list === null) return []
  if (!Array.isArray(list)) throw new Error('Сервер вернул неверный формат списка: ' + path)
  return list
}

export async function loadInventory(): Promise<Inventory> {
  const [rawProducts, cellList, stockList] = await Promise.all([
    loadList<ApiProduct>('/api/products'),
    loadList<ApiCell>('/api/cells'),
    loadList<Stock>('/api/stocks')
  ])
  const productList = rawProducts.map(normalizeProduct)
  const normalizedCells = cellList.map(normalizeCell).sort(compareCells)
  const productIds = new Set(productList.map(product => product.id))
  const cellIds = new Set(normalizedCells.map(cell => cell.id))
  const quantities = new Map<string, Stock>()
  for (const stock of stockList) {
    if (!productIds.has(stock.product_id) || !cellIds.has(stock.cell_id)
        || !Number.isSafeInteger(stock.quantity) || stock.quantity < 0) {
      throw new Error('Сервер вернул некорректные остатки')
    }
    if (!stock.quantity) continue
    const key = JSON.stringify([stock.product_id, stock.cell_id])
    const previous = quantities.get(key)
    quantities.set(key, { ...stock, quantity: stock.quantity + (previous?.quantity ?? 0) })
  }
  return { products: productList, cells: normalizedCells, stocks: [...quantities.values()] }
}

export async function loadActivity(): Promise<Activity> {
  const [taskList, operationList] = await Promise.all([
    loadList<Task>('/api/tasks'),
    loadList<Operation>('/api/operations')
  ])
  return { tasks: taskList, operations: operationList }
}

export async function createTask(request: CreateTaskRequest): Promise<Task> {
  const task = await api<Task>('/api/tasks', {
    method: 'POST',
    body: JSON.stringify(request)
  })
  if (!task || !Number.isSafeInteger(task.id) || task.id <= 0
      || (task.status !== 'pending' && task.status !== 'completed')
      || task.product_id !== request.product_id || task.type !== request.type
      || task.from_cell_id !== request.from_cell_id || task.to_cell_id !== request.to_cell_id
      || task.planned_quantity !== request.planned_quantity || typeof task.created_at !== 'string') {
    throw new Error('Сервер вернул неожиданный ответ. Обновите список заданий перед повторной отправкой.')
  }
  return task
}

export function createWarehouse({ products, cells, stocks }: Inventory) {
  const productById = new Map(products.map(product => [product.id, product]))
  const cellById = new Map(cells.map(cell => [cell.id, cell]))

  function locationsFor(productId: EntityId) {
    return stocks.filter(stock => stock.product_id === productId)
      .flatMap(stock => {
        const cell = cellById.get(stock.cell_id)
        return cell ? [{ cell, quantity: stock.quantity }] : []
      })
      .sort((a, b) => compareCells(a.cell, b.cell))
  }

  function contentsOf(cellId: EntityId) {
    return stocks.filter(stock => stock.cell_id === cellId)
      .flatMap(stock => {
        const product = productById.get(stock.product_id)
        return product ? [{ product, quantity: stock.quantity }] : []
      })
  }

  return {
    products, cells, stocks, locationsFor, contentsOf,
    getProduct: (id: EntityId) => productById.get(id),
    getCell: (id: EntityId) => cellById.get(id),
    zones: [...new Set(cells.map(cell => cell.zone))],
    occupiedCells: new Set(stocks.map(stock => stock.cell_id)),
    totalQuantity: stocks.reduce((sum, stock) => sum + stock.quantity, 0)
  }
}

export type Warehouse = ReturnType<typeof createWarehouse>
export type OpenMap = (cellId?: EntityId, productId?: EntityId) => void

export type LoadBand = 'empty' | 'low' | 'medium' | 'busy' | 'high' | 'full' | 'unknown'

export const loadLegend: { band: LoadBand; label: string }[] = [
  { band: 'empty', label: '0%' },
  { band: 'low', label: '<25%' },
  { band: 'medium', label: '25–<50%' },
  { band: 'busy', label: '50–<75%' },
  { band: 'high', label: '75–<100%' },
  { band: 'full', label: '100%+' },
  { band: 'unknown', label: 'Нет данных' }
]

export function capacityLoad(quantity: number, capacity?: number): number | null {
  return typeof capacity === 'number' && Number.isSafeInteger(capacity) && capacity > 0
    ? quantity / capacity * 100 : null
}

export function loadBand(percent: number | null): LoadBand {
  if (percent === null) return 'unknown'
  if (percent === 0) return 'empty'
  if (percent < 25) return 'low'
  if (percent < 50) return 'medium'
  if (percent < 75) return 'busy'
  if (percent < 100) return 'high'
  return 'full'
}

const loadNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })
export function loadLabel(percent: number | null) {
  return percent === null ? '—' : loadNumber.format(percent) + '%'
}

export function placementOptions(warehouse: Warehouse, tasks: Task[], productId: EntityId) {
  const incomingByCell = new Map<EntityId, number>()
  for (const task of tasks) {
    if (task.status !== 'pending' || task.to_cell_id === null
        || (task.type !== 'putaway' && task.type !== 'transfer')) continue
    incomingByCell.set(task.to_cell_id, (incomingByCell.get(task.to_cell_id) ?? 0) + task.planned_quantity)
  }

  return warehouse.cells.flatMap(cell => {
    const capacity = cell.capacity
    if (typeof capacity !== 'number' || !Number.isSafeInteger(capacity) || capacity <= 0) return []
    const contents = warehouse.contentsOf(cell.id)
    const occupied = contents.reduce((sum, item) => sum + item.quantity, 0)
    const incoming = incomingByCell.get(cell.id) ?? 0
    const available = Math.max(0, capacity - occupied - incoming)
    const sameProduct = contents.some(item => item.product.id === productId)
    const empty = occupied === 0 && incoming === 0
    return [{
      cell, capacity, available, occupied, incoming,
      priority: sameProduct ? 0 : empty ? 1 : 2,
      reason: sameProduct ? 'Есть тот же товар' : empty ? 'Свободная ячейка' : 'Есть другие товары или поступления'
    }]
  }).sort((a, b) => a.priority - b.priority || a.available - b.available || compareCells(a.cell, b.cell))
}

export function matchesAddress(address: string, query: string) {
  const normalized = (value: string) => value.toUpperCase().trim()
    .replace(/\s*[-–—]\s*/g, '-').replace(/^A/, 'А').replace(/^B/, 'Б')
  const requested = normalized(query)
  const actual = normalized(address)
  return /^[A-ZА-ЯЁ]+-\d+-\d+(?:-\d+)?$/.test(requested) ? actual === requested : actual.includes(requested)
}

export const number = new Intl.NumberFormat('ru-RU').format
