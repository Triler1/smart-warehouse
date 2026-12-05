/**
 * Форматирование ответов для экрана и синтеза речи. Чистые функции без сети —
 * покрыты тестами (mobile/tests/voice, npm run test:voice).
 */

/** 1 штука, 2 штуки, 5 штук. */
export function pluralForm(n: number, forms: [string, string, string]): string {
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

export function spokenQuantity(n: number, unit?: string): string {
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
