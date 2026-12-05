import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { cellChecksComplete, invalidateCellProof, normalizeCellAddress, requiredCellChecks, verifyCellAddress } from '../../src/features/tasks/cellCheck'

const source = { role: 'source' as const, cellId: 1, address: 'A-1-1' }
const destination = { role: 'destination' as const, cellId: 2, address: 'A-1-2' }

describe('Коды ячеек', () => {
  test('адрес из QR / Code 128, ручной ввод, ведущие нули и кириллица', () => {
    for (const raw of ['A-1-1', 'a-01-01', 'А – 1 – 1', 'А 1 1']) assert.equal(normalizeCellAddress(raw), 'A-1-1')
    assert.equal(normalizeCellAddress('Б-1-2'), 'B-1-2')
    assert.equal(normalizeCellAddress('В-1-2'), 'B-1-2')
    assert.equal(normalizeCellAddress('A-1-2-3'), 'A-1-2-3')
  })
  test('штрихкод товара, URL, числовой ID и неполный адрес не являются кодом ячейки', () => {
    for (const raw of ['2000000000013', '1', 'https://example.com/A-1-1', 'A-1', 'A11', 'A-1-1 товар', '']) {
      assert.equal(normalizeCellAddress(raw), null)
      assert.equal(verifyCellAddress(source, raw).ok, false)
    }
  })
  test('принимается только нужный адрес без совпадений по префиксу', () => {
    assert.deepEqual(verifyCellAddress(source, 'А-01-01'), { ok: true, address: 'A-1-1' })
    assert.equal(verifyCellAddress(source, 'A-1-10').ok, false)
    assert.equal(verifyCellAddress(source, 'B-1-1').ok, false)
    assert.equal(verifyCellAddress(source, 'A-1-1-2').ok, false)
  })
  test('неизвестная или отсутствующая ячейка блокирует подтверждение', () => {
    const missing = { ...source, address: 'Ячейка #1' }
    assert.equal(verifyCellAddress(missing, 'A-1-1').ok, false)
    assert.equal(verifyCellAddress({ ...source, cellId: null }, 'A-1-1').ok, false)
    assert.equal(cellChecksComplete([missing], { source: 'A-1-1' }), false)
  })
})

describe('Проверки по операциям', () => {
  test('размещение требует назначение', () => {
    const checks = requiredCellChecks({ type: 'putaway', from_cell_id: null, to_cell_id: 2 }, '—', 'A-1-2')
    assert.deepEqual(checks, [destination])
    assert.equal(cellChecksComplete(checks, {}), false)
    assert.equal(cellChecksComplete(checks, { destination: 'A-1-2' }), true)
  })
  test('перемещение требует обе ячейки', () => {
    const checks = requiredCellChecks({ type: 'transfer', from_cell_id: 1, to_cell_id: 2 }, 'A-1-1', 'A-1-2')
    assert.deepEqual(checks, [source, destination])
    assert.equal(cellChecksComplete(checks, { source: 'A-1-1' }), false)
    assert.equal(cellChecksComplete(checks, { destination: 'A-1-2' }), false)
    assert.equal(cellChecksComplete(checks, { source: 'A-1-2', destination: 'A-1-1' }), false)
    assert.equal(cellChecksComplete(checks, { source: 'A-1-1', destination: 'A-1-2' }), true)
  })
  test('отбор требует источник', () => {
    const checks = requiredCellChecks({ type: 'pick', from_cell_id: 1, to_cell_id: null }, 'A-1-1', '—')
    assert.deepEqual(checks, [source])
    assert.equal(cellChecksComplete(checks, { source: 'A-1-1' }), true)
  })
  test('изменение источника сбрасывает обе проверки, назначения — только назначение', () => {
    const proofs = { source: 'A-1-1', destination: 'A-1-2' }
    assert.deepEqual(invalidateCellProof(proofs, 'source'), {})
    assert.deepEqual(invalidateCellProof(proofs, 'destination'), { source: 'A-1-1' })
  })
})
