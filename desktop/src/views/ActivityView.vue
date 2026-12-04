<script setup lang="ts">
import { computed, ref } from 'vue'
import DeskIcon from '../components/DeskIcon.vue'
import { getCell, getProduct, number, openTasks, operationNames, tasks, type Task } from '../warehouse'

const props = defineProps<{ journal: boolean }>()
const emit = defineEmits<{ map: [cellId: number]; product: [id: number] }>()
const filter = ref<'all' | Task['status']>('all')
const statusNames = { pending: 'Открыто', completed: 'Выполнено' }
const statusFilters = [
  { id: 'all', title: 'Все', count: tasks.length },
  { id: 'pending', title: 'Открытые', count: openTasks },
  { id: 'completed', title: 'Выполненные', count: tasks.length - openTasks }
] as const
const rows = computed(() => tasks.filter(task => props.journal ? task.completed_at !== null : filter.value === 'all' || task.status === filter.value))
const time = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' })
const day = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short' })
</script>

<template>
  <div class="page-heading"><h1>{{ journal ? 'Журнал операций' : 'Задания кладовщику' }}</h1></div>
  <section class="surface activity-surface">
    <div v-if="!journal" class="tab-strip" role="group" aria-label="Статус задания">
      <button v-for="option in statusFilters" :key="option.id" :aria-pressed="filter === option.id" @click="filter = option.id">
        {{ option.title }} <span>{{ option.count }}</span>
      </button>
    </div>
    <div v-else class="section-title"><h2>Подтверждения</h2><span class="counter">{{ rows.length }}</span></div>
    <div class="table-wrap">
      <table class="activity-table">
        <thead><tr><th>{{ journal ? 'Время, МСК' : 'Задание' }}</th><th>Операция и товар</th><th>Адреса</th><th class="numeric">{{ journal ? 'Факт, шт.' : 'План, шт.' }}</th><th v-if="!journal">Статус</th></tr></thead>
        <tbody>
          <tr v-for="task in rows" :key="task.id">
            <td><template v-if="journal && task.completed_at"><strong class="time mono">{{ time.format(new Date(task.completed_at)) }}</strong><small class="subline">{{ day.format(new Date(task.completed_at)) }}</small></template><span v-else class="item-code mono">№ {{ String(task.id).padStart(3, '0') }}</span></td>
            <td><div class="operation-cell"><span class="op-icon" :class="'op-' + task.type"><DeskIcon :name="task.type" /></span>
              <span><strong>{{ operationNames[task.type] }}</strong><button class="inline-link" @click="emit('product', task.product_id)">{{ getProduct(task.product_id).name }}</button></span>
            </div></td>
            <td><div class="route"><button v-if="task.from_cell_id" class="address" :aria-label="'Исходная ячейка ' + getCell(task.from_cell_id).address" @click="emit('map', task.from_cell_id)">{{ getCell(task.from_cell_id).address }}</button><DeskIcon v-if="task.from_cell_id && task.to_cell_id" name="arrow" /><button v-if="task.to_cell_id" class="address" :aria-label="'Целевая ячейка ' + getCell(task.to_cell_id).address" @click="emit('map', task.to_cell_id)">{{ getCell(task.to_cell_id).address }}</button></div></td>
            <td class="numeric amount">{{ number(journal && task.status === 'completed' ? task.actual_quantity : task.planned_quantity) }}</td>
            <td v-if="!journal"><span class="task-status" :class="task.status"><DeskIcon :name="task.status === 'completed' ? 'check' : 'clock'" />{{ statusNames[task.status] }}</span></td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
