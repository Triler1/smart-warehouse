<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import DeskIcon from './components/DeskIcon.vue'
import InventoryView from './views/InventoryView.vue'
import WarehouseView from './views/WarehouseView.vue'
import ActivityView from './views/ActivityView.vue'
import { baseUrl } from './api'
import { activity, cells, inventory, loadActivity, loadInventory, openTasks, type Page } from './warehouse'

const sections = [
  { id: 'products', label: 'Товары', icon: 'products' },
  { id: 'tasks', label: 'Задания', icon: 'tasks' },
  { id: 'warehouse', label: 'Карта склада', icon: 'map' },
  { id: 'operations', label: 'Журнал', icon: 'operations' }
] as const

const page = ref<Page>('products')
const selectedProduct = ref(1)
const mapCell = ref(1)
const mapProduct = ref<number | null>(null)
const main = ref<HTMLElement>()
const refreshing = ref(false)
const inventoryError = ref('')
const activityError = ref('')
const activityPage = computed(() => page.value === 'tasks' || page.value === 'operations')
const currentError = computed(() => inventoryError.value || (activityPage.value ? activityError.value : ''))
const currentReady = computed(() => inventory.value !== null && (!activityPage.value || activity.value !== null))

function errorMessage(error: unknown) {
  if (error instanceof TypeError) return 'Нет соединения с сервером'
  if (error instanceof Error && error.name === 'TimeoutError') return 'Сервер не ответил за 8 секунд'
  return error instanceof Error ? error.message : 'Не удалось получить данные'
}

async function refresh() {
  if (refreshing.value) return
  refreshing.value = true
  inventoryError.value = ''
  activityError.value = ''
  try {
    await Promise.all([
      loadInventory().catch(error => { inventoryError.value = errorMessage(error) }),
      loadActivity().catch(error => { activityError.value = errorMessage(error) })
    ])
  } finally {
    refreshing.value = false
  }
}

onMounted(refresh)

function navigate(destination: Page) {
  if (page.value === destination) return
  page.value = destination
  nextTick(() => {
    window.scrollTo(0, 0)
    main.value?.focus({ preventScroll: true })
  })
}

function openMap(cellId?: number, productId: number | null = null) {
  mapCell.value = cellId ?? cells.value[0]?.id ?? 0
  mapProduct.value = productId
  navigate('warehouse')
}

function openProduct(productId: number) {
  selectedProduct.value = productId
  navigate('products')
}

function openSection(destination: Page) {
  if (destination === 'warehouse' && page.value !== 'warehouse') openMap()
  else navigate(destination)
}
</script>

<template>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand" aria-label="Smart Warehouse">
        <svg class="brand-sign" viewBox="0 0 38 38" fill="none" aria-hidden="true">
          <path fill="currentColor" d="M3 10 19 2l16 8-16 8z M3 15l16 8 16-8v6l-16 8-16-8z M3 26l16 8 16-8v3l-16 8-16-8z"/>
        </svg>
        <span>Smart<br/>Warehouse</span>
      </div>
      <nav aria-label="Разделы рабочего места">
        <button v-for="section in sections" :key="section.id" type="button"
                :aria-label="section.label" :title="section.label"
                :aria-current="page === section.id ? 'page' : undefined"
                @click="openSection(section.id)">
          <DeskIcon :name="section.icon" />
          <span class="nav-name">{{ section.label }}</span>
          <span v-if="section.id === 'tasks' && activity && !activityError" class="nav-count">{{ openTasks }}</span>
        </button>
      </nav>
      <div class="operator">
        <span class="operator-icon"><DeskIcon name="user" /></span>
        <div><strong>Оператор склада</strong><small>Hack iN Home 2026</small></div>
      </div>
    </aside>

    <div class="workspace">
      <header class="workspace-bar">
        <div class="facility"><DeskIcon name="warehouse" /><span>Основной склад</span></div>
        <div class="server-controls">
          <span class="data-source" :class="{ connected: currentReady && !currentError, disconnected: currentError }"
                role="status" :title="baseUrl">
            <i></i>{{ refreshing ? 'Загрузка…' : currentError ? 'Ошибка загрузки' : currentReady ? 'Подключено' : 'Подключение…' }}
          </span>
          <button class="refresh-button" type="button" :disabled="refreshing" @click="refresh">
            <DeskIcon name="operations" />Обновить
          </button>
        </div>
      </header>
      <main ref="main" class="workspace-content" tabindex="-1">
        <section v-if="currentError" class="connection-message" role="alert">
          <strong>{{ currentReady ? 'Показаны последние загруженные данные' : 'Не удалось загрузить данные' }}</strong>
          <p>{{ currentError }} · {{ baseUrl }}</p>
          <button v-if="!currentReady" class="btn btn-primary" :disabled="refreshing" @click="refresh">Повторить</button>
        </section>
        <section v-if="!currentReady && !currentError" class="connection-message" role="status">
          <strong>Загружаем данные склада…</strong>
        </section>
        <template v-if="currentReady">
          <InventoryView v-if="page === 'products'" :selected-id="selectedProduct"
                         @select="selectedProduct = $event" @map="openMap" />
          <WarehouseView v-else-if="page === 'warehouse'" :initial-cell="mapCell"
                         :initial-product="mapProduct" @product="openProduct" />
          <ActivityView v-else :key="page" :journal="page === 'operations'"
                        @map="openMap" @product="openProduct" />
        </template>
      </main>
    </div>
  </div>
</template>

<style src="./workbench.css"></style>
