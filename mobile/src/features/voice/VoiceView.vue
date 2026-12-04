<template>
  <section class="voice">
    <header class="voice__head">
      <h1>Голосовой запрос</h1>
      <p class="voice__hint">Нажмите микрофон и скажите: «{{ HINT_PHRASE }}»</p>
      <p class="voice__extra">Ещё: <span v-for="h in EXTRA_HINTS" :key="h">«{{ h }}» </span></p>
    </header>

    <button
      class="mic"
      :class="{ 'mic--active': listening, 'mic--busy': loading }"
      :disabled="loading"
      :aria-label="listening ? 'Остановить' : 'Говорить'"
      data-testid="voice-mic"
      @click="onMic"
    >
      <svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2Z"
        />
      </svg>
    </button>
    <p class="voice__state">{{ stateText }}</p>

    <form class="manual" @submit.prevent="onManual">
      <input v-model="manual" placeholder="или введите фразу: А-1-1, где лежит скотч…" aria-label="Фраза вручную" />
      <button type="submit" :disabled="loading || !manual.trim()">Найти</button>
    </form>

    <div v-if="result" class="result" :class="`result--${result.status}`" data-testid="voice-result">
      <dl class="result__meta">
        <div><dt>Распознано</dt><dd>«{{ result.heard || '—' }}»</dd></div>
        <div>
          <dt>{{ result.subjectLabel }}</dt>
          <dd class="result__addr" data-testid="voice-address">{{ result.subject ?? 'не определён' }}</dd>
        </div>
      </dl>

      <table v-if="result.lines.length" class="result__table">
        <thead>
          <tr><th>{{ columnTitle }}</th><th class="num">Кол-во</th></tr>
        </thead>
        <tbody>
          <tr v-for="l in result.lines" :key="l.key">
            <td>
              <div class="line__title">{{ l.title }}</div>
              <div v-if="l.subtitle" class="line__sub">{{ l.subtitle }}</div>
            </td>
            <td class="num" data-testid="voice-qty">{{ l.quantity ?? '' }}</td>
          </tr>
        </tbody>
      </table>

      <p class="result__answer">{{ result.answer }}</p>
      <button class="link" type="button" @click="say(result.answer)">🔊 Повторить ответ</button>
    </div>

    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="ttsMissing" class="warn">
      Русский голос для озвучки не установлен.
      <button class="link" type="button" @click="openTtsInstall">Установить</button>
    </p>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { isRussianTtsAvailable, listenOnce, openTtsInstall, speak, stopListening, VoiceError } from './speech'
import { EXTRA_HINTS, HINT_PHRASE, runVoiceQuery, type VoiceResult } from './voiceQuery'

const listening = ref(false)
const loading = ref(false)
const result = ref<VoiceResult | null>(null)
const error = ref('')
const manual = ref('')
const ttsMissing = ref(false)

const columnTitle = computed(() => {
  const intent = result.value?.intent
  if (intent === 'product') return 'Ячейка / товар'
  if (intent === 'tasks') return 'Задание'
  return 'Товар'
})

const stateText = computed(() => {
  if (listening.value) return 'Слушаю…'
  if (loading.value) return 'Запрашиваю остатки…'
  return 'Готов'
})

onMounted(async () => {
  ttsMissing.value = !(await isRussianTtsAvailable())
})

onBeforeUnmount(() => {
  void stopListening()
})

async function say(text: string) {
  try {
    await speak(text)
  } catch (e) {
    error.value = `Не удалось озвучить ответ: ${(e as Error).message ?? e}`
  }
}

async function handle(phrases: string[]) {
  loading.value = true
  error.value = ''
  try {
    result.value = await runVoiceQuery(phrases)
  } finally {
    loading.value = false
  }
  await say(result.value.answer)
}

async function onMic() {
  if (listening.value) {
    await stopListening()
    listening.value = false
    return
  }
  error.value = ''
  listening.value = true
  let phrases: string[]
  try {
    phrases = await listenOnce()
  } catch (e) {
    listening.value = false
    const msg = e instanceof VoiceError ? e.message : `Ошибка: ${(e as Error).message ?? e}`
    error.value = msg
    result.value = null
    await say(msg)
    return
  }
  listening.value = false
  await handle(phrases)
}

async function onManual() {
  const text = manual.value.trim()
  if (!text) return
  // Голый адрес "А-1-1" тоже принимаем
  await handle([text])
}
</script>

<style scoped>
.voice {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 4px 0 16px;
  max-width: 560px;
  margin: 0 auto;
}
.voice__head { text-align: center; }
.voice__head h1 { margin: 0 0 4px; font-size: 1.4rem; }
.voice__hint { margin: 0; color: #5f6b7a; }
.voice__extra { margin: 4px 0 0; color: #8a94a1; font-size: 0.85rem; }
.mic {
  flex: none;
  padding: 0;
  width: 112px;
  height: 112px;
  border-radius: 50%;
  border: none;
  background: #1f6feb;
  color: #fff;
  display: grid;
  place-items: center;
  box-shadow: 0 6px 18px rgba(31, 111, 235, 0.35);
  cursor: pointer;
  transition: transform 0.15s, background 0.15s;
}
.mic:active { transform: scale(0.96); }
.mic--active { background: #d93025; animation: pulse 1.2s infinite; }
.mic--busy { opacity: 0.6; }
@keyframes pulse {
  0% { box-shadow: 0 0 0 0 rgba(217, 48, 37, 0.5); }
  100% { box-shadow: 0 0 0 22px rgba(217, 48, 37, 0); }
}
.voice__state { margin: 0; font-weight: 600; color: #3b4652; }
.manual { display: flex; gap: 8px; width: 100%; }
.manual input {
  flex: 1;
  padding: 10px 12px;
  border: 1px solid #c9d1db;
  border-radius: 8px;
  font-size: 1rem;
}
.manual button {
  flex: none;
  padding: 10px 14px;
  border-radius: 8px;
  border: none;
  background: #e8eef7;
  font-weight: 600;
}
.result {
  width: 100%;
  border: 1px solid #d6dde6;
  border-radius: 12px;
  padding: 14px;
  background: #fff;
}
.result--ok, .result--empty { border-color: #2da44e; }
.result--not-recognized, .result--unknown-address, .result--not-found, .result--error { border-color: #d93025; }
.result__meta { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 0 0 10px; }
.result__meta dt { font-size: 0.75rem; color: #5f6b7a; text-transform: uppercase; }
.result__meta dd { margin: 2px 0 0; }
.result__addr { font-size: 1.4rem; font-weight: 700; }
.result__table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
.result__table th, .result__table td { padding: 6px 4px; border-bottom: 1px solid #eef1f5; text-align: left; }
.result__table .num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 700; }
.line__title { font-weight: 600; }
.line__sub { color: #5f6b7a; font-size: 0.85rem; }
.result__answer { margin: 0 0 6px; }
.link { flex: none; background: none; border: none; color: #1f6feb; padding: 0; font: inherit; cursor: pointer; }
.error { color: #d93025; margin: 0; text-align: center; }
.warn { color: #9a6700; margin: 0; text-align: center; }
</style>
