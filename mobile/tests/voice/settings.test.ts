import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { addToHistory, HISTORY_LIMIT } from '../../src/features/voice/history'
import {
  DEFAULT_VOICE_SETTINGS,
  normalizeSettings,
  resolveVoiceIndex,
  russianVoiceOptions,
  type RawVoice,
} from '../../src/features/voice/voiceSettings'

// Как голоса отдаёт «Синтезатор речи Google» на Android
const VOICES: RawVoice[] = [
  { name: 'en-us-x-sfg-local', lang: 'en-US', voiceURI: 'en-us-x-sfg-local', localService: true },
  { name: 'ru-ru-x-ruc-network', lang: 'ru-RU', voiceURI: 'ru-ru-x-ruc-network', localService: false },
  { name: 'ru-ru-x-rue-local', lang: 'ru-RU', voiceURI: 'ru-ru-x-rue-local', localService: true },
  { name: 'ru-ru-x-ruf-local', lang: 'ru_RU', voiceURI: 'ru-ru-x-ruf-local', localService: true },
  { name: 'ru-ru-x-rue-local', lang: 'ru-RU', voiceURI: 'ru-ru-x-rue-local', localService: true },
]

describe('russianVoiceOptions', () => {
  const options = russianVoiceOptions(VOICES)

  test('только русские голоса, без дублей', () => {
    assert.deepEqual(options.map((o) => o.voiceURI), ['ru-ru-x-rue-local', 'ru-ru-x-ruf-local', 'ru-ru-x-ruc-network'])
  })
  test('сначала голоса без интернета, понятные названия', () => {
    assert.deepEqual(options.map((o) => o.label), [
      'Голос 1 · без интернета',
      'Голос 2 · без интернета',
      'Голос 3 · нужен интернет',
    ])
  })
  test('сохраняется номер голоса в полном списке синтезатора', () => {
    assert.deepEqual(options.map((o) => o.index), [2, 3, 1])
  })
  test('голос с человеческим названием (браузер) показывается как есть', () => {
    const web = russianVoiceOptions([{ name: 'Google русский', lang: 'ru-RU', voiceURI: 'Google русский', localService: false }])
    assert.equal(web[0].label, 'Google русский · нужен интернет')
  })
  test('Android: одинаковые названия локали превращаются в разные номера', () => {
    const android: RawVoice[] = Array.from({ length: 11 }, (_, index) => ({
      name: 'русский Россия',
      lang: 'ru-RU',
      voiceURI: `ru-ru-x-voice${index + 1}-${index < 6 ? 'local' : 'network'}`,
      localService: index < 6,
    }))
    const options = russianVoiceOptions(android)
    assert.equal(new Set(options.map((o) => o.label)).size, android.length)
    assert.equal(options[0].label, 'Голос 1 · без интернета')
    assert.equal(options[5].label, 'Голос 6 · без интернета')
    assert.equal(options[6].label, 'Голос 7 · нужен интернет')
    assert.equal(options[10].label, 'Голос 11 · нужен интернет')
    assert.deepEqual(options.map((o) => o.voiceURI), android.map((v) => v.voiceURI))
    assert.equal(resolveVoiceIndex(options[5].voiceURI, android), 5)
  })
  test('другой движок: одинаковые названия с разными URI тоже различаются', () => {
    const options = russianVoiceOptions([
      { name: 'Русский Россия', lang: 'ru-RU', voiceURI: 'engine-local-1' },
      { name: 'русский россия', lang: 'ru-RU', voiceURI: 'engine-local-2' },
    ])
    assert.deepEqual(options.map((o) => o.label), ['Голос 1 · без интернета', 'Голос 2 · без интернета'])
  })
})

describe('resolveVoiceIndex', () => {
  test('голос ищется по voiceURI, а не по старому номеру', () => {
    assert.equal(resolveVoiceIndex('ru-ru-x-ruf-local', VOICES), 3)
    const reordered = [VOICES[3], ...VOICES.slice(0, 3)]
    assert.equal(resolveVoiceIndex('ru-ru-x-ruf-local', reordered), 0)
  })
  test('нет выбора или голос удалён — голос по умолчанию', () => {
    assert.equal(resolveVoiceIndex(null, VOICES), undefined)
    assert.equal(resolveVoiceIndex('удалённый', VOICES), undefined)
  })
})

describe('normalizeSettings', () => {
  test('мусор и пустые значения → значения по умолчанию', () => {
    assert.deepEqual(normalizeSettings(null), DEFAULT_VOICE_SETTINGS)
    assert.deepEqual(normalizeSettings({ rate: 'abc', pitch: undefined, voiceURI: '' }), DEFAULT_VOICE_SETTINGS)
  })
  test('скорость и тон ограничиваются допустимым диапазоном', () => {
    const s = normalizeSettings({ rate: 5, pitch: 0.1, voiceURI: 'ru-ru-x-ruf-local' })
    assert.equal(s.rate, 1.4)
    assert.equal(s.pitch, 0.7)
    assert.equal(s.voiceURI, 'ru-ru-x-ruf-local')
  })
})

describe('история запросов', () => {
  test('новый запрос сверху, повтор фразы без дубля, не больше лимита', () => {
    let h = addToHistory([], { heard: 'А-1-1', subject: 'A-1-1' }, 1)
    h = addToHistory(h, { heard: 'где лежит шампунь', subject: 'Шампунь' }, 2)
    h = addToHistory(h, { heard: 'а-1-1', subject: 'A-1-1' }, 3)
    assert.deepEqual(h.map((i) => i.phrase), ['а-1-1', 'где лежит шампунь'])
    for (let i = 0; i < 10; i++) h = addToHistory(h, { heard: `фраза ${i}`, subject: null }, 10 + i)
    assert.equal(h.length, HISTORY_LIMIT)
    assert.equal(h[0].phrase, 'фраза 9')
  })
  test('пустая фраза не попадает в историю', () => {
    assert.deepEqual(addToHistory([], { heard: '  ', subject: null }), [])
  })
})
