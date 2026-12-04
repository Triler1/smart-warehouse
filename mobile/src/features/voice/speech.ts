/**
 * Распознавание и синтез речи.
 *
 * На Android — нативные плагины Capacitor 8:
 *   @capgo/capacitor-speech-recognition@^8  (форк @capacitor-community/speech-recognition для Capacitor 8)
 *   @capacitor-community/text-to-speech@^8
 * Они подключаются через registerPlugin() из @capacitor/core, поэтому веб-сборка
 * не зависит от JS-пакетов плагинов: `npm ci` и `npm run build` работают и без них,
 * а на телефоне нужен только `npm i ... && npx cap sync android` (см. README).
 *
 * В браузере (npm run dev) — Web Speech API (Chrome/Edge), чтобы экран
 * можно было проверить без телефона.
 */
import { Capacitor, registerPlugin } from '@capacitor/core'

export const VOICE_LANG = 'ru-RU'

export class VoiceError extends Error {
  constructor(
    public code: 'unavailable' | 'permission' | 'no-match' | 'failed',
    message: string,
  ) {
    super(message)
  }
}

/* ------------------------- Интерфейсы плагинов ---------------------------- */

type PermissionState = 'prompt' | 'prompt-with-rationale' | 'granted' | 'denied'

interface SpeechRecognitionPlugin {
  available(): Promise<{ available: boolean }>
  checkPermissions(): Promise<{ speechRecognition: PermissionState }>
  requestPermissions(): Promise<{ speechRecognition: PermissionState }>
  start(options: {
    language?: string
    maxResults?: number
    prompt?: string
    partialResults?: boolean
    popup?: boolean
  }): Promise<{ matches?: string[] }>
  stop(): Promise<void>
}

interface TextToSpeechPlugin {
  speak(options: {
    text: string
    lang?: string
    rate?: number
    pitch?: number
    volume?: number
    queueStrategy?: number
  }): Promise<void>
  stop(): Promise<void>
  isLanguageSupported(options: { lang: string }): Promise<{ supported: boolean }>
  openInstall(): Promise<void>
}

/** Первое имя плагина, зарегистрированное нативной частью (на случай разных форков). */
function pickPluginName(candidates: string[]): string {
  return candidates.find((n) => Capacitor.isPluginAvailable(n)) ?? candidates[0]
}

const SR_NAMES = ['SpeechRecognition', 'CapacitorSpeechRecognition', 'CapgoSpeechRecognition']
const TTS_NAMES = ['TextToSpeech', 'CapacitorTextToSpeech']

let srPlugin: SpeechRecognitionPlugin | null = null
let ttsPlugin: TextToSpeechPlugin | null = null

function speechRecognition(): SpeechRecognitionPlugin {
  if (!SR_NAMES.some((n) => Capacitor.isPluginAvailable(n))) {
    throw new VoiceError(
      'unavailable',
      'Плагин распознавания речи не установлен. Выполните в mobile/: npm i @capgo/capacitor-speech-recognition@^8 && npm run android:sync',
    )
  }
  return (srPlugin ??= registerPlugin<SpeechRecognitionPlugin>(pickPluginName(SR_NAMES)))
}

function textToSpeech(): TextToSpeechPlugin | null {
  if (!TTS_NAMES.some((n) => Capacitor.isPluginAvailable(n))) return null
  return (ttsPlugin ??= registerPlugin<TextToSpeechPlugin>(pickPluginName(TTS_NAMES)))
}

const isNative = () => Capacitor.isNativePlatform()

/* ------------------------------ Распознавание ----------------------------- */

export async function ensureMicPermission(): Promise<void> {
  if (!isNative()) return
  const sr = speechRecognition()
  const { available } = await sr.available()
  if (!available) {
    throw new VoiceError(
      'unavailable',
      'Распознавание речи недоступно на устройстве. Включите «Голосовой ввод Google» и русский язык.',
    )
  }
  let perm = await sr.checkPermissions()
  if (perm.speechRecognition !== 'granted') {
    perm = await sr.requestPermissions()
  }
  if (perm.speechRecognition !== 'granted') {
    throw new VoiceError('permission', 'Нет доступа к микрофону. Разрешите его в настройках приложения.')
  }
}

