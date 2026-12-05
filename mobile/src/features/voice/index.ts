/**
 * Голосовой модуль: «Остатки в ячейке А-1-1», «Где лежит…», «Мои задания», «Повтори».
 * Экран — VoiceView.tsx, подключён во вкладку «Голос» в mobile/src/App.tsx.
 */
export { default as VoiceView } from './VoiceView'
export { default as VoiceSettingsPanel } from './VoiceSettingsPanel'
export { runVoiceQuery, buildAnswer, pluralPieces, spokenAddress, HINT_PHRASE, EXTRA_HINTS } from './voiceQuery'
export type { VoiceResult, VoiceResultStatus, VoiceIntentKind, VoiceLine } from './voiceQuery'
export { detectIntent, matchProducts } from './intents'
export { parseAddressCandidates, resolveCell, canonicalAddress } from './addressParser'
export { listenOnce, speak, stopListening, stopSpeaking, listRussianVoices } from './speech'
export { loadVoiceSettings, saveVoiceSettings, type VoiceSettings, type VoiceOption } from './voiceSettings'
