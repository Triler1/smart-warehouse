import { useEffect, useState } from 'react'
import { listRussianVoices, openTtsInstall, speak, stopSpeaking } from './speech'
import {
  DEFAULT_VOICE_SETTINGS,
  PITCH_RANGE,
  RATE_RANGE,
  SAMPLE_PHRASE,
  loadVoiceSettings,
  saveVoiceSettings,
  type VoiceOption,
  type VoiceSettings,
} from './voiceSettings'

/**
 * Настройки озвучки на экране «Голос»: голос из установленных на телефоне,
 * скорость и тон, прослушивание. Выбор сохраняется и действует для всех ответов.
 */
export default function VoiceSettingsPanel() {
  const [settings, setSettings] = useState<VoiceSettings>(() => loadVoiceSettings())
  const [voices, setVoices] = useState<VoiceOption[]>([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')

  async function loadVoices(refresh = false) {
    setLoading(true)
    try {
      setVoices(await listRussianVoices(refresh))
    } catch {
      setVoices([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadVoices()
  }, [])

  function update(patch: Partial<VoiceSettings>) {
    setSettings((current) => saveVoiceSettings({ ...current, ...patch }))
    setMessage('')
  }

  async function preview() {
    setMessage('')
    try {
      await speak(SAMPLE_PHRASE, settings)
    } catch (e) {
      setMessage('Не удалось озвучить: ' + (e instanceof Error ? e.message : String(e)))
    }
  }

  function reset() {
    void stopSpeaking()
    setSettings(saveVoiceSettings(DEFAULT_VOICE_SETTINGS))
    setMessage('Настройки сброшены')
  }

  const selectedMissing = settings.voiceURI !== null && !loading && !voices.some((v) => v.voiceURI === settings.voiceURI)

  return <details className="voice-settings">
    <summary>Настройки голоса</summary>

    <label className="voice-settings__row">
      <span>Голос</span>
      <select
        value={settings.voiceURI ?? ''}
        disabled={loading}
        onChange={(event) => update({ voiceURI: event.target.value || null })}
        data-testid="voice-select"
      >
        <option value="">По умолчанию (как в настройках Android)</option>
        {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI} title={v.name}>{v.label}</option>)}
      </select>
    </label>
    {loading && <p className="voice-settings__note">Загружаю список голосов…</p>}
    {!loading && voices.length === 0 && <p className="voice-settings__note">
      Русские голоса не найдены.{' '}
      <button type="button" className="link" onClick={() => void openTtsInstall()}>Установить голосовые данные</button>
      {' '}и затем{' '}
      <button type="button" className="link" onClick={() => void loadVoices(true)}>обновить список</button>.
    </p>}
    {selectedMissing && <p className="voice-settings__note">Выбранный голос удалён с телефона — используется голос по умолчанию.</p>}
    {voices.some((v) => !v.offline) && <p className="voice-settings__note">
      Голоса «нужен интернет» звучат естественнее, но молчат без сети. Для защиты надёжнее «без интернета».
    </p>}

    <label className="voice-settings__row">
      <span>Скорость <output>{settings.rate.toFixed(2)}</output></span>
      <input
        type="range"
        min={RATE_RANGE.min}
        max={RATE_RANGE.max}
        step={RATE_RANGE.step}
        value={settings.rate}
        onChange={(event) => update({ rate: Number(event.target.value) })}
      />
    </label>

    <label className="voice-settings__row">
      <span>Тон <output>{settings.pitch.toFixed(2)}</output></span>
      <input
        type="range"
        min={PITCH_RANGE.min}
        max={PITCH_RANGE.max}
        step={PITCH_RANGE.step}
        value={settings.pitch}
        onChange={(event) => update({ pitch: Number(event.target.value) })}
      />
    </label>

    <div className="voice-settings__actions">
      <button type="button" onClick={() => void preview()} data-testid="voice-preview">🔊 Прослушать</button>
      <button type="button" className="secondary" onClick={reset}>Сбросить</button>
      <button type="button" className="link" onClick={() => void loadVoices(true)} disabled={loading}>Обновить список</button>
    </div>
    {message && <p className="voice-settings__note" role="status">{message}</p>}
  </details>
}
