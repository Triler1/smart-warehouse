export type TaskType = 'putaway' | 'transfer' | 'pick'
export type TaskStatus = 'pending' | 'completed'

export interface WarehouseTask {
  id: number
  type: TaskType
  product_id: number
  from_cell_id: number | null
  to_cell_id: number | null
  planned_quantity: number
  status: TaskStatus
  created_at: string
}

export interface Product {
  id: number
  sku?: string
  name: string
  barcode?: string
  category?: string
  unit?: string
  code?: string
}

export interface Cell {
  id: number
  address: string
  zone: string
  x: number
  y: number
}

export interface TaskDisplay {
  task: WarehouseTask
  productName: string
  unit: string
  fromAddress: string
  toAddress: string
}

export const TASK_TYPE_LABELS: Record<TaskType, string> = {
  putaway: 'Размещение',
  transfer: 'Перемещение',
  pick: 'Отбор'
}
