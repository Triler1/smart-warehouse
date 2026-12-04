// A local demonstration snapshot. The IDs and quantities use the fields in docs/api.md.
export type Page = 'products' | 'tasks' | 'warehouse' | 'operations'
export type Zone = 'А' | 'Б'
export type OperationType = 'putaway' | 'transfer' | 'pick'

export interface Product {
  id: number
  name: string
  code: string
}

export interface Cell {
  id: number
  address: string
  zone: Zone
  row: number
  slot: number
}

interface Stock {
  product_id: number
  cell_id: number
  quantity: number
}

interface TaskDetails {
  id: number
  type: OperationType
  product_id: number
  from_cell_id: number | null
  to_cell_id: number | null
  planned_quantity: number
}

export type Task = TaskDetails & (
  { status: 'pending'; completed_at: null; actual_quantity: null }
  | { status: 'completed'; completed_at: string; actual_quantity: number }
)

export const zones: Zone[] = ['А', 'Б']
export const products: Product[] = [
  { id: 1, name: 'Подшипник 6204-2RS', code: 'BRG-6204' },
  { id: 2, name: 'Ремень клиновой А-850', code: 'BLT-A850' },
  { id: 3, name: 'Болт М10 × 40', code: 'HEX-1040' },
  { id: 4, name: 'Гайка М8', code: 'NUT-0008' },
  { id: 5, name: 'Шайба плоская 10 мм', code: 'WSH-0010' },
  { id: 6, name: 'Муфта соединительная 20 мм', code: 'CPL-0020' },
  { id: 7, name: 'Кольцо уплотнительное 25 × 3', code: 'RNG-2503' },
  { id: 8, name: 'Фильтр воздушный', code: 'FLT-0140' },
  { id: 9, name: 'Датчик индуктивный М12', code: 'SNS-0012' },
  { id: 10, name: 'Шпонка 6 × 6 × 32', code: 'KEY-0632' },
  { id: 11, name: 'Втулка бронзовая 20 мм', code: 'BSH-0020' },
  { id: 12, name: 'Сальник 35 × 52 × 7', code: 'OIL-3552' }
]

export const cells: Cell[] = zones.flatMap((zone, zoneIndex) =>
  Array.from({ length: 12 }, (_, index) => {
    const row = Math.floor(index / 4) + 1
    const slot = index % 4 + 1
    return { id: zoneIndex * 12 + index + 1, zone, row, slot, address: [zone, row, slot].join('-') }
  })
)

const stocks: Stock[] = [
  { product_id: 1, cell_id: 1, quantity: 6 }, { product_id: 1, cell_id: 2, quantity: 1 },
  { product_id: 2, cell_id: 6, quantity: 6 }, { product_id: 2, cell_id: 16, quantity: 4 },
  { product_id: 3, cell_id: 13, quantity: 96 }, { product_id: 3, cell_id: 14, quantity: 48 },
  { product_id: 4, cell_id: 15, quantity: 120 }, { product_id: 4, cell_id: 16, quantity: 36 },
  { product_id: 5, cell_id: 17, quantity: 80 }, { product_id: 6, cell_id: 3, quantity: 5 },
  { product_id: 7, cell_id: 9, quantity: 24 }, { product_id: 7, cell_id: 20, quantity: 8 },
  { product_id: 8, cell_id: 19, quantity: 4 }, { product_id: 10, cell_id: 18, quantity: 18 },
  { product_id: 11, cell_id: 12, quantity: 12 }, { product_id: 12, cell_id: 24, quantity: 10 }
]

export const operationNames: Record<OperationType, string> = {
  putaway: 'Размещение', transfer: 'Перемещение', pick: 'Отбор'
}

// The three completed tasks explain the 6/1 bearing balance in the demonstration.
export const tasks: Task[] = [
  { id: 5, type: 'pick', product_id: 3, from_cell_id: 13, to_cell_id: null, planned_quantity: 8, actual_quantity: null, status: 'pending', completed_at: null },
  { id: 4, type: 'transfer', product_id: 2, from_cell_id: 6, to_cell_id: 5, planned_quantity: 2, actual_quantity: null, status: 'pending', completed_at: null },
  { id: 3, type: 'pick', product_id: 1, from_cell_id: 2, to_cell_id: null, planned_quantity: 3, actual_quantity: 3, status: 'completed', completed_at: '2026-12-04T14:26:00+03:00' },
  { id: 2, type: 'transfer', product_id: 1, from_cell_id: 1, to_cell_id: 2, planned_quantity: 4, actual_quantity: 4, status: 'completed', completed_at: '2026-12-04T14:18:00+03:00' },
  { id: 1, type: 'putaway', product_id: 1, from_cell_id: null, to_cell_id: 1, planned_quantity: 10, actual_quantity: 10, status: 'completed', completed_at: '2026-12-04T14:10:00+03:00' }
]

const productById = new Map(products.map(product => [product.id, product]))
const cellById = new Map(cells.map(cell => [cell.id, cell]))
export const getProduct = (id: number) => productById.get(id)!
export const getCell = (id: number) => cellById.get(id)!

export function locationsFor(productId: number) {
  return stocks.filter(stock => stock.product_id === productId)
    .map(stock => ({ cell: getCell(stock.cell_id), quantity: stock.quantity }))
}

export function contentsOf(cellId: number) {
  return stocks.filter(stock => stock.cell_id === cellId)
    .map(stock => ({ product: getProduct(stock.product_id), quantity: stock.quantity }))
}

export const occupiedCells = new Set(stocks.map(stock => stock.cell_id))
export const totalQuantity = stocks.reduce((sum, stock) => sum + stock.quantity, 0)
export const openTasks = tasks.filter(task => task.status === 'pending').length

export function matchesAddress(address: string, query: string) {
  const normalized = query.toUpperCase().replace(/^A/, 'А').replace(/^B/, 'Б')
  return address.includes(normalized)
}

export const number = new Intl.NumberFormat('ru-RU').format
