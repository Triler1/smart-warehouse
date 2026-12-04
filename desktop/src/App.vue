<script setup lang="ts">
import { nextTick, ref } from 'vue'
import DeskIcon from './components/DeskIcon.vue'
import InventoryView from './views/InventoryView.vue'
import WarehouseView from './views/WarehouseView.vue'
import ActivityView from './views/ActivityView.vue'
import { openTasks, type Page } from './warehouse'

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

function navigate(destination: Page) {
  if (page.value === destination) return
  page.value = destination
  nextTick(() => {
    window.scrollTo(0, 0)
    main.value?.focus({ preventScroll: true })
  })
}

function openMap(cellId = 1, productId: number | null = null) {
  mapCell.value = cellId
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
          <span v-if="section.id === 'tasks'" class="nav-count">{{ openTasks }}</span>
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
        <span class="data-source"><i></i>Демоданные</span>
      </header>
      <main ref="main" class="workspace-content" tabindex="-1">
        <InventoryView v-if="page === 'products'" :selected-id="selectedProduct"
                       @select="selectedProduct = $event" @map="openMap" />
        <WarehouseView v-else-if="page === 'warehouse'" :initial-cell="mapCell"
                       :initial-product="mapProduct" @product="openProduct" />
        <ActivityView v-else :key="page" :journal="page === 'operations'"
                      @map="openMap" @product="openProduct" />
      </main>
    </div>
  </div>
</template>

<style src="./workbench.css"></style>
