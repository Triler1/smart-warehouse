/**
 * Логика голосовых запросов без UI: фраза → команда → данные API → ответ
 * для экрана и озвучки.
 *
 *   «Остатки в ячейке А-1-1»  → товары и количества в ячейке (обязательная команда ТЗ)
 *   «Где лежит скотч»         → ячейки, где есть товар, и количества
 *   «Мои задания»             → невыполненные задания
 */
import { displayCandidate, guessPartsCount, resolveCell } from './addressParser'
import { detectIntent, matchProducts, pluralTasks, TASK_TYPE_RU } from './intents'
import {
  fetchCellContents,
  fetchCells,
  fetchProducts,
  fetchStocks,
  fetchTasks,
  type Cell,
} from './voiceApi'

export type VoiceIntentKind = 'cell' | 'product' | 'tasks' | 'unknown'
export type VoiceResultStatus = 'ok' | 'empty' | 'not-recognized' | 'unknown-address' | 'not-found' | 'error'

export interface VoiceLine {
  key: string
  title: string
  subtitle?: string
  quantity?: number
}

export interface VoiceResult {
  intent: VoiceIntentKind
  status: VoiceResultStatus
  heard: string // что распознано
  subjectLabel: string // «Адрес» / «Товар» / «Команда»
  subject: string | null // распознанный адрес, найденный товар и т.п. (показывается рядом с результатом)
  address: string | null // распознанный адрес ячейки (для команды cell)
  lines: VoiceLine[]
  answer: string // текст для экрана и синтеза речи
}

export const HINT_PHRASE = 'Остатки в ячейке А-1-1'
export const EXTRA_HINTS = ['Где лежит скотч', 'Мои задания']

/** 1 штука, 2 штуки, 5 штук. */
function pluralForm(n: number, forms: [string, string, string]): string {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return forms[2]
  if (b === 1) return forms[0]
  if (b >= 2 && b <= 4) return forms[1]
  return forms[2]
}

export function pluralPieces(n: number): string {
  return pluralForm(n, ['штука', 'штуки', 'штук'])
}

function spokenQuantity(n: number, unit?: string): string {
  const normalized = unit?.toLowerCase().trim().replace(/\.$/, '')
  const noun = normalized === 'упак' ? pluralForm(n, ['упаковка', 'упаковки', 'упаковок'])
    : normalized === 'бут' ? pluralForm(n, ['бутылка', 'бутылки', 'бутылок'])
    : !normalized || normalized === 'шт' ? pluralPieces(n) : unit
  return n + ' ' + noun
}

/** "А-1-1" → "А 1 1": так TTS не читает дефис как «минус». */
export function spokenAddress(address: string): string {
  return address.replace(/[\-–—_.]+/g, ' ').replace(/\s+/g, ' ').trim()
}

export function buildAnswer(address: string, lines: { name: string; quantity: number; unit?: string }[]): string {
  if (!lines.length) return `Ячейка ${spokenAddress(address)} пуста.`
  const items = lines.map((l) => `${l.name} — ${spokenQuantity(l.quantity, l.unit)}`)
  return `В ячейке ${spokenAddress(address)}: ${items.join('; ')}.`
}

const base = (intent: VoiceIntentKind, heard: string, subjectLabel: string) => ({
  intent,
  heard,
  subjectLabel,
  subject: null as string | null,
  address: null as string | null,
  lines: [] as VoiceLine[],
})

const errorText = (e: unknown, fallback: string) => (e as Error)?.message || fallback

/* ------------------------------ Остатки в ячейке ------------------------------ */

async function cellQuery(phrases: string[]): Promise<VoiceResult> {
  const r = base('cell', phrases[0] ?? '', 'Адрес')
  let cells: Cell[]
  try {
    cells = await fetchCells()
  } catch (e) {
    return { ...r, status: 'error', answer: errorText(e, 'Не удалось получить список ячеек.') }
  }
  const hit = resolveCell(phrases, cells)
  if (!hit) {
    const guess = displayCandidate(phrases, guessPartsCount(cells))
    if (guess) {
      return {
        ...r, status: 'unknown-address', subject: guess, address: guess,
        answer: `Ячейка ${spokenAddress(guess)} не найдена на складе.`,
      }
    }
    return {
      ...r, status: 'not-recognized',
      answer: `Не удалось распознать адрес ячейки. Скажите, например: «${HINT_PHRASE}».`,
    }
  }
  const addr = hit.cell.address
  try {
    const contents = await fetchCellContents(hit.cell.id)
    return {
      ...r,
      heard: hit.phrase,
      status: contents.length ? 'ok' : 'empty',
      subject: addr,
      address: addr,
      lines: contents.map((l) => ({ key: String(l.product_id), title: l.name, subtitle: l.code, quantity: l.quantity })),
      answer: buildAnswer(addr, contents),
    }
  } catch (e) {
    return { ...r, heard: hit.phrase, status: 'error', subject: addr, address: addr,
      answer: errorText(e, 'Не удалось получить остатки ячейки.') }
  }
}

/* ------------------------------- Где лежит товар ------------------------------- */