/**
 * Слушает одну фразу и возвращает гипотезы распознавания (лучшая — первая).
 * Бросает VoiceError, если ничего не распознано.
 */
export async function listenOnce(): Promise<string[]> {
  if (!isNative()) return listenWeb()
  await ensureMicPermission()
  try {
    const res = await speechRecognition().start({
      language: VOICE_LANG,
      maxResults: 5,
      prompt: 'Скажите: «Остатки в ячейке А-1-1»',
      partialResults: false,
      popup: true,
    })
    const matches = (res?.matches ?? []).filter((m) => m && m.trim())
    if (!matches.length) throw new VoiceError('no-match', 'Фраза не распознана. Повторите, пожалуйста.')
    return matches
  } catch (e) {
    if (e instanceof VoiceError) throw e
    const msg = String((e as Error)?.message ?? e)
    // Android возвращает "No match" / "Didn't understand" при тишине
    if (/match|understand|speech|timeout/i.test(msg)) {
      throw new VoiceError('no-match', 'Фраза не распознана. Повторите, пожалуйста.')
    }
    throw new VoiceError('failed', `Ошибка распознавания: ${msg}`)
  }
}

export async function stopListening(): Promise<void> {
  if (isNative()) {
    try {
      await speechRecognition().stop()
    } catch {
      /* уже остановлено или плагин не установлен */
    }
  } else {
    webRecognition?.abort()
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let webRecognition: any = null

function listenWeb(): Promise<string[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition
  if (!Ctor) {
    return Promise.reject(
      new VoiceError('unavailable', 'Браузер не поддерживает распознавание речи. Используйте Chrome или телефон.'),
    )
  }
  return new Promise((resolve, reject) => {
    const rec = new Ctor()
    webRecognition = rec
    rec.lang = VOICE_LANG
    rec.interimResults = false
    rec.maxAlternatives = 5
    let done = false
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => {
      done = true
      const alts: string[] = []
      const r = ev.results[0]
      for (let i = 0; i < r.length; i++) alts.push(r[i].transcript)
      resolve(alts)
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onerror = (ev: any) => {
      done = true
      if (ev.error === 'not-allowed') reject(new VoiceError('permission', 'Нет доступа к микрофону.'))
      else if (ev.error === 'no-speech') reject(new VoiceError('no-match', 'Речь не услышана. Повторите, пожалуйста.'))
      else reject(new VoiceError('failed', `Ошибка распознавания: ${ev.error}`))
    }
    rec.onend = () => {
      if (!done) reject(new VoiceError('no-match', 'Фраза не распознана. Повторите, пожалуйста.'))
    }
    rec.start()
  })
}

/* --------------------------------- Синтез --------------------------------- */

export async function speak(text: string): Promise<void> {
  const tts = isNative() ? textToSpeech() : null
  if (tts) {
    try {
      await tts.stop()
    } catch {
      /* ничего не озвучивалось */
    }
    await tts.speak({ text, lang: VOICE_LANG, rate: 1.0, pitch: 1.0, volume: 1.0 })
    return
  }
  if (!('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
  await new Promise<void>((resolve) => {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = VOICE_LANG
    const ru = window.speechSynthesis.getVoices().find((v) => v.lang?.startsWith('ru'))
    if (ru) u.voice = ru
    u.onend = () => resolve()
    u.onerror = () => resolve()
    window.speechSynthesis.speak(u)
  })
}

/** Проверка, что русский голос для синтеза доступен. */
export async function isRussianTtsAvailable(): Promise<boolean> {
  if (!isNative()) return 'speechSynthesis' in window
  const tts = textToSpeech()
  if (!tts) return false
  try {
    const { supported } = await tts.isLanguageSupported({ lang: VOICE_LANG })
    return supported
  } catch {
    return false
  }
}

/** Открыть системную установку голосовых данных (Android). */
export async function openTtsInstall(): Promise<void> {
  const tts = isNative() ? textToSpeech() : null
  if (tts && Capacitor.getPlatform() === 'android') await tts.openInstall()
}
