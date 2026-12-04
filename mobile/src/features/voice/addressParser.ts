/**
 * Разбор адреса ячейки из распознанной фразы.
 *
 * Примеры входа (как их выдаёт ASR на ru-RU):
 *   "Остатки в ячейке А-1-1", "остатки в ячейке а 1 1", "ячейка а11",
 *   "остатки а один один", "A-1-1", "остатки в ячейке бэ 2 3".
 *
 * Модуль не знает список ячеек: он возвращает кандидатов,
 * а resolveCell() выбирает первого, который реально есть на складе.
 * Сравнение адресов идёт по каноническому ключу (см. canonicalAddress).
 */

export interface AddressCandidate {
  zone: string // зона в каноническом виде (латиница, верхний регистр)
  parts: number[] // числовые части адреса: [ряд, ярус] и т.п.
  key: string // канонический ключ "A-1-1"
}

export interface CellLike {
  id: number | string
  address: string
}

/** Транслитерация букв зоны в латиницу: А→A, Б→B, В→V, ... */
const CYR_TO_LAT: Record<string, string> = {
  А: 'A', Б: 'B', В: 'V', Г: 'G', Д: 'D', Е: 'E', Ё: 'E', Ж: 'ZH', З: 'Z',
  И: 'I', Й: 'I', К: 'K', Л: 'L', М: 'M', Н: 'N', О: 'O', П: 'P', Р: 'R',
  С: 'S', Т: 'T', У: 'U', Ф: 'F', Х: 'H', Ц: 'C', Ч: 'CH', Ш: 'SH', Щ: 'SH',
  Э: 'E', Ю: 'YU', Я: 'YA',
}

/** Визуально похожие кириллица ↔ латиница (запасной вариант сравнения). */
const LOOKALIKE: Record<string, string> = {
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C',
  Т: 'T', У: 'Y', Х: 'X',
}

/** Как ASR может произнести/записать букву зоны. */
const SPOKEN_LETTERS: Record<string, string> = {
  а: 'A', a: 'A', эй: 'A',
  б: 'B', бэ: 'B', бе: 'B', би: 'B', b: 'B',
  в: 'V', вэ: 'V', ве: 'V', v: 'V',
  г: 'G', гэ: 'G', ге: 'G',
  д: 'D', дэ: 'D', де: 'D',
  с: 'S', эс: 'S', си: 'C', c: 'C',
  к: 'K', ка: 'K', k: 'K',
}

const NUMBER_WORDS: Record<string, number> = {
  ноль: 0, нуль: 0,
  один: 1, одна: 1, одно: 1, первый: 1, первая: 1, первое: 1, раз: 1,
  два: 2, две: 2, второй: 2, вторая: 2, второе: 2,
  три: 3, третий: 3, третья: 3, третье: 3,
  четыре: 4, четвертый: 4, четвёртый: 4, четвертая: 4, четвёртая: 4,
  пять: 5, пятый: 5, пятая: 5,
  шесть: 6, шестой: 6, шестая: 6,
  семь: 7, седьмой: 7, седьмая: 7,
  восемь: 8, восьмой: 8, восьмая: 8,
  девять: 9, девятый: 9, девятая: 9,
  десять: 10, десятый: 10, десятая: 10,
  одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14,
  пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18,
  девятнадцать: 19, двадцать: 20,
}

/** Служебные слова, которые пропускаем при поиске адреса. */
const FILLER = new Set([
  'остатки', 'остаток', 'остатков', 'в', 'во', 'на', 'ячейке', 'ячейка',
  'ячейку', 'ячейки', 'адрес', 'адресе', 'покажи', 'скажи', 'какие', 'что',
  'лежит', 'есть', 'по', 'зона', 'зоне', 'минус', 'тире', 'дефис', 'и',
  'пожалуйста', 'номер',
])

/** Канонический ключ адреса из БД/строки: "А-1-1" → "A-1-1". */
export function canonicalAddress(address: string, lookalike = false): string {
  const s = address.trim().toUpperCase().replace(/Ё/g, 'Е')
  const m = s.match(/^([A-ZА-Я]+)[\s\-–—_.:/]*(\d+(?:[\s\-–—_.:/]+\d+)*)$/u)
  if (!m) return s.replace(/[\s\-–—_.:/]+/g, '-')
  const zone = [...m[1]]
    .map((ch) => (lookalike ? LOOKALIKE[ch] ?? CYR_TO_LAT[ch] : CYR_TO_LAT[ch]) ?? ch)
    .join('')
  const nums = m[2].split(/[\s\-–—_.:/]+/).map((n) => String(parseInt(n, 10)))
  return [zone, ...nums].join('-')
}

function zoneFromToken(tok: string): string | null {
  const t = tok.toLowerCase()
  if (SPOKEN_LETTERS[t]) return SPOKEN_LETTERS[t]
  if (/^[a-zа-яё]$/iu.test(tok)) {
    const up = tok.toUpperCase()
    return CYR_TO_LAT[up] ?? up
  }
  return null
}

