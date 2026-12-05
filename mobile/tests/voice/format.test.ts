import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { buildAnswer, pluralPieces, spokenAddress, spokenQuantity } from '../../src/features/voice/format'

describe('spokenAddress: русский синтез читает адрес правильно', () => {
  const cases: [string, string][] = [
    ['A-1-1', 'А 1 1'],
    ['B-1-12', 'Бэ 1 12'],
    ['А-1-1', 'А 1 1'],
    ['Б-1-5', 'Бэ 1 5'],
    ['из A-1-2 в B-1-3', 'из А 1 2 в Бэ 1 3'],
  ]
  for (const [input, expected] of cases) {
    test(`${input} → ${expected}`, () => assert.equal(spokenAddress(input), expected))
  }
})

describe('склонения и единицы', () => {
  test('штуки', () => {
    assert.deepEqual([1, 2, 5, 11, 21, 104].map(pluralPieces), ['штука', 'штуки', 'штук', 'штук', 'штука', 'штуки'])
  })
  test('упаковки и бутылки из данных организаторов', () => {
    assert.equal(spokenQuantity(24, 'упак.'), '24 упаковки')
    assert.equal(spokenQuantity(1, 'бут.'), '1 бутылка')
    assert.equal(spokenQuantity(5, 'бут.'), '5 бутылок')
    assert.equal(spokenQuantity(6, 'шт.'), '6 штук')
    assert.equal(spokenQuantity(3), '3 штуки')
  })
})

describe('buildAnswer: ответ на «Остатки в ячейке А-1-1»', () => {
  test('контрольный сценарий: 6 штук', () => {
    assert.equal(
      buildAnswer('A-1-1', [{ name: 'Вода питьевая', quantity: 6, unit: 'шт.' }]),
      'В ячейке А 1 1: Вода питьевая — 6 штук.',
    )
  })
  test('несколько товаров через точку с запятой', () => {
    assert.equal(
      buildAnswer('B-1-2', [
        { name: 'Вода питьевая', quantity: 24, unit: 'упак.' },
        { name: 'Шампунь', quantity: 1, unit: 'бут.' },
      ]),
      'В ячейке Бэ 1 2: Вода питьевая — 24 упаковки; Шампунь — 1 бутылка.',
    )
  })
  test('пустая ячейка', () => {
    assert.equal(buildAnswer('A-1-2', []), 'Ячейка А 1 2 пуста.')
  })
})
