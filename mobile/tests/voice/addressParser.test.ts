import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { canonicalAddress, displayCandidate, parseAddressCandidates, resolveCell } from '../../src/features/voice/addressParser'
import { CELLS } from './fixtures'

const addressOf = (phrase: string | string[]) => resolveCell(phrase, CELLS)?.cell.address ?? null

describe('canonicalAddress', () => {
  test('кириллица, латиница, разделители и ведущие нули дают один ключ', () => {
    for (const a of ['А-1-1', 'A-1-1', 'a 1 1', 'А.1.1', 'A-01-01', 'а–1–1']) {
      assert.equal(canonicalAddress(a), 'A-1-1', a)
    }
  })
  test('Б (кириллица) совпадает с латинской B', () => {
    assert.equal(canonicalAddress('Б-1-5'), canonicalAddress('B-1-5'))
  })
})

describe('resolveCell: как ASR записывает обязательную фразу', () => {
  const cases: [string, string][] = [
    ['Остатки в ячейке А-1-1', 'A-1-1'],
    ['остатки в ячейке а 1 1', 'A-1-1'],
    ['Остатки в ячейке А-1-1.', 'A-1-1'],
    ['остатки в ячейке а11', 'A-1-1'],
    ['остатки а один один', 'A-1-1'],
    ['остатки в ячейке a1 1', 'A-1-1'],
    ['А-1-2', 'A-1-2'],
    ['остатки в ячейке бэ 1 5', 'B-1-5'],
    ['остатки в ячейке б-1-20', 'B-1-20'],
    ['остатки в ячейке а 1 15', 'A-1-15'],
    ['ячейка а первый второй', 'A-1-2'],
  ]
  for (const [phrase, expected] of cases) {
    test(`«${phrase}» → ${expected}`, () => assert.equal(addressOf(phrase), expected))
  }

  test('«в» перед словом «ячейке» не принимается за зону В', () => {
    assert.equal(addressOf('остатки в ячейке а 1 3'), 'A-1-3')
  })

  test('берётся первая гипотеза ASR, которая есть на складе', () => {
    assert.equal(addressOf(['привет как дела', 'остатки в ячейке а 1 7']), 'A-1-7')
  })

  test('несуществующий адрес не находится, но показывается догадка', () => {
    assert.equal(addressOf('остатки в ячейке а 9 9'), null)
    assert.equal(displayCandidate('остатки в ячейке а 9 9'), 'А-9-9')
  })

  test('фраза без адреса не находит ячейку', () => {
    assert.equal(addressOf('остатки на складе'), null)
    assert.deepEqual(parseAddressCandidates('привет'), [])
  })
})