/** Все способы разбить строку цифр на `n` положительных чисел без ведущих нулей. */
function splitDigits(digits: string, n: number): number[][] {
  if (n === 1) return /^0\d/.test(digits) ? [] : [[parseInt(digits, 10)]]
  const out: number[][] = []
  for (let i = 1; i <= digits.length - (n - 1); i++) {
    const head = digits.slice(0, i)
    if (/^0\d/.test(head)) continue
    for (const rest of splitDigits(digits.slice(i), n - 1)) {
      out.push([parseInt(head, 10), ...rest])
    }
  }
  return out
}

/**
 * Разбирает фразу и возвращает кандидатов адреса (по убыванию правдоподобия).
 * partsCount — сколько числовых частей в адресе (для формата А-1-1 это 2).
 */
export function parseAddressCandidates(phrase: string, partsCount = 2): AddressCandidate[] {
  const text = phrase
    .toLowerCase()
    .replace(/ё/g, 'е')
    // "а-1-1", "а.1.1", "а1-1" → отделяем буквы от цифр и убираем разделители
    .replace(/([a-zа-я])(\d)/giu, '$1 $2')
    .replace(/(\d)([a-zа-я])/giu, '$1 $2')
    .replace(/[\-–—_.,:;/«»"'!?()]+/g, ' ')
    .trim()
  const tokens = text.split(/\s+/).filter(Boolean)

  const result: AddressCandidate[] = []
  const seen = new Set<string>()
  const push = (zone: string, parts: number[]) => {
    const key = [zone, ...parts].join('-')
    if (!seen.has(key)) {
      seen.add(key)
      result.push({ zone, parts, key })
    }
  }

  // Ищем букву зоны, за которой идут числа (цифрами или словами).
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    if (FILLER.has(tok) && !(tok === 'в' && hasNumbersAfter(tokens, i))) continue
    const zone = zoneFromToken(tok)
    if (!zone) continue

    // Собираем числовые токены после зоны
    const numTokens: string[] = []
    for (let j = i + 1; j < tokens.length; j++) {
      const t = tokens[j]
      if (/^\d+$/.test(t)) numTokens.push(t)
      else if (t in NUMBER_WORDS) numTokens.push(String(NUMBER_WORDS[t]))
      else if (t === 'минус' || t === 'тире' || t === 'дефис' || t === 'и') continue
      else break
    }
    if (numTokens.length === 0) continue

    if (numTokens.length === partsCount) {
      push(zone, numTokens.map((n) => parseInt(n, 10)))
    } else {
      // Цифры слиплись ("11") или разбиты иначе — пробуем все разбиения
      const digits = numTokens.join('')
      for (const parts of splitDigits(digits, partsCount)) push(zone, parts)
    }
  }
  return result
}

function hasNumbersAfter(tokens: string[], i: number): boolean {
  const next = tokens[i + 1]
  return next !== undefined && (/^\d+$/.test(next) || next in NUMBER_WORDS)
}

/**
 * Выбирает реальную ячейку для фразы (или набора гипотез ASR).
 * Возвращает null, если ни один кандидат не совпал с адресами склада.
 */
export function resolveCell<T extends CellLike>(
  phrases: string | string[],
  cells: T[],
): { cell: T; candidate: AddressCandidate; phrase: string } | null {
  const list = Array.isArray(phrases) ? phrases : [phrases]
  const partsCount = guessPartsCount(cells)
  const exact = new Map<string, T>()
  const similar = new Map<string, T>()
  for (const c of cells) {
    exact.set(canonicalAddress(c.address), c)
    similar.set(canonicalAddress(c.address, true), c)
  }
  for (const phrase of list) {
    for (const cand of parseAddressCandidates(phrase, partsCount)) {
      const hit = exact.get(cand.key)
      if (hit) return { cell: hit, candidate: cand, phrase }
    }
  }
  // Запасной проход: кириллица/латиница, похожие по написанию (В ↔ B и т.п.)
  for (const phrase of list) {
    for (const cand of parseAddressCandidates(phrase, partsCount)) {
      const alt = canonicalAddress(
        [cand.zone.replace(/V/g, 'B'), ...cand.parts].join('-'),
        true,
      )
      const hit = similar.get(alt) ?? similar.get(cand.key)
      if (hit) return { cell: hit, candidate: cand, phrase }
    }
  }
  return null
}

/** Число числовых частей в адресах склада (А-1-1 → 2). По умолчанию 2. */
export function guessPartsCount(cells: CellLike[]): number {
  for (const c of cells) {
    const parts = canonicalAddress(c.address).split('-')
    if (parts.length >= 2) return parts.length - 1
  }
  return 2
}

/** Лучший адрес для отображения, если ячейка не найдена ("А-9-9"). */
export function displayCandidate(phrases: string | string[], partsCount = 2): string | null {
  const list = Array.isArray(phrases) ? phrases : [phrases]
  for (const p of list) {
    const c = parseAddressCandidates(p, partsCount)[0]
    if (c) {
      const lat2cyr: Record<string, string> = { A: 'А', B: 'Б', V: 'В', G: 'Г', D: 'Д', K: 'К', S: 'С' }
      return [lat2cyr[c.zone] ?? c.zone, ...c.parts].join('-')
    }
  }
  return null
}
