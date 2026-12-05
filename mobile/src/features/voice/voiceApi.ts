/**
 * Запросы голосового модуля к общему REST API (docs/api.md) через общий
 * клиент mobile/src/api.ts (адрес сервера — VITE_API_BASE_URL в mobile/.env):
 *   GET /api/cells              → [{ id, address?, zone, ... }]
 *   GET /api/cells/{id}/stocks  → [{ product_id, name, quantity }]
 *   GET /api/products           → [{ id, name, barcode|code }]
 * Идентификаторы API сохраняют исходный тип (строка Go или число mock).
 */
import { api } from '../../api'

export type EntityId = string | number

export interface Cell {
  id: EntityId
  address: string
  zone?: string
  x?: number
  y?: number
}

export interface Product {
  id: EntityId
  name: string
  code: string
  sku?: string
  unit?: string
}

export interface CellStockLine {
  product_id: EntityId
  name: string
  code?: string
  unit?: string
  quantity: number
}

/** Понятный текст вместо "Failed to fetch" / "Unexpected token". */
async function get<T>(path: string): Promise<T> {
  try {
    return await api<T>(path)
  } catch (e) {
    const msg = String((e as Error)?.message ?? e)
    if (e instanceof Error && e.name === 'TimeoutError') {
      throw new Error('Сервер не ответил за 8 секунд.')
    }
    if (e instanceof TypeError || /fetch|network|JSON|token/i.test(msg)) {
      throw new Error('Нет связи с сервером. Проверьте Wi‑Fi и VITE_API_BASE_URL в mobile/.env.')
    }
    throw e instanceof Error ? e : new Error(msg)
  }
}

/** На случай, если сервер вернёт обёртку { items | data: [...] } вместо массива. */
function unwrap<T>(body: unknown): T[] {
  if (Array.isArray(body)) return body as T[]
  if (body === null) return []
  if (body && typeof body === 'object') {
    const o = body as Record<string, unknown>
    for (const k of ['items', 'data', 'stocks', 'products', 'cells', 'tasks']) {
      if (Array.isArray(o[k])) return o[k] as T[]
    }
  }
  throw new Error('Сервер вернул неверный формат списка.')
}

function id(value: unknown): EntityId {
  if ((typeof value === 'string' && value.trim()) || (typeof value === 'number' && Number.isSafeInteger(value))) return value as EntityId
  throw new Error('В ответе сервера отсутствует идентификатор.')
}

export async function fetchCells(): Promise<Cell[]> {
  return unwrap<Omit<Cell, 'address'> & { address?: string }>(await get('/api/cells'))
    .map(cell => ({
      ...cell,
      id: id(cell.id),
      address: cell.address || String(id(cell.id))
    }))
}

export async function fetchProducts(): Promise<Product[]> {
  return unwrap<Omit<Product, 'code'> & { code?: string; barcode?: string }>(await get('/api/products'))
    .map(product => {
      const code = product.barcode || product.code
      if (typeof code !== 'string') throw new Error('У товара отсутствует код.')
      return { ...product, id: id(product.id), code }
    })
}

/**
 * Содержимое ячейки с названиями и кодами товаров. Пустые позиции (quantity = 0)
 * отбрасываются. Код и недостающее название берутся из /api/products.
 */
export async function fetchCellContents(cellId: EntityId): Promise<CellStockLine[]> {
  const [raw, products] = await Promise.all([
    get<unknown>(`/api/cells/${encodeURIComponent(cellId)}/stocks`),
    fetchProducts().catch(() => [] as Product[]),
  ])
  const byId = new Map(products.map((p) => [p.id, p]))
  return unwrap<Record<string, unknown>>(raw)
    .map((r) => {
      const nested = (r.product ?? {}) as Record<string, unknown>
      const pid = id(r.product_id ?? nested.id ?? r.id)
      const p = byId.get(pid)
      return {
        product_id: pid,
        name: String(r.name ?? r.product_name ?? nested.name ?? p?.name ?? `Товар #${pid}`),
        code: (r.barcode ?? r.code ?? nested.barcode ?? nested.code ?? p?.code) as string | undefined,
        unit: (r.unit ?? nested.unit ?? p?.unit) as string | undefined,
        quantity: Number(r.quantity ?? 0),
      }
    })
    .filter((l) => l.quantity > 0)
}

export interface StockRow {
  product_id: EntityId
  cell_id: EntityId
  quantity: number
}

export interface Task {
  id: number
  type: string
  product_id: EntityId
  from_cell_id: EntityId | null
  to_cell_id: EntityId | null
  planned_quantity: number
  status: string
  created_at?: string
}

export async function fetchStocks(): Promise<StockRow[]> {
  return unwrap<StockRow>(await get('/api/stocks')).map((s) => ({
    product_id: id(s.product_id),
    cell_id: id(s.cell_id),
    quantity: Number(s.quantity ?? 0),
  }))
}

export async function fetchTasks(): Promise<Task[]> {
  return unwrap<Task>(await get('/api/tasks'))
}
