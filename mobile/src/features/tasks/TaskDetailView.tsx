import { useRef, useState } from 'react'
import { BarcodeScanner } from '@capacitor-mlkit/barcode-scanning'
import { ApiError, completeTask, friendlyError, getProductByCode } from '../../api'
import { cellChecksComplete, invalidateCellProof, normalizeCellAddress, requiredCellChecks, verifyCellAddress, type CellCheck, type CellProofs, type CellRole } from './cellCheck'
import type { Product, TaskDisplay } from './types'
import { TASK_TYPE_LABELS } from './types'
import './tasks.css'

interface Props {
  selection: TaskDisplay
  onBack: () => void
  onCompleted: () => void
}

type ScanTarget = CellRole | 'product'
const roleLabels: Record<CellRole, string> = { source: 'Ячейка-источник', destination: 'Ячейка-назначение' }

export default function TaskDetailView({ selection, onBack, onCompleted }: Props) {
  const { task } = selection
  const needsProductScan = task.type === 'pick'
  const checks = requiredCellChecks(task, selection.fromAddress, selection.toAddress)
  const [actualQuantity, setActualQuantity] = useState<number | string>(task.planned_quantity)
  const [cellInputs, setCellInputs] = useState<Partial<Record<CellRole, string>>>({})
  const [cellProofs, setCellProofs] = useState<CellProofs>({})
  const [cellErrors, setCellErrors] = useState<Partial<Record<CellRole, string>>>({})
  const [manualCode, setManualCode] = useState('')
  const [scannedCode, setScannedCode] = useState<string | null>(null)
  const [scannedProduct, setScannedProduct] = useState<Product | null>(null)
  const [scanError, setScanError] = useState('')
  const [serverError, setServerError] = useState('')
  const [scanning, setScanning] = useState<ScanTarget | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const busyLock = useRef(false)

  const busy = scanning !== null || verifying || submitting
  const source = checks.find(check => check.role === 'source')
  const sourceReady = !source || cellChecksComplete([source], cellProofs)
  const cellsReady = cellChecksComplete(checks, cellProofs)
  const verifiedCount = checks.filter(check => cellChecksComplete([check], cellProofs)).length
  const canSubmit = cellsReady && (!needsProductScan || scannedProduct !== null && scannedCode !== null) && !busy

  function clearProductProof() {
    setScannedCode(null)
    setScannedProduct(null)
    setScanError('')
  }

  function invalidateCell(role: CellRole) {
    setCellProofs(current => invalidateCellProof(current, role))
    setCellErrors(current => role === 'source' ? {} : { ...current, destination: '' })
    if (role === 'source') clearProductProof()
  }

  function setCellInput(role: CellRole, value: string) {
    setCellInputs(current => ({ ...current, [role]: value }))
    invalidateCell(role)
  }

  function checkAddress(check: CellCheck, raw: string) {
    invalidateCell(check.role)
    const result = verifyCellAddress(check, raw)
    if (!result.ok) {
      setCellErrors(current => ({ ...current, [check.role]: result.error }))
      return
    }
    setCellProofs(current => ({ ...current, [check.role]: result.address }))
  }

  async function verifyProduct(rawCode: string) {
    const code = rawCode.trim()
    clearProductProof()
    if (!code) {
      setScanError('Введите код товара')
      return
    }
    setVerifying(true)
    try {
      const product = await getProductByCode(code)
      if (product.id !== task.product_id) {
        setScanError('Код другого товара')
        return
      }
      setScannedCode(code)
      setScannedProduct(product)
    } catch (e) {
      setScanError(e instanceof ApiError && e.status === 404
        ? 'Неизвестный код'
        : friendlyError(e, 'Не удалось проверить код'))
    } finally {
      setVerifying(false)
    }
  }

  async function verifyManualProduct() {
    if (busyLock.current || !cellsReady) return
    busyLock.current = true
    try {
      await verifyProduct(manualCode)
    } finally {
      busyLock.current = false
    }
  }

  async function startScan(target: ScanTarget) {
    if (busyLock.current) return
    const check = checks.find(item => item.role === target)
    if ((target === 'product' && !cellsReady) || (target === 'destination' && !sourceReady) || (target !== 'product' && !check)) return
    busyLock.current = true
    if (check) invalidateCell(check.role)
    else clearProductProof()
    setScanning(target)
    const reportError = (message: string) => {
      if (check) setCellErrors(current => ({ ...current, [check.role]: message }))
      else setScanError(message)
    }
    try {
      const { supported } = await BarcodeScanner.isSupported()
      if (!supported) {
        reportError('Сканер не поддерживается на этом устройстве')
        return
      }
      let { camera } = await BarcodeScanner.checkPermissions()
      if (camera !== 'granted') camera = (await BarcodeScanner.requestPermissions()).camera
      if (camera !== 'granted') {
        reportError('Нет доступа к камере')
        return
      }

      // ML Kit распознаёт и QR, и линейные штрихкоды. Проверяем содержимое кода,
      // а не его формат: адрес ячейки не может подменить штрихкод товара.
      const { barcodes } = await BarcodeScanner.scan()
      const code = barcodes.map(barcode => barcode.rawValue).find(value => value && value.trim())
      if (!code) {
        reportError('Код не распознан')
        return
      }
      if (check) {
        setCellInputs(current => ({ ...current, [check.role]: code }))
        checkAddress(check, code)
      } else {
        setManualCode(code)
        await verifyProduct(code)
      }
    } catch (e) {
      reportError(e instanceof Error ? e.message : 'Не удалось запустить сканер')
    } finally {
      setScanning(null)
      busyLock.current = false
    }
  }

  async function submit() {
    if (!canSubmit || busyLock.current) return
    setServerError('')
    const quantity = Number(actualQuantity)
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setServerError('Количество должно быть положительным целым числом')
      return
    }
    busyLock.current = true
    setSubmitting(true)
    try {
      await completeTask(task.id, quantity, needsProductScan ? scannedCode : null)
      onCompleted()
    } catch (e) {
      setServerError(friendlyError(e, 'Не удалось подтвердить задание'))
    } finally {
      setSubmitting(false)
      busyLock.current = false
    }
  }

  return (
    <main className="tasks-view task-detail">
      <button className="back" type="button" disabled={busy} onClick={onBack}>← Назад к заданиям</button>
      <section className="card">
        <span className={`badge ${task.type}`}>{TASK_TYPE_LABELS[task.type]}</span>
        <h2>{selection.productName}</h2>
        <dl>
          <div><dt>Плановое количество</dt><dd>{task.planned_quantity} {selection.unit}</dd></div>
          <div><dt>Ячейка-источник</dt><dd>{selection.fromAddress}</dd></div>
          <div><dt>Ячейка-назначение</dt><dd>{selection.toAddress}</dd></div>
        </dl>
      </section>

      <section className="scan cell-checks" aria-label="Проверка ячеек">
        <div className="cell-checks-heading">
          <h3>Проверка ячеек</h3>
          <span className={'check-progress' + (cellsReady ? ' verified' : '')} aria-live="polite">{verifiedCount} / {checks.length}</span>
        </div>
        <p className="cell-checks-hint">Отсканируйте QR-код или штрихкод адреса.</p>
        {checks.map((check, index) => {
          const verified = cellChecksComplete([check], cellProofs)
          const locked = check.role === 'destination' && !sourceReady
          const invalid = check.cellId === null || !normalizeCellAddress(check.address)
          const disabled = busy || locked || invalid
          const label = roleLabels[check.role]
          const error = cellErrors[check.role]
          return <div className={'cell-step' + (verified ? ' verified' : '')} key={check.role} data-cell-role={check.role}>
            <div className="cell-step-heading">
              <span className="cell-step-index" aria-hidden="true">{verified ? '✓' : index + 1}</span>
              <div><span>{label}</span><strong>{check.address}</strong></div>
              {verified && <span className="cell-verified" role="status">Проверена</span>}
            </div>
            {invalid && <p className="error" role="alert">Адрес ячейки не загружен. Обновите список заданий.</p>}
            {locked && <p className="hint">Сначала подтвердите ячейку-источник.</p>}
            <button className="scan-button cell-scan-button" type="button" disabled={disabled}
              aria-label={'Сканировать ' + (check.role === 'source' ? 'ячейку-источник' : 'ячейку-назначение')}
              onClick={() => void startScan(check.role)}>
              {scanning === check.role ? 'Сканирование…' : verified ? 'Сканировать снова' : 'Сканировать ячейку'}
            </button>
            <div className="manual">
              <input type="text" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
                aria-label={'Адрес: ' + label} placeholder="Введите адрес"
                value={cellInputs[check.role] ?? ''} disabled={disabled}
                onChange={event => setCellInput(check.role, event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && !disabled && !busyLock.current) { event.preventDefault(); checkAddress(check, cellInputs[check.role] ?? '') } }}/>
              <button type="button" disabled={disabled} aria-label={'Проверить: ' + label}
                onClick={() => { if (!busyLock.current) checkAddress(check, cellInputs[check.role] ?? '') }}>Проверить</button>
            </div>
            {error && <p className="error cell-check-error" role="alert">{error}</p>}
          </div>
        })}
      </section>

      <label className="field">
        Фактическое количество
        <input type="number" min="1" step="1" value={actualQuantity} disabled={busy}
          onChange={event => setActualQuantity(event.target.value === '' ? '' : Number(event.target.value))}/>
      </label>

      {needsProductScan && <section className="scan" aria-label="Сканирование товара">
        <h3>Сканирование товара</h3>
        {!cellsReady && <p className="hint product-lock-hint">Сначала подтвердите ячейку-источник.</p>}
        {scannedProduct && <p className="success" role="status">Товар: {scannedProduct.name}</p>}
        {scanError && <p className="error" role="alert">{scanError}</p>}
        <button className="scan-button" type="button" disabled={busy || !cellsReady} onClick={() => void startScan('product')}>
          {scanning === 'product' ? 'Сканирование…' : 'Сканировать код товара'}
        </button>
        <div className="manual">
          <input type="text" inputMode="numeric" placeholder="Или введите код вручную" aria-label="Код товара"
            value={manualCode} disabled={busy || !cellsReady}
            onChange={event => { setManualCode(event.target.value); clearProductProof() }}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void verifyManualProduct() } }}/>
          <button type="button" disabled={busy || !cellsReady} onClick={() => void verifyManualProduct()} aria-label="Проверить код товара">
            {verifying ? 'Проверка…' : 'Проверить'}
          </button>
        </div>
      </section>}

      {serverError && <p className="error" role="alert">{serverError}</p>}
      {!cellsReady && <p className="hint">Подтверждение доступно после проверки адресов всех ячеек.</p>}
      {cellsReady && needsProductScan && !scannedProduct && <p className="hint">Проверьте штрихкод товара для подтверждения отбора.</p>}
      <button className="primary" type="button" disabled={!canSubmit} onClick={() => void submit()}>
        {submitting ? 'Отправка…' : 'Подтвердить'}
      </button>
    </main>
  )
}