async function productQuery(phrases: string[]): Promise<VoiceResult> {
  const r = base('product', phrases[0] ?? '', 'Товар')
  try {
    const [products, cells, stocks] = await Promise.all([fetchProducts(), fetchCells(), fetchStocks()])
    let found: typeof products = []
    let heard = r.heard
    let query = ''
    for (const p of phrases) {
      const it = detectIntent(p)
      if (it.kind !== 'product') continue
      query ||= it.query
      found = matchProducts(it.query, products)
      if (found.length) {
        heard = p
        query = it.query
        break
      }
    }
    if (!found.length) {
      return {
        ...r, status: 'not-found', subject: query || null,
        answer: query ? `Товар «${query}» не найден в справочнике.` : 'Не понял, какой товар найти.',
      }
    }
    const cellById = new Map(cells.map((c) => [c.id, c]))
    const lines: VoiceLine[] = []
    const parts: string[] = []
    for (const p of found) {
      const rows = stocks
        .filter((s) => s.product_id === p.id && s.quantity > 0)
        .map((s) => ({ addr: cellById.get(s.cell_id)?.address ?? `#${s.cell_id}`, qty: s.quantity }))
        .sort((a, b) => a.addr.localeCompare(b.addr, 'ru', { numeric: true }))
      if (!rows.length) {
        parts.push(`${p.name}: на складе нет.`)
        lines.push({ key: `${p.id}-none`, title: p.name, subtitle: 'нет на складе', quantity: 0 })
        continue
      }
      for (const row of rows) {
        lines.push({ key: `${p.id}-${row.addr}`, title: row.addr, subtitle: p.name, quantity: row.qty })
      }
      const total = rows.reduce((s, x) => s + x.qty, 0)
      const where = rows.map((x) => `${spokenAddress(x.addr)} — ${spokenQuantity(x.qty, p.unit)}`).join('; ')
      parts.push(
        rows.length > 1
          ? `${p.name}: в ячейках ${where}. Всего ${spokenQuantity(total, p.unit)}.`
          : `${p.name}: ячейка ${where}.`,
      )
    }
    const anyStock = lines.some((l) => (l.quantity ?? 0) > 0)
    return {
      ...r, heard, status: anyStock ? 'ok' : 'empty',
      subject: found.map((p) => p.name).join(', '),
      lines, answer: parts.join(' '),
    }
  } catch (e) {
    return { ...r, status: 'error', answer: errorText(e, 'Не удалось получить остатки.') }
  }
}

/* --------------------------------- Мои задания -------------------------------- */

async function tasksQuery(phrases: string[]): Promise<VoiceResult> {
  const r = base('tasks', phrases[0] ?? '', 'Команда')
  try {
    const [tasks, products, cells] = await Promise.all([fetchTasks(), fetchProducts(), fetchCells()])
    const pending = tasks
      .filter((t) => t.status !== 'completed')
      .sort((a, b) => Number(a.id) - Number(b.id))
    if (!pending.length) {
      return { ...r, status: 'empty', subject: 'Мои задания', answer: 'Невыполненных заданий нет.' }
    }
    const productById = new Map(products.map((p) => [p.id, p]))
    const addr = new Map(cells.map((c) => [c.id, c.address]))
    const route = (t: (typeof pending)[number]) => {
      const from = t.from_cell_id != null ? addr.get(t.from_cell_id) : null
      const to = t.to_cell_id != null ? addr.get(t.to_cell_id) : null
      return [from && `из ${from}`, to && `в ${to}`].filter(Boolean).join(' ')
    }
    const lines: VoiceLine[] = pending.map((t) => ({
      key: String(t.id),
      title: `№${t.id} · ${TASK_TYPE_RU[t.type] ?? t.type}`,
      subtitle: `${productById.get(t.product_id)?.name ?? `Товар #${t.product_id}`} ${route(t)}`.trim(),
      quantity: Number(t.planned_quantity),
    }))
    const spoken = pending.slice(0, 3).map((t) => {
      const q = Number(t.planned_quantity)
      const product = productById.get(t.product_id)
      return `${TASK_TYPE_RU[t.type] ?? t.type}, ${product?.name ?? 'товар'}, ${spokenQuantity(q, product?.unit)} ${spokenAddress(route(t))}`.trim()
    })
    const more = pending.length > 3 ? ` И ещё ${pending.length - 3}.` : ''
    return {
      ...r, status: 'ok', subject: 'Мои задания', lines,
      answer: `Ожидают выполнения ${pending.length} ${pluralTasks(pending.length)}: ${spoken.join('; ')}.${more}`,
    }
  } catch (e) {
    return { ...r, status: 'error', answer: errorText(e, 'Не удалось получить задания.') }
  }
}

/* ---------------------------------- Диспетчер --------------------------------- */

/** Обработать гипотезы распознавания (лучшая — первая) и сходить в API. */
export async function runVoiceQuery(phrases: string[]): Promise<VoiceResult> {
  const list = phrases.filter((p) => p && p.trim())
  const first = list.find((p) => detectIntent(p).kind !== 'unknown')
  const kind = first ? detectIntent(first).kind : 'unknown'
  if (kind === 'tasks') return tasksQuery(list)
  if (kind === 'product') return productQuery(list)
  if (kind === 'cell') {
    // для адреса используем все гипотезы, кроме явных команд другого типа
    return cellQuery(list.filter((p) => detectIntent(p).kind === 'cell'))
  }
  return {
    ...base('unknown', list[0] ?? '', 'Команда'),
    status: 'not-recognized',
    answer: `Команда не распознана. Скажите, например: «${HINT_PHRASE}», «${EXTRA_HINTS[0]}» или «${EXTRA_HINTS[1]}».`,
  }
}
