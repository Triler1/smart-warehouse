/**
 * Настройки озвучки: голос, скорость, тон. Хранятся в localStorage телефона.
 *
 * Голос запоминается по voiceURI, а не по номеру: номер голоса в списке
 * синтезатора меняется, когда на телефоне устанавливают или удаляют голоса.
 */

export interface VoiceSettings {
  voiceURI: string | null // null — голос синтезатора по умолчанию
  rate: number // 0.5–1.5, 1 — обычная скорость
  pitch: number // 0.5–1.5, 1 — обычный тон
}

/** Голос, как его отдаёт синтезатор (плагин TTS или Web Speech API). */
export interface RawVoice {
  name: string
  lang: string
  voiceURI: string
  localService?: boolean
  default?: boolean
}

/** Голос для списка выбора. index — номер в полном списке синтезатора. */
export interface VoiceOption {
  index: number
  voiceURI: string
  name: string
  label: string
  offline: boolean
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = { voiceURI: null, rate: 1, pitch: 1 }
export const RATE_RANGE = { min: 0.6, max: 1.4, step: 0.05 }
export const PITCH_RANGE = { min: 0.7, max: 1.3, step: 0.05 }
export const SAMPLE_PHRASE = 'В ячейке А 1 1: Вода питьевая — 6 штук.'

const STORAGE_KEY = 'sw.voice.settings'

const clamp = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

/** Привести сохранённые/введённые значения к допустимым. */
export function normalizeSettings(raw: unknown): VoiceSettings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    voiceURI: typeof o.voiceURI === 'string' && o.voiceURI ? o.voiceURI : null,
    rate: clamp(o.rate, RATE_RANGE.min, RATE_RANGE.max, DEFAULT_VOICE_SETTINGS.rate),
    pitch: clamp(o.pitch, PITCH_RANGE.min, PITCH_RANGE.max, DEFAULT_VOICE_SETTINGS.pitch),
  }
}

export function loadVoiceSettings(): VoiceSettings {
  try {
    const saved = globalThis.localStorage?.getItem(STORAGE_KEY)
    return saved ? normalizeSettings(JSON.parse(saved)) : { ...DEFAULT_VOICE_SETTINGS }
  } catch {
    return { ...DEFAULT_VOICE_SETTINGS }
  }
}

export function saveVoiceSettings(settings: VoiceSettings): VoiceSettings {
  const normalized = normalizeSettings(settings)
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(normalized))
  } catch {
    /* localStorage недоступен — настройка действует до перезапуска */
  }
  return normalized
}

const isRussian = (lang: string) => /^ru(?:[-_]|$)/i.test(lang.trim())

/** Голос работает без интернета? У Google: «…-local» — на устройстве, «…-network» — через сеть. */
function isOffline(v: RawVoice): boolean {
  if (/network/i.test(v.name) || /network/i.test(v.voiceURI)) return false
  if (/local/i.test(v.name) || /local/i.test(v.voiceURI)) return true
  return v.localService !== false
}

/**
 * Русские голоса для списка выбора: сначала работающие без интернета,
 * понятные названия «Голос 1 · без интернета» вместо «ru-ru-x-ruf-local».
 */
export function russianVoiceOptions(voices: RawVoice[]): VoiceOption[] {
  const ru = voices
    .map((v, index) => ({ v, index }))
    .filter(({ v }) => v && typeof v.lang === 'string' && isRussian(v.lang))
  const seen = new Set<string>()
  const unique = ru.filter(({ v }) => {
    const key = v.voiceURI || v.name
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  unique.sort((a, b) => Number(isOffline(b.v)) - Number(isOffline(a.v)) || a.index - b.index)
  // Android TTS возвращает название локали (например, «русский Россия»)
  // для нескольких разных голосов. Уникальное имя движка находится в voiceURI.
  const nameCounts = new Map<string, number>()
  const nameKey = (name: string) => name.trim().toLocaleLowerCase('ru')
  for (const { v } of unique) {
    const key = nameKey(v.name)
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1)
  }
  const technicalName = /^[a-z]{2}[-_][a-z]{2}(?:[-_]|$)/i
  return unique.map(({ v, index }, i) => {
    const offline = isOffline(v)
    const name = v.name.trim()
    const needsNumber = !name || technicalName.test(name) || technicalName.test(v.voiceURI)
      || (nameCounts.get(nameKey(name)) ?? 0) > 1
    const title = needsNumber ? `Голос ${i + 1}` : name
    return {
      index,
      voiceURI: v.voiceURI || v.name,
      name: v.name,
      label: `${title} · ${offline ? 'без интернета' : 'нужен интернет'}`,
      offline,
    }
  })
}

/** Номер выбранного голоса в текущем списке синтезатора (или undefined — голос по умолчанию). */
export function resolveVoiceIndex(voiceURI: string | null, voices: RawVoice[]): number | undefined {
  if (!voiceURI) return undefined
  const i = voices.findIndex((v) => (v.voiceURI || v.name) === voiceURI)
  return i >= 0 ? i : undefined
}
