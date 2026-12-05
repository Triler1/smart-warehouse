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
