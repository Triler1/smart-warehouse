/**
 * Запросы голосового модуля к общему REST API (docs/api.md) через общий
 * клиент mobile/src/api.ts (адрес сервера — VITE_API_BASE_URL в mobile/.env):
 *   GET /api/cells              → [{ id, address, zone, x, y }]
 *   GET /api/cells/{id}/stocks  → [{ product_id, name, quantity }]
 *   GET /api/products           → [{ id, name, code }]
 */
import { api } from '../../api'

export interface Cell {
  id: number
  address: string
  zone?: string
  x?: number
  y?: number
}

export interface Product {
  id: number
  name: string
  code: string
}

export interface CellStockLine {
  product_id: number
  name: string
  code?: string
  quantity: number
}

/** Понятный текст вместо "Failed to fetch" / "Unexpected token". */
async function get<T>(path: string): Promise<T> {
  try {
    return await api<T>(path)
  } catch (e) {
    const msg = String((e as Error)?.message ?? e)
    if (e instanceof TypeError || /fetch|network|JSON|token/i.test(msg)) {
      throw new Error('Нет связи с сервером. Проверьте Wi‑Fi и VITE_API_BASE_URL в mobile/.env.')
    }
    throw e instanceof Error ? e : new Error(msg)
  }
}

/** На случай, если сервер вернёт обёртку { items | data: [...] } вместо массива. */
function unwrap<T>(body: unknown): T[] {
  if (Array.isArray(body)) return body as T[]
  if (body && typeof body === 'object') {
    const o = body as Record<string, unknown>
    for (const k of ['items', 'data', 'stocks', 'products', 'cells', 'tasks']) {
      if (Array.isArray(o[k])) return o[k] as T[]
    }
  }
  return []
}

export async function fetchCells(): Promise<Cell[]> {
  return unwrap<Cell>(await get('/api/cells'))
}

export async function fetchProducts(): Promise<Product[]> {
  return unwrap<Product>(await get('/api/products'))
}

/**
 * Содержимое ячейки с названиями и кодами товаров. Пустые позиции (quantity = 0)
 * отбрасываются. Код и недостающее название берутся из /api/products.
 */
export async function fetchCellContents(cellId: number | string): Promise<CellStockLine[]> {
  const [raw, products] = await Promise.all([
    get<unknown>(`/api/cells/${cellId}/stocks`),
    fetchProducts().catch(() => [] as Product[]),
  ])
  const byId = new Map(products.map((p) => [Number(p.id), p]))
  return unwrap<Record<string, unknown>>(raw)
    .map((r) => {
      const nested = (r.product ?? {}) as Record<string, unknown>
      const pid = Number(r.product_id ?? nested.id ?? r.id)
      const p = byId.get(pid)
      return {
        product_id: pid,
        name: String(r.name ?? r.product_name ?? nested.name ?? p?.name ?? `Товар #${pid}`),
        code: (r.code ?? nested.code ?? p?.code) as string | undefined,
        quantity: Number(r.quantity ?? 0),
      }
    })
    .filter((l) => l.quantity > 0)
}

export interface StockRow {
  product_id: number
  cell_id: number
  quantity: number
}

export interface Task {
  id: number
  type: string
  product_id: number
  from_cell_id: number | null
  to_cell_id: number | null
  planned_quantity: number
  status: string
  created_at?: string
}

export async function fetchStocks(): Promise<StockRow[]> {
  return unwrap<StockRow>(await get('/api/stocks')).map((s) => ({
    product_id: Number(s.product_id),
    cell_id: Number(s.cell_id),
    quantity: Number(s.quantity ?? 0),
  }))
}

export async function fetchTasks(): Promise<Task[]> {
  return unwrap<Task>(await get('/api/tasks'))
}
