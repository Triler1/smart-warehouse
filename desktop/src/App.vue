<script setup lang="ts">
import { ref } from 'vue'

const sections = ['Товары', 'Задания', 'Карта склада', 'Журнал']
const active = ref(sections[0])
</script>

<template>
  <div class="shell">
    <aside><h1>Smart Warehouse</h1><button v-for="section in sections" :key="section" :class="{ active: active === section }" @click="active = section">{{ section }}</button></aside>
    <main><h2>{{ active }}</h2><p>Рабочее место оператора — стартовый шаблон.</p></main>
  </div>
</template>

<style>
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, sans-serif; color: #182c23; background: #f3f5f2; }
.shell { display: flex; min-height: 100vh; }
aside { width: 240px; padding: 24px; background: #183b30; color: white; }
aside h1 { font-size: 20px; margin: 0 0 32px; }
button { display: block; width: 100%; text-align: left; border: 0; background: transparent; color: white; padding: 12px; border-radius: 8px; cursor: pointer; margin-block: 4px; }
button.active { background: #d9f0b9; color: #183b30; }
main { flex: 1; padding: 32px; }
</style>
