<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import DeskIcon from '../components/DeskIcon.vue'
import RackDrawing from '../components/RackDrawing.vue'
import { cells, locationsFor, matchesAddress, number, occupiedCells, products, totalQuantity, zones, type Zone } from '../warehouse'

const props = defineProps<{ selectedId: number }>()
const emit = defineEmits<{
  select: [id: number]
  map: [cellId?: number, productId?: number]
}>()
const search = ref('')
const zone = ref<Zone | ''>('')
const input = ref<HTMLInputElement>()
const catalog = computed(() => products.value.map(product => ({ product, locations: locationsFor(product.id) })))
watch(zones, list => {
  if (zone.value && !list.includes(zone.value)) zone.value = ''
})
const rows = computed(() => {
  const query = search.value.trim().toLocaleLowerCase('ru')
  return catalog.value.flatMap(({ product, locations }) => {
    const visible = zone.value ? locations.filter(({ cell }) => cell.zone === zone.value) : locations
    if (zone.value && visible.length === 0) return []
    const found = product.name.toLocaleLowerCase('ru').includes(query)
      || product.code.toLowerCase().includes(query)
      || visible.some(({ cell }) => matchesAddress(cell.address, query))
    return found ? [{ product, visible, quantity: visible.reduce((sum, item) => sum + item.quantity, 0) }] : []
  })
})
const selected = computed(() => rows.value.find(row => row.product.id === props.selectedId) ?? rows.value[0])
const allLocations = computed(() => selected.value ? locationsFor(selected.value.product.id) : [])
const highlighted = computed(() => allLocations.value.map(({ cell }) => cell.id))

function clearFilters() {
  search.value = ''
  zone.value = ''
  input.value?.focus()
}

function focusSearch(event: KeyboardEvent) {
  if (event.key !== '/' || event.altKey || event.ctrlKey || event.metaKey) return
  if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"]')) return
  event.preventDefault()
  input.value?.focus()
}
onMounted(() => window.addEventListener('keydown', focusSearch))
onUnmounted(() => window.removeEventListener('keydown', focusSearch))
</script>

<template>
  <div class="page-heading">
    <h1>Товары и остатки</h1>
    <button class="btn btn-primary" @click="emit('map')"><DeskIcon name="map" />Открыть карту</button>
  </div>

  <div class="inventory-stats" aria-label="Сводка по всему складу">
    <div class="stat"><span>Товарные позиции</span><strong>{{ products.length }}</strong></div>
    <div class="stat"><span>На складе</span><strong>{{ number(totalQuantity) }} <small>шт.</small></strong></div>
    <div class="stat stock-use">
      <span>Занято ячеек</span>
      <div class="stat-line">
        <strong>{{ occupiedCells.size }} <small>из {{ cells.length }}</small></strong>
        <div class="occupancy-ticks" aria-hidden="true">
          <i v-for="cell in cells" :key="cell.id" :class="{ filled: occupiedCells.has(cell.id) }" />
        </div>
      </div>
    </div>
  </div>

  <div class="split-view">
    <section class="surface register" aria-label="Список товаров">
      <div class="section-title"><h2>Номенклатура</h2><span class="counter" aria-live="polite">{{ rows.length }}</span></div>
      <div class="filters">
        <label class="search-field">
          <DeskIcon name="search" />
          <input ref="input" v-model="search" type="search" aria-label="Поиск по названию, коду или адресу" placeholder="Название, код или адрес" aria-keyshortcuts="/" @keydown.esc="search = ''" />
          <kbd aria-hidden="true">/</kbd>
        </label>
        <select v-model="zone" class="select-field" aria-label="Фильтр по зоне">
          <option value="">Все зоны</option>
          <option v-for="item in zones" :key="item" :value="item">Зона {{ item }}</option>
        </select>
      </div>
      <div class="table-wrap">
        <table class="inventory-table">
          <thead><tr><th>Товар</th><th>Ячейки</th><th class="numeric">{{ zone ? 'В зоне, шт.' : 'Остаток, шт.' }}</th></tr></thead>
          <tbody>
            <tr v-for="row in rows" :key="row.product.id" :class="{ selected: selected?.product.id === row.product.id }"
                @click="emit('select', row.product.id)">
              <td>
                <button class="row-button" :aria-pressed="selected?.product.id === row.product.id" @click.stop="emit('select', row.product.id)">
                  <span>{{ row.product.name }}</span><small class="mono">{{ row.product.code }}</small>
                </button>
              </td>
              <td>
                <div v-if="row.visible.length" class="addresses">
                  <button v-for="{ cell, quantity } in row.visible" :key="cell.id" class="address" type="button"
                          :title="cell.address + ' · ' + number(quantity) + ' шт.'"
                          :aria-label="'Открыть ячейку ' + cell.address + ' на карте, ' + row.product.name + ', ' + number(quantity) + ' шт.'"
                          @click.stop="emit('select', row.product.id); emit('map', cell.id, row.product.id)">
                    {{ cell.address }}
                  </button>
                </div>
                <span v-else class="muted">—</span>
              </td>
              <td class="numeric amount" :class="{ muted: row.quantity === 0 }">{{ number(row.quantity) }}</td>
            </tr>
            <tr v-if="!rows.length"><td colspan="3" class="empty-message">
              <strong>{{ products.length ? 'Товаров по запросу нет' : 'На складе пока нет товаров' }}</strong>
              <button v-if="search || zone" class="text-button" @click="clearFilters">Сбросить фильтры</button>
            </td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <aside v-if="selected" class="surface inspector" aria-label="Карточка выбранного товара">
      <div class="drawing-block">
        <div class="drawing-title"><DeskIcon name="warehouse" /><span>Размещение по зонам</span></div>
        <RackDrawing :highlighted="highlighted" />
        <div class="drawing-key"><i></i>Ячейки выбранного товара</div>
      </div>
      <div class="inspector-body">
        <span class="item-code mono">{{ selected.product.code }}</span>
        <h2>{{ selected.product.name }}</h2>
        <div class="detail-total"><span>Всего на складе</span><strong>{{ number(allLocations.reduce((sum, item) => sum + item.quantity, 0)) }} <small>шт.</small></strong></div>
        <h3>Адреса хранения</h3>
        <button v-for="{ cell, quantity } in allLocations" :key="cell.id" class="location-link"
                :aria-label="'Открыть на карте ' + cell.address" @click="emit('map', cell.id, selected.product.id)">
          <span class="address">{{ cell.address }}</span><span class="location-qty">{{ number(quantity) }} шт.</span><DeskIcon name="arrow" />
        </button>
        <p v-if="!allLocations.length" class="quiet-note">В ячейках нет остатков этой позиции.</p>
      </div>
    </aside>
  </div>
</template>
