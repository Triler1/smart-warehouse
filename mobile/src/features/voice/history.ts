/**
 * История последних голосовых запросов на экране «Голос» (нажатие повторяет запрос).
 * Хранится в localStorage телефона, не больше HISTORY_LIMIT записей.
 */

export interface HistoryItem {
  phrase: string // что повторить (распознанная фраза)
  subject: string | null // адрес, товар или команда — подпись в списке
  at: number // время запроса, мс
}

export const HISTORY_LIMIT = 5
const STORAGE_KEY = 'sw.voice.history'

/** Добавить запрос в начало; повтор той же фразы поднимается наверх без дубля. */
export function addToHistory(
  items: HistoryItem[],
  result: { heard: string; subject: string | null },
  now: number = Date.now(),
): HistoryItem[] {
  const phrase = result.heard.trim()
  if (!phrase) return items
  const key = phrase.toLowerCase()
  const rest = items.filter((i) => i.phrase.toLowerCase() !== key)
  return [{ phrase, subject: result.subject, at: now }, ...rest].slice(0, HISTORY_LIMIT)
}

export function loadHistory(): HistoryItem[] {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(raw)
      ? raw
          .filter((i) => i && typeof i.phrase === 'string' && i.phrase.trim())
          .map((i) => ({ phrase: String(i.phrase), subject: typeof i.subject === 'string' ? i.subject : null, at: Number(i.at) || 0 }))
          .slice(0, HISTORY_LIMIT)
      : []
  } catch {
    return []
  }
}

export function saveHistory(items: HistoryItem[]): HistoryItem[] {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, HISTORY_LIMIT)))
  } catch {
    /* localStorage недоступен — история только до перезапуска */
  }
  return items
}
