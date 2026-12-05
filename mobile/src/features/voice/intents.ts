/**
 * Определение голосовой команды и поиск товара по названию.
 *
 * Команды:
 *   cell     — «Остатки в ячейке А-1-1» (обязательная по ТЗ)
 *   product  — «Где лежит шампунь», «Найди гречку», «Где товар маркер»
 *   tasks    — «Мои задания», «Какие задания», «Сколько заданий»
 *   repeat   — «Повтори», «Ещё раз», «Не расслышал» — повторить последний ответ
 */

export type Intent =
  | { kind: 'cell' }
  | { kind: 'product'; query: string }
  | { kind: 'tasks' }
  | { kind: 'repeat' }
  | { kind: 'unknown' }

export interface ProductLike {
  id: number | string
  name: string
  code?: string
  sku?: string
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9\s]/giu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

// \b в JS не работает с кириллицей, поэтому границы слов — через пробелы
const W = (body: string) => new RegExp(`(?:^|\\s)(?:${body})(?=\\s|$)`, 'u')

const PRODUCT_TRIGGERS = [W('где'), W('найди|найти|поиск|ищи')]
const TASKS_RE = W('задани[яйеию]?|заданий|задач[аиу]?|задачи')
const CELL_RE = /(?:^|\s)(?:остат|ячейк|содержим)/u
const REPEAT_RE = /^(?:(?:пожалуйста|можно|а)\s+)?(?:повтори(?:те)?|ещ[её]\s+раз|не\s+(?:расслышал[аи]?|понял[аи]?)|что\s+ты\s+сказал[аи]?)(?:\s+(?:пожалуйста|ответ|еще\s+раз|ещ[её]))*$/u

const PRODUCT_FILLER = new Set([
  'где', 'сейчас', 'лежит', 'лежат', 'находится', 'находятся', 'хранится', 'хранятся', 'стоит',
  'стоят', 'есть', 'найди', 'найти', 'поиск', 'ищи', 'покажи', 'товар', 'товара', 'товары',
  'позиция', 'позицию', 'мне', 'пожалуйста', 'на', 'складе', 'у', 'нас', 'наш', 'наши',
])

export function detectIntent(phrase: string): Intent {
  const t = norm(phrase)
  if (!t) return { kind: 'unknown' }
  if (REPEAT_RE.test(t)) return { kind: 'repeat' }
  if (TASKS_RE.test(t) && !CELL_RE.test(t)) return { kind: 'tasks' }
  if (CELL_RE.test(t)) return { kind: 'cell' }
  if (PRODUCT_TRIGGERS.some((re) => re.test(t))) {
    const query = t
      .split(' ')
      .filter((w) => !PRODUCT_FILLER.has(w))
      .join(' ')
    return query ? { kind: 'product', query } : { kind: 'unknown' }
  }
  return { kind: 'cell' } // по умолчанию пытаемся найти адрес («А-1-1»)
}

/** Грубая «основа» русского слова: первые 5 букв (перчатки/перчаток → перча). */
const stem = (w: string) => (w.length > 5 ? w.slice(0, 5) : w)

/** Похожесть двух слов: общий префикс ≥ 4 или одно из основ — префикс другого. */
function wordMatch(a: string, b: string): number {
  if (a === b) return 1
  const sa = stem(a)
  const sb = stem(b)
  if (sa === sb) return 0.9
  if (a.length >= 3 && b.startsWith(a)) return 0.8
  if (b.length >= 3 && a.startsWith(b)) return 0.7
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return i >= 4 ? 0.6 : 0
}

/**
 * Лучшие товары по запросу (сортировка по убыванию похожести).
 * Учитывает и код товара, если его продиктовали цифрами.
 */
export function matchProducts<T extends ProductLike>(query: string, products: T[], limit = 3): T[] {
  const normalized = norm(query)
  const exact = products.filter(p => normalized && (
    (p.sku && norm(p.sku) === normalized) || (p.code && norm(p.code) === normalized)
    || (typeof p.id === 'string' && norm(p.id) === normalized)
  ))
  if (exact.length) return exact.slice(0, limit)
  const q = normalized.split(' ').filter((w) => w.length >= 2)
  if (!q.length) return []
  const digits = query.replace(/\D/g, '')
  const scored = products
    .map((p) => {
      if (digits.length >= 4 && p.code && String(p.code).endsWith(digits)) return { p, score: 10 }
      const words = norm(p.name).split(' ').filter(Boolean)
      let score = 0
      for (const qw of q) {
        score += Math.max(0, ...words.map((w) => wordMatch(qw, w)))
      }
      // первое слово названия обычно главное («Скотч упаковочный»)
      if (words[0] && q.some((qw) => wordMatch(qw, words[0]) >= 0.7)) score += 0.3
      return { p, score: score / q.length }
    })
    .filter((s) => s.score >= 0.55)
    .sort((a, b) => b.score - a.score)
  if (!scored.length) return []
  // если лидер явно лучше — только он
  const top = scored[0].score
  return scored.filter((s) => s.score >= top - 0.15).slice(0, limit).map((s) => s.p)
}

/** Человеческое название типа задания. */
export const TASK_TYPE_RU: Record<string, string> = {
  putaway: 'размещение',
  transfer: 'перемещение',
  pick: 'отбор',
}

/** 1 задание, 2 задания, 5 заданий. */
export function pluralTasks(n: number): string {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return 'заданий'
  if (b === 1) return 'задание'
  if (b >= 2 && b <= 4) return 'задания'
  return 'заданий'
}
