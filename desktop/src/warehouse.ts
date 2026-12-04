import { computed, shallowRef } from 'vue'
import { api } from './api'

export type Page = 'products' | 'tasks' | 'warehouse' | 'operations'
export type Zone = string
export type OperationType = 'putaway' | 'transfer' | 'pick'

export interface Product {
  id: number
  name: string
  code: string
}

interface ApiCell {
  id: number
  address: string
  zone: Zone
  x: number
  y: number
}

export interface Cell extends ApiCell {
  row: number
  slot: number
}

interface Stock {
  product_id: number
  cell_id: number
  quantity: number
}

interface Movement {
  id: number
  type: OperationType
  product_id: number
  from_cell_id: number | null
  to_cell_id: number | null
  created_at: string
}

export interface Task extends Movement {
  planned_quantity: number
  status: 'pending' | 'completed'
  completed_at?: string | null
}

export interface Operation extends Movement {
  task_id: number
  actual_quantity: number
}

interface Inventory {
  products: Product[]
  cells: Cell[]
  stocks: Stock[]
}

interface Activity {
  tasks: Task[]
  operations: Operation[]
}

export const inventory = shallowRef<Inventory | null>(null)
export const activity = shallowRef<Activity | null>(null)

export const products = computed(() => inventory.value?.products ?? [])
export const cells = computed(() => inventory.value?.cells ?? [])
export const stocks = computed(() => inventory.value?.stocks ?? [])
export const zones = computed(() => [...new Set(cells.value.map(cell => cell.zone))])
export const tasks = computed(() => activity.value?.tasks ?? [])
export const operations = computed(() => activity.value?.operations ?? [])

export const operationNames: Record<OperationType, string> = {
  putaway: 'Размещение', transfer: 'Перемещение', pick: 'Отбор'
}

function normalizeCell(cell: ApiCell): Cell {
  const parts = cell.address.split('-')
  const row = Number(parts.at(-2))
  const slot = Number(parts.at(-1))
  return {
    ...cell,
    row: parts.length >= 3 && Number.isSafeInteger(row) && row > 0 ? row : cell.x,
    slot: parts.length >= 3 && Number.isSafeInteger(slot) && slot > 0 ? slot : cell.y
  }
}

export async function loadInventory() {
  const [productList, cellList, stockList] = await Promise.all([
    api<Product[]>('/api/products'),
    api<ApiCell[]>('/api/cells'),
    api<Stock[]>('/api/stocks')
  ])
  const normalizedCells = cellList.map(normalizeCell).sort((a, b) =>
    a.zone.localeCompare(b.zone, 'ru') || a.row - b.row || a.slot - b.slot)
  const productIds = new Set(productList.map(product => product.id))
  const cellIds = new Set(normalizedCells.map(cell => cell.id))
  const quantities = new Map<string, Stock>()
  for (const stock of stockList) {
    if (!productIds.has(stock.product_id) || !cellIds.has(stock.cell_id)
        || !Number.isSafeInteger(stock.quantity) || stock.quantity < 0) {
      throw new Error('Сервер вернул некорректные остатки')
    }
    if (!stock.quantity) continue
    const key = stock.product_id + ':' + stock.cell_id
    const previous = quantities.get(key)
    quantities.set(key, { ...stock, quantity: stock.quantity + (previous?.quantity ?? 0) })
  }
  inventory.value = { products: productList, cells: normalizedCells, stocks: [...quantities.values()] }
}

export async function loadActivity() {
  const [taskList, operationList] = await Promise.all([
    api<Task[]>('/api/tasks'),
    api<Operation[]>('/api/operations')
  ])
  activity.value = { tasks: taskList, operations: operationList }
}

const productById = computed(() => new Map(products.value.map(product => [product.id, product])))
const cellById = computed(() => new Map(cells.value.map(cell => [cell.id, cell])))
export const getProduct = (id: number) => productById.value.get(id)
export const getCell = (id: number) => cellById.value.get(id)

export function locationsFor(productId: number) {
  return stocks.value.filter(stock => stock.product_id === productId)
    .flatMap(stock => {
      const cell = getCell(stock.cell_id)
      return cell ? [{ cell, quantity: stock.quantity }] : []
    })
    .sort((a, b) => a.cell.zone.localeCompare(b.cell.zone, 'ru') || a.cell.row - b.cell.row || a.cell.slot - b.cell.slot)
}

export function contentsOf(cellId: number) {
  return stocks.value.filter(stock => stock.cell_id === cellId)
    .flatMap(stock => {
      const product = getProduct(stock.product_id)
      return product ? [{ product, quantity: stock.quantity }] : []
    })
}

export const occupiedCells = computed(() => new Set(stocks.value.map(stock => stock.cell_id)))
export const totalQuantity = computed(() => stocks.value.reduce((sum, stock) => sum + stock.quantity, 0))
export const openTasks = computed(() => tasks.value.filter(task => task.status === 'pending').length)

export function matchesAddress(address: string, query: string) {
  const normalized = (value: string) => value.toUpperCase().replace(/^A/, 'А').replace(/^B/, 'Б')
  return normalized(address).includes(normalized(query))
}

export const number = new Intl.NumberFormat('ru-RU').format
