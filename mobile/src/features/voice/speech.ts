/**
 * Распознавание и синтез речи.
 *
 * На Android — нативные плагины Capacitor 8:
 *   @capgo/capacitor-speech-recognition@^8  (форк @capacitor-community/speech-recognition для Capacitor 8)
 *   @capacitor-community/text-to-speech@^8
 * Пакеты включены в зависимости mobile/. Нативные плагины подключаются
 * через registerPlugin() из @capacitor/core после `npm run android:sync`.
 *
 * В браузере (npm run dev) — Web Speech API (Chrome/Edge), чтобы экран
 * можно было проверить без телефона.
 */
import { Capacitor, registerPlugin } from '@capacitor/core'
import { loadVoiceSettings, resolveVoiceIndex, russianVoiceOptions, type RawVoice, type VoiceOption, type VoiceSettings } from './voiceSettings'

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
    voice?: number
  }): Promise<void>
  stop(): Promise<void>
  getSupportedVoices(): Promise<{ voices: RawVoice[] }>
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

let nativeVoices: RawVoice[] | null = null

/** Все голоса синтезатора (порядок важен: в speak() передаётся номер голоса). */
async function allVoices(): Promise<RawVoice[]> {
  const tts = isNative() ? textToSpeech() : null
  if (tts) {
    if (!nativeVoices) {
      try {
        nativeVoices = (await tts.getSupportedVoices()).voices ?? []
      } catch {
        nativeVoices = []
      }
    }
    return nativeVoices
  }
  if (!('speechSynthesis' in window)) return []
  const list = window.speechSynthesis.getVoices()
  if (list.length) return list
  // в Chrome список голосов приходит асинхронно
  return new Promise((resolve) => {
    const done = () => resolve(window.speechSynthesis.getVoices())
    window.speechSynthesis.addEventListener('voiceschanged', done, { once: true })
    setTimeout(done, 1500)
  })
}

/** Русские голоса для выбора в настройках. refresh — перечитать после установки голосов. */
export async function listRussianVoices(refresh = false): Promise<VoiceOption[]> {
  if (refresh) nativeVoices = null
  return russianVoiceOptions(await allVoices())
}

/**
 * Озвучить текст выбранным голосом. settings — для «Прослушать» до сохранения;
 * по умолчанию берутся сохранённые настройки.
 */
export async function speak(text: string, settings: VoiceSettings = loadVoiceSettings()): Promise<void> {
  const tts = isNative() ? textToSpeech() : null
  if (tts) {
    try {
      await tts.stop()
    } catch {
      /* ничего не озвучивалось */
    }
    const voice = resolveVoiceIndex(settings.voiceURI, await allVoices())
    await tts.speak({
      text,
      lang: VOICE_LANG,
      rate: settings.rate,
      pitch: settings.pitch,
      volume: 1.0,
      ...(voice !== undefined ? { voice } : {}),
    })
    return
  }
  if (!('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
  const voices = await allVoices()
  await new Promise<void>((resolve) => {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = VOICE_LANG
    u.rate = settings.rate
    u.pitch = settings.pitch
    const index = resolveVoiceIndex(settings.voiceURI, voices)
    const chosen = index !== undefined ? voices[index] : voices.find((v) => v.lang?.startsWith('ru'))
    if (chosen) u.voice = chosen as SpeechSynthesisVoice
    u.onend = () => resolve()
    u.onerror = () => resolve()
    window.speechSynthesis.speak(u)
  })
}

/** Остановить озвучку (кнопка «Стоп», уход с экрана). */
export async function stopSpeaking(): Promise<void> {
  const tts = isNative() ? textToSpeech() : null
  if (tts) {
    try {
      await tts.stop()
    } catch {
      /* ничего не озвучивалось */
    }
  } else if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel()
  }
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
