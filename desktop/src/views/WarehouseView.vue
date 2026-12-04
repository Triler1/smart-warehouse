<script setup lang="ts">
import { computed, ref } from 'vue'
import DeskIcon from '../components/DeskIcon.vue'
import { cells, contentsOf, getCell, getProduct, locationsFor, number, occupiedCells, zones } from '../warehouse'

const props = defineProps<{ initialCell: number; initialProduct: number | null }>()
const emit = defineEmits<{ product: [id: number] }>()
const selectedId = ref(props.initialCell)
const filterProduct = ref(props.initialProduct)
const selectedCell = computed(() => getCell(selectedId.value) ?? cells.value[0])
const contents = computed(() => selectedCell.value ? contentsOf(selectedCell.value.id) : [])
const filteredProduct = computed(() => filterProduct.value !== null ? getProduct(filterProduct.value) : undefined)
const matches = computed(() => new Set(filteredProduct.value ? locationsFor(filteredProduct.value.id).map(item => item.cell.id) : []))
const groups = computed(() => zones.value.map(zone => {
  const slots = cells.value.filter(cell => cell.zone === zone)
  return { zone, slots, occupied: slots.filter(cell => occupiedCells.value.has(cell.id)).length }
}))
</script>

<template>
  <div class="page-heading"><h1>Карта склада</h1><span class="page-meta">Зоны: {{ zones.length }} <b>·</b> Ячейки: {{ cells.length }}</span></div>
  <div class="split-view map-layout">
    <section class="map-surface" aria-label="Схема склада">
      <div class="plan-toolbar">
        <div class="plan-key"><span><i class="free"></i>Свободна</span><span><i class="used"></i>Занята</span><span v-if="filteredProduct"><i class="found"></i>Товар</span></div>
        <button v-if="filteredProduct" class="filter-token" title="Снять подсветку товара" @click="filterProduct = null">
          {{ filteredProduct.code }}<DeskIcon name="close" />
        </button>
      </div>
      <p v-if="!groups.length" class="quiet-note">На складе пока нет ячеек.</p>
      <div v-for="group in groups" :key="group.zone" class="zone-block">
        <div class="zone-heading"><h2>Зона {{ group.zone }}</h2><span>{{ group.occupied }} из {{ group.slots.length }} занято</span></div>
        <div class="cell-grid">
          <button v-for="cell in group.slots" :key="cell.id" class="cell"
                  :class="{ occupied: occupiedCells.has(cell.id), match: matches.has(cell.id), chosen: selectedCell?.id === cell.id }"
                  :aria-pressed="selectedCell?.id === cell.id" @click="selectedId = cell.id">
            <strong class="mono">{{ cell.address }}</strong>
            <span>{{ occupiedCells.has(cell.id) ? number(contentsOf(cell.id).reduce((sum, item) => sum + item.quantity, 0)) + ' шт.' : 'Пусто' }}</span>
          </button>
        </div>
      </div>
    </section>
    <aside v-if="selectedCell" class="surface inspector cell-inspector" aria-label="Содержимое ячейки">
      <div class="cell-plate">
        <span><DeskIcon name="pin" />Адрес хранения</span>
        <strong class="mono">{{ selectedCell.address }}</strong>
        <small>Зона {{ selectedCell.zone }} / ряд {{ selectedCell.row }} / место {{ selectedCell.slot }}</small>
      </div>
      <div class="inspector-body">
        <h2>Содержимое ячейки</h2>
        <p v-if="!contents.length" class="quiet-note">Ячейка свободна.</p>
        <button v-for="item in contents" :key="item.product.id" class="cell-product" @click="emit('product', item.product.id)">
          <span><strong>{{ item.product.name }}</strong><small class="item-code mono">{{ item.product.code }}</small></span>
          <b>{{ number(item.quantity) }} шт.</b><DeskIcon name="arrow" />
        </button>
      </div>
    </aside>
  </div>
</template>
