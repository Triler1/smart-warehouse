/**
 * Логика голосового запроса «Остатки в ячейке А-1-1» без UI:
 * фраза → адрес → ячейка → содержимое → текст ответа для экрана и озвучки.
 */
import { displayCandidate, guessPartsCount, resolveCell } from './addressParser'
import { fetchCellContents, fetchCells, type Cell, type CellStockLine } from './voiceApi'

export type VoiceResultStatus = 'ok' | 'empty' | 'not-recognized' | 'unknown-address' | 'error'

export interface VoiceResult {
  status: VoiceResultStatus
  heard: string // что распознано (лучшая гипотеза)
  address: string | null // распознанный адрес (показывается рядом с результатом)
  cell: Cell | null
  lines: CellStockLine[]
  answer: string // текст для экрана и синтеза речи
}

/** 1 штука, 2 штуки, 5 штук. */
export function pluralPieces(n: number): string {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return 'штук'
  if (b === 1) return 'штука'
  if (b >= 2 && b <= 4) return 'штуки'
  return 'штук'
}

/** "А-1-1" → "А 1 1": так TTS не читает дефис как «минус». */
export function spokenAddress(address: string): string {
  return address.replace(/[\-–—_.]+/g, ' ').replace(/\s+/g, ' ').trim()
}

export function buildAnswer(address: string, lines: CellStockLine[]): string {
  const where = `В ячейке ${spokenAddress(address)}`
  if (!lines.length) return `Ячейка ${spokenAddress(address)} пуста.`
  const items = lines.map((l) => `${l.name} — ${l.quantity} ${pluralPieces(l.quantity)}`)
  return `${where}: ${items.join('; ')}.`
}

export const HINT_PHRASE = 'Остатки в ячейке А-1-1'

/** Обработать гипотезы распознавания и сходить в API. */
export async function runVoiceQuery(phrases: string[]): Promise<VoiceResult> {
  const heard = phrases[0] ?? ''
  let cells: Cell[]
  try {
    cells = await fetchCells()
  } catch (e) {
    return {
      status: 'error', heard, address: null, cell: null, lines: [],
      answer: (e as Error).message || 'Не удалось получить список ячеек.',
    }
  }

  const hit = resolveCell(phrases, cells)
  if (!hit) {
    const guess = displayCandidate(phrases, guessPartsCount(cells))
    if (guess) {
      return {
        status: 'unknown-address', heard, address: guess, cell: null, lines: [],
        answer: `Ячейка ${spokenAddress(guess)} не найдена на складе.`,
      }
    }
    return {
      status: 'not-recognized', heard, address: null, cell: null, lines: [],
      answer: `Не удалось распознать адрес ячейки. Скажите, например: «${HINT_PHRASE}».`,
    }
  }

  try {
    const lines = await fetchCellContents(hit.cell.id)
    return {
      status: lines.length ? 'ok' : 'empty',
      heard: hit.phrase,
      address: hit.cell.address,
      cell: hit.cell,
      lines,
      answer: buildAnswer(hit.cell.address, lines),
    }
  } catch (e) {
    return {
      status: 'error', heard: hit.phrase, address: hit.cell.address, cell: hit.cell, lines: [],
      answer: (e as Error).message || 'Не удалось получить остатки ячейки.',
    }
  }
}
