import type { Cell, Product, WarehouseTask } from './features/tasks/types'

const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? 'http://10.0.2.2:8080').replace(/\/$/, '')
const useMock = import.meta.env.VITE_USE_MOCK === 'true'

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export function friendlyError(error: unknown, fallback = 'Не удалось выполнить запрос'): string {
  const message = error instanceof Error ? error.message : String(error ?? '')
  return error instanceof TypeError || /failed to fetch|network|net::|connection|timed? ?out/i.test(message)
    ? 'Нет связи с сервером. Проверьте подключение к сети.'
    : message || fallback
}

const mockCells: Cell[] = [
  { id: 1, address: 'A-01-01', zone: 'A', x: 1, y: 1 },
  { id: 2, address: 'B-02-03', zone: 'B', x: 2, y: 3 }
]

const mockProducts: Product[] = [
  {
    id: 101,
    sku: 'P0101',
    name: 'Терминал сбора данных',
    barcode: '4600000000001',
    code: '4600000000001',
    category: 'Оборудование',
    unit: 'шт.'
  },
  {
    id: 102,
    sku: 'P0102',
    name: 'Принтер этикеток Zebra',
    barcode: '4600000000002',
    code: '4600000000002',
    category: 'Оборудование',
    unit: 'шт.'
  },
  {
    id: 103,
    sku: 'P0103',
    name: 'Сканер штрихкодов Honeywell',
    barcode: '4601234567890',
    code: '4601234567890',
    category: 'Оборудование',
    unit: 'шт.'
  }
]

const mockOperations: { task_id: number; actual_quantity: number }[] = []
let mockTasks: WarehouseTask[] = [
  {
    id: 1,
    type: 'putaway',
    product_id: 101,
    from_cell_id: null,
    to_cell_id: 1,
    planned_quantity: 10,
    status: 'pending',
    created_at: '2026-12-05T09:00:00.000Z'
  },
  {
    id: 2,
    type: 'transfer',
    product_id: 102,
    from_cell_id: 1,
    to_cell_id: 2,
    planned_quantity: 5,
    status: 'pending',
    created_at: '2026-12-05T09:01:00.000Z'
  },
  {
    id: 3,
    type: 'pick',
    product_id: 103,
    from_cell_id: 2,
    to_cell_id: null,
    planned_quantity: 3,
    status: 'pending',
    created_at: '2026-12-05T09:02:00.000Z'
  }
]

/** Остатки mock-склада: нужны голосовым командам «Остатки в ячейке…» и «Где лежит…». */
const mockStocks: { product_id: number; cell_id: number; quantity: number }[] = [
  { product_id: 102, cell_id: 1, quantity: 5 },
  { product_id: 103, cell_id: 2, quantity: 7 }
]

function mockChangeStock(productId: number, cellId: number | null, delta: number) {
  if (cellId === null) return
  const row = mockStocks.find((item) => item.product_id === productId && item.cell_id === cellId)
  if (row) row.quantity += delta
  else mockStocks.push({ product_id: productId, cell_id: cellId, quantity: delta })
}

function mockGetProductByCode(code: string) {
  const product = mockProducts.find((item) => item.barcode === code || item.code === code)
  if (!product) throw new ApiError('Неизвестный код', 404)
  return { ...product, barcode: product.barcode ?? product.code }
}

function mockCompleteTask(id: number, actualQuantity: number) {
  const task = mockTasks.find((item) => item.id === id)
  if (!task) throw new ApiError('Задание не найдено', 404)
  if (task.status === 'completed') throw new ApiError('задание уже выполнено', 409)
  if (task.from_cell_id !== null) {
    const available = mockStocks.find((item) => item.product_id === task.product_id && item.cell_id === task.from_cell_id)
    if (!available || available.quantity < actualQuantity) throw new ApiError('недостаточно товара в ячейке', 409)
  }
  mockChangeStock(task.product_id, task.from_cell_id, -actualQuantity)
  mockChangeStock(task.product_id, task.to_cell_id, actualQuantity)
  mockTasks = mockTasks.map((item) => item.id === id ? { ...item, status: 'completed' } : item)
  mockOperations.push({ task_id: id, actual_quantity: actualQuantity })
  return { ...task, status: 'completed' as const, actual_quantity: actualQuantity }
}

async function mockApi<T>(path: string, options: RequestInit): Promise<T> {
  const [pathname] = path.split('?')
  const method = (options.method ?? 'GET').toUpperCase()

  if (method === 'GET' && pathname === '/api/tasks') {
    return [...mockTasks] as unknown as T
  }

  if (method === 'GET' && pathname === '/api/products') {
    return [...mockProducts] as unknown as T
  }

  if (method === 'GET' && pathname === '/api/operations') {
    return [...mockOperations] as unknown as T
  }

  if (method === 'GET' && pathname === '/api/cells') {
    return [...mockCells] as unknown as T
  }

  if (method === 'GET' && pathname === '/api/stocks') {
    return mockStocks.map((item) => ({ ...item })) as unknown as T
  }

  const cellStocksMatch = pathname.match(/^\/api\/cells\/(\d+)\/stocks$/)
  if (method === 'GET' && cellStocksMatch) {
    const cellId = Number(cellStocksMatch[1])
    if (!mockCells.some((cell) => cell.id === cellId)) throw new ApiError('ячейка не найдена', 404)
    return mockStocks
      .filter((item) => item.cell_id === cellId)
      .map((item) => ({
        product_id: item.product_id,
        name: mockProducts.find((product) => product.id === item.product_id)?.name ?? `Товар #${item.product_id}`,
        quantity: item.quantity
      })) as unknown as T
  }

  const codePrefix = '/api/products/by-code/'
  if (method === 'GET' && pathname.startsWith(codePrefix)) {
    const code = decodeURIComponent(pathname.slice(codePrefix.length))
    return mockGetProductByCode(code) as unknown as T
  }

  const completeMatch = pathname.match(/^\/api\/tasks\/(\d+)\/complete$/)
  if (method === 'POST' && completeMatch) {
    const body = options.body ? JSON.parse(String(options.body)) : {}
    return mockCompleteTask(Number(completeMatch[1]), Number(body.actual_quantity)) as unknown as T
  }

  throw new ApiError(`HTTP 404`, 404)
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (useMock) return mockApi<T>(path, options)

  const headers = new Headers(options.headers)
  if (options.body) headers.set('Content-Type', 'application/json')
  const response = await fetch(baseUrl + path, { ...options, headers })

  let data: unknown = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const error =
      data && typeof data === 'object' && 'error' in data ? String(data.error) : `HTTP ${response.status}`
    throw new ApiError(error, response.status)
  }

  return data as T
}

/** Задания в статусе pending (готовые к выполнению). */
export async function getPendingTasks(): Promise<WarehouseTask[]> {
  const tasks = await api<WarehouseTask[]>('/api/tasks')
  return tasks.filter((task) => task.status === 'pending')
}

/** Поиск товара по штрихкоду. Для неизвестного кода выбрасывает ApiError(404). */
export async function getProductByCode(code: string): Promise<Product> {
  return api<Product>(`/api/products/by-code/${encodeURIComponent(code)}`)
}

/** Подтверждение задания; для pick обязателен scannedCode. */
export async function completeTask(
  id: number,
  actualQuantity: number,
  scannedCode: string | null
): Promise<WarehouseTask> {
  return api<WarehouseTask>(`/api/tasks/${id}/complete`, {
    method: 'POST',
    body: JSON.stringify({
      actual_quantity: actualQuantity,
      scanned_code: scannedCode
    })
  })
}
