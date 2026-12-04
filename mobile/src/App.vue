<script setup lang="ts">
import { ref } from 'vue'
const active = ref<'tasks' | 'voice'>('tasks')
</script>

<template>
  <header>Smart Warehouse</header>
  <main v-if="active === 'tasks'"><h2>Мои задания</h2><p>Здесь появится список заданий оператора.</p></main>
  <main v-else><h2>Голосовой запрос</h2><p>Здесь будет запрос остатков по адресу.</p></main>
  <nav>
    <button @click="active = 'tasks'" :class="{ selected: active === 'tasks' }">Задания</button>
    <button @click="active = 'voice'" :class="{ selected: active === 'voice' }">Голос</button>
  </nav>
</template>

<style>
* { box-sizing: border-box; }
body { margin: 0; background: #f3f5f2; color: #182c23; font-family: system-ui, sans-serif; }
header { background: #183b30; color: white; padding: 24px 18px 18px; font-weight: 700; }
main { padding: 20px; padding-bottom: 88px; }
nav { position: fixed; bottom: 0; width: 100%; display: flex; padding: 10px; gap: 8px; background: white; }
button { flex: 1; padding: 14px; border: 0; border-radius: 8px; background: #eef1ec; color: #183b30; font-weight: 600; }
button.selected { background: #d9f0b9; }
</style>
