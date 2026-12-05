/**
 * Логика голосовых запросов без UI: фраза → команда → данные API → ответ
 * для экрана и озвучки.
 *
 *   «Остатки в ячейке А-1-1»  → товары и количества в ячейке (обязательная команда ТЗ)
 *   «Где лежит шампунь»       → ячейки, где есть товар, и количества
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
const MAX_PRODUCT_GROUPS = 3
export const EXTRA_HINTS = ['Где лежит шампунь', 'Мои задания']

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

/** Латинские буквы зон из данных (A-1-1, B-1-5) → как их произносят по-русски. */
const ZONE_SPOKEN: Record<string, string> = { A: 'А', B: 'Бэ', C: 'Цэ', D: 'Дэ', E: 'Е', F: 'Эф' }

/**
 * "A-1-1" → "А 1 1", "B-1-12" → "Бэ 1 12": русский синтез не читает дефис
 * как «минус», а латинскую A — как «эй».
 */
export function spokenAddress(address: string): string {
  return address
    .replace(/(^|[\s(])([A-Z])(?=[\s\-–—_.]*\d)/g, (_, pre: string, z: string) => pre + (ZONE_SPOKEN[z] ?? z))
    .replace(/(^|\s)Б(?=[\s\-–—_.]*\d)/g, '$1Бэ')
    .replace(/[\-–—_.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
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

const CYR_ZONE_TO_LAT: Record<string, string> = { А: 'A', Б: 'B', В: 'V', Г: 'G', Д: 'D', К: 'K', С: 'S' }

/** Адрес-догадку показываем латиницей, если на складе адреса латинские (A-9-9). */
function toWarehouseAlphabet(address: string | null, latin: boolean): string | null {
  if (!address || !latin) return address
  return address.replace(/^[А-ЯЁ]+/, (z) => [...z].map((ch) => CYR_ZONE_TO_LAT[ch] ?? ch).join(''))
}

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
    const latin = cells.length > 0 && cells.every((c) => !/[А-ЯЁ]/i.test(c.address))
    const guess = toWarehouseAlphabet(displayCandidate(phrases, guessPartsCount(cells)), latin)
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
      found = matchProducts(it.query, products, 50)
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
    // В справочнике организаторов названия повторяются (три «Вода питьевая» с разными
    // кодами) — объединяем такие товары в одну группу и различаем по артикулу.
    const groups = new Map<string, typeof found>()
    for (const p of found) {
      const key = p.name.trim().toLowerCase()
      groups.set(key, [...(groups.get(key) ?? []), p])
    }
    // сначала варианты, которые есть на складе
    const inStock = (g: typeof found) => g.some((p) => stocks.some((s) => s.product_id === p.id && s.quantity > 0))
    const ordered = [...groups.values()]
    const shown = [...ordered.filter(inStock), ...ordered.filter((g) => !inStock(g))].slice(0, MAX_PRODUCT_GROUPS)
    const lines: VoiceLine[] = []
    const parts: string[] = []
    for (const group of shown) {
      const name = group[0].name
      const several = group.length > 1
      const rows = group
        .flatMap((p) => stocks
          .filter((s) => s.product_id === p.id && s.quantity > 0)
          .map((s) => ({ p, addr: cellById.get(s.cell_id)?.address ?? `#${s.cell_id}`, qty: s.quantity })))
        .sort((a, b) => a.addr.localeCompare(b.addr, 'ru', { numeric: true }))
      if (!rows.length) {
        parts.push(`${name}: на складе нет.`)
        lines.push({ key: `${group[0].id}-none`, title: name, subtitle: 'нет на складе', quantity: 0 })
        continue
      }
      for (const row of rows) {
        const label = several && row.p.sku ? `${name} · ${row.p.sku}` : name
        lines.push({
          key: `${row.p.id}-${row.addr}`,
          title: row.addr,
          subtitle: row.p.unit ? `${label} · ${row.p.unit}` : label,
          quantity: row.qty,
        })
      }
      const where = rows.map((x) => `${spokenAddress(x.addr)} — ${spokenQuantity(x.qty, x.p.unit)}`).join('; ')
      const units = new Set(rows.map((x) => (x.p.unit ?? '').toLowerCase()))
      const total = rows.reduce((sum, x) => sum + x.qty, 0)
      const totalText = units.size === 1 ? ` Всего ${spokenQuantity(total, rows[0].p.unit)}.` : ''
      parts.push(rows.length > 1 ? `${name}: в ячейках ${where}.${totalText}` : `${name}: ячейка ${where}.`)
    }
    const rest = groups.size - shown.length
    if (rest > 0) {
      const similar = pluralForm(rest, ['похожее наименование', 'похожих наименования', 'похожих наименований'])
      parts.push(`Есть ещё ${rest} ${similar} — уточните название.`)
    }
    const anyStock = lines.some((l) => (l.quantity ?? 0) > 0)
    return {
      ...r, heard, status: anyStock ? 'ok' : 'empty',
      subject: shown.map((g) => g[0].name).join(', '),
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
