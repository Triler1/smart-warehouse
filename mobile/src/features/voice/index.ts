/**
 * Голосовой модуль: «Остатки в ячейке А-1-1».
 * Экран — VoiceView.vue, подключён во вкладку «Голос» в mobile/src/App.vue.
 */
export { default as VoiceView } from './VoiceView.vue'
export { runVoiceQuery, buildAnswer, pluralPieces, spokenAddress, HINT_PHRASE, EXTRA_HINTS } from './voiceQuery'
export type { VoiceResult, VoiceResultStatus, VoiceIntentKind, VoiceLine } from './voiceQuery'
export { detectIntent, matchProducts } from './intents'
export { parseAddressCandidates, resolveCell, canonicalAddress } from './addressParser'
export { listenOnce, speak, stopListening } from './speech'
