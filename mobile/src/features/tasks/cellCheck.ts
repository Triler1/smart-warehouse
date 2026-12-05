import type { WarehouseTask } from './types'

export type CellRole = 'source' | 'destination'
export type CellProofs = Partial<Record<CellRole, string>>

export interface CellCheck {
  role: CellRole
  address: string
  cellId: number | null
}

const zoneMap: Record<string, string> = { А: 'A', Б: 'B', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X' }

/** QR и Code 128 содержат адрес, не ID ячейки и не код товара. */
export function normalizeCellAddress(raw: string): string | null {
  const text = raw.trim().toUpperCase().replace(/[–—−]/g, '-').replace(/\s*-\s*/g, '-').replace(/\s+/g, '-')
  if (text.length > 128 || !/^[A-ZА-ЯЁ]+(?:-\d+){2,}$/.test(text)) return null
  const [zone, ...parts] = text.split('-')
  return [...zone].map(letter => zoneMap[letter] ?? letter).join('') + '-' + parts.map(part => part.replace(/^0+(?=\d)/, '')).join('-')
}

export function requiredCellChecks(task: Pick<WarehouseTask, 'type' | 'from_cell_id' | 'to_cell_id'>, fromAddress: string, toAddress: string): CellCheck[] {
  const checks: CellCheck[] = []
  if (task.type === 'pick' || task.type === 'transfer') checks.push({ role: 'source', address: fromAddress, cellId: task.from_cell_id })
  if (task.type === 'putaway' || task.type === 'transfer') checks.push({ role: 'destination', address: toAddress, cellId: task.to_cell_id })
  return checks
}

export function verifyCellAddress(check: CellCheck, raw: string): { ok: true; address: string } | { ok: false; error: string } {
  const expected = normalizeCellAddress(check.address)
  if (check.cellId === null || !expected) return { ok: false, error: 'Адрес ячейки не загружен. Обновите список заданий.' }
  if (!raw.trim()) return { ok: false, error: 'Отсканируйте или введите адрес ячейки.' }
  const scanned = normalizeCellAddress(raw)
  if (!scanned) return { ok: false, error: 'Это не код адреса ячейки. Ожидается адрес, например A-1-1.' }
  if (scanned !== expected) return { ok: false, error: `Неверная ячейка: ${scanned}. Нужна ${check.address}.` }
  return { ok: true, address: expected }
}

export function cellChecksComplete(checks: CellCheck[], proofs: CellProofs): boolean {
  return checks.length > 0 && checks.every(check => {
    const expected = normalizeCellAddress(check.address)
    return check.cellId !== null && expected !== null && proofs[check.role] === expected
  })
}

/** При изменении источника снова проверяем назначение. */
export function invalidateCellProof(proofs: CellProofs, role: CellRole): CellProofs {
  if (role === 'source') return {}
  return { source: proofs.source }
}
