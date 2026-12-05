import { useState } from 'react'
import { BarcodeScanner } from '@capacitor-mlkit/barcode-scanning'
import { ApiError, completeTask, friendlyError, getProductByCode } from '../../api'
import type { Product, TaskDisplay } from './types'
import { TASK_TYPE_LABELS } from './types'
import './tasks.css'

interface Props {
  selection: TaskDisplay
  onBack: () => void
  onCompleted: () => void
}

export default function TaskDetailView({ selection, onBack, onCompleted }: Props) {
  const { task } = selection
  const needsScan = task.type === 'pick'

  const [actualQuantity, setActualQuantity] = useState<number | string>(task.planned_quantity)
  const [manualCode, setManualCode] = useState('')
  const [scannedCode, setScannedCode] = useState<string | null>(null)
  const [scannedProduct, setScannedProduct] = useState<Product | null>(null)
  const [scanError, setScanError] = useState('')
  const [serverError, setServerError] = useState('')
  const [scanning, setScanning] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const canSubmit = needsScan ? scannedProduct !== null : true

  async function verifyCode(rawCode: string) {
    const code = rawCode.trim()
    setScanError('')
    setScannedCode(null)
    setScannedProduct(null)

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
      if (e instanceof ApiError && e.status === 404) {
        setScanError('Неизвестный код')
      } else {
        setScanError(friendlyError(e, 'Не удалось проверить код'))
      }
    } finally {
      setVerifying(false)
    }
  }

  async function startScan() {
    setScanError('')
    setScanning(true)
    try {
      const { supported } = await BarcodeScanner.isSupported()
      if (!supported) {
        setScanError('Сканер не поддерживается на этом устройстве')
        return
      }

      let { camera } = await BarcodeScanner.checkPermissions()
      if (camera !== 'granted') {
        camera = (await BarcodeScanner.requestPermissions()).camera
      }
      if (camera !== 'granted') {
        setScanError('Нет доступа к камере')
        return
      }

      const { barcodes } = await BarcodeScanner.scan()
      const code = barcodes.map((barcode) => barcode.rawValue).find((value) => value && value.trim())
      if (!code) {
        setScanError('Код не распознан')
        return
      }

      setManualCode(code)
      await verifyCode(code)
    } catch (e) {
      setScanError(e instanceof Error ? e.message : 'Не удалось запустить сканер')
    } finally {
      setScanning(false)
    }
  }

  async function submit() {
    if (!canSubmit || submitting) return
    setServerError('')

    const quantity = Number(actualQuantity)
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setServerError('Количество должно быть положительным целым числом')
      return
    }

    setSubmitting(true)
    try {
      await completeTask(task.id, quantity, needsScan ? scannedCode : null)
      onCompleted()
    } catch (e) {
      setServerError(friendlyError(e, 'Не удалось подтвердить задание'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="tasks-view task-detail">
      <button className="back" type="button" onClick={onBack}>
        ← Назад к заданиям
      </button>

      <section className="card">
        <span className={`badge ${task.type}`}>{TASK_TYPE_LABELS[task.type]}</span>
        <h2>{selection.productName}</h2>
        <dl>
          <div>
            <dt>Плановое количество</dt>
            <dd>{task.planned_quantity} {selection.unit}</dd>
          </div>
          <div>
            <dt>Ячейка-источник</dt>
            <dd>{selection.fromAddress}</dd>
          </div>
          <div>
            <dt>Ячейка-назначение</dt>
            <dd>{selection.toAddress}</dd>
          </div>
        </dl>
      </section>

      <label className="field">
        Фактическое количество
        <input
          type="number"
          min="1"
          step="1"
          value={actualQuantity}
          disabled={submitting}
          onChange={(event) =>
            setActualQuantity(event.target.value === '' ? '' : Number(event.target.value))
          }
        />
      </label>

      {needsScan && (
        <section className="scan">
          <h3>Сканирование товара</h3>
          {scannedProduct && <p className="success">Товар: {scannedProduct.name}</p>}
          {scanError && <p className="error">{scanError}</p>}

          <button
            className="scan-button"
            type="button"
            disabled={scanning || verifying || submitting}
            onClick={() => void startScan()}
          >
            {scanning ? 'Сканирование…' : 'Сканировать код'}
          </button>

          <div className="manual">
            <input
              type="text"
              inputMode="numeric"
              placeholder="Или введите код вручную"
              value={manualCode}
              disabled={verifying || submitting}
              onChange={(event) => {
                setManualCode(event.target.value)
                setScannedCode(null)
                setScannedProduct(null)
                setScanError('')
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void verifyCode(manualCode)
                }
              }}
            />
            <button
              type="button"
              disabled={verifying || submitting}
              onClick={() => void verifyCode(manualCode)}
            >
              {verifying ? 'Проверка…' : 'Проверить'}
            </button>
          </div>
        </section>
      )}

      {serverError && <p className="error">{serverError}</p>}
      {needsScan && !canSubmit && (
        <p className="hint">Подтверждение станет доступно после сканирования правильного товара.</p>
      )}

      <button
        className="primary"
        type="button"
        disabled={!canSubmit || submitting}
        onClick={() => void submit()}
      >
        {submitting ? 'Отправка…' : 'Подтвердить'}
      </button>
    </main>
  )
}
