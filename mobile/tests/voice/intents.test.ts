import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { detectIntent, matchProducts, pluralTasks } from '../../src/features/voice/intents'
import { PRODUCTS } from './fixtures'

describe('detectIntent', () => {
  const cases: [string, string][] = [
    ['Остатки в ячейке А-1-1', 'cell'],
    ['А-1-1', 'cell'],
    ['где лежит шампунь', 'product'],
    ['Найди гречку', 'product'],
    ['мои задания', 'tasks'],
    ['Какие задания', 'tasks'],
    ['сколько заданий', 'tasks'],
    ['повтори', 'repeat'],
    ['Повтори пожалуйста', 'repeat'],
    ['ещё раз', 'repeat'],
    ['не расслышал', 'repeat'],
    ['', 'unknown'],
    ['где', 'unknown'],
  ]
  for (const [phrase, kind] of cases) {
    test(`«${phrase}» → ${kind}`, () => assert.equal(detectIntent(phrase).kind, kind))
  }

  test('из запроса товара убираются служебные слова', () => {
    const it = detectIntent('Где сейчас лежит шампунь на складе')
    assert.equal(it.kind, 'product')
    assert.equal(it.kind === 'product' && it.query, 'шампунь')
  })

  test('«повтори» внутри другой фразы не считается повтором', () => {
    assert.notEqual(detectIntent('где лежит повторитель сигнала').kind, 'repeat')
  })
})

describe('matchProducts', () => {
  const names = (q: string) => matchProducts(q, PRODUCTS, 50).map((p) => p.name)

  test('падежи и множественное число: гречку → Гречка ядрица', () => {
    assert.equal(names('гречку')[0], 'Гречка ядрица 500 г')
  })
  test('батарейку → Батарейки AA', () => {
    assert.equal(names('батарейку')[0], 'Батарейки AA')
  })
  test('точное название выше похожего: шампунь → сначала «Шампунь»', () => {
    assert.equal(names('шампунь')[0], 'Шампунь')
  })
  test('товары с одинаковым названием находятся все', () => {
    assert.deepEqual(names('вода').filter((n) => n === 'Вода питьевая').length, 3)
  })
  test('поиск по артикулу и по последним цифрам кода', () => {
    assert.equal(matchProducts('SKU-0041', PRODUCTS)[0]?.id, 41)
    assert.equal(matchProducts('код 0068', PRODUCTS)[0]?.id, 6)
  })
  test('несуществующий товар не находится', () => {
    assert.deepEqual(names('слон'), [])
  })
})

test('pluralTasks', () => {
  assert.deepEqual([1, 2, 5, 11, 21, 22].map(pluralTasks), ['задание', 'задания', 'заданий', 'заданий', 'задание', 'задания'])
})
