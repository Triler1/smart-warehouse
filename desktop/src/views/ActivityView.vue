<script setup lang="ts">
import { computed, ref } from 'vue'
import DeskIcon from '../components/DeskIcon.vue'
import { getCell, getProduct, number, openTasks, operationNames, operations, tasks, type Task } from '../warehouse'

const props = defineProps<{ journal: boolean }>()
const emit = defineEmits<{ map: [cellId: number]; product: [id: number] }>()
const filter = ref<'all' | Task['status']>('all')
const statusNames = { pending: 'Открыто', completed: 'Выполнено' }
const statusFilters = computed(() => [
  { id: 'all', title: 'Все', count: tasks.value.length },
  { id: 'pending', title: 'Открытые', count: openTasks.value },
  { id: 'completed', title: 'Выполненные', count: tasks.value.length - openTasks.value }
] as const)
const rows = computed(() => props.journal
  ? operations.value.map(operation => ({ ...operation, quantity: operation.actual_quantity, status: 'completed' as const }))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || b.id - a.id)
  : tasks.value.filter(task => filter.value === 'all' || task.status === filter.value)
    .map(task => ({ ...task, quantity: task.planned_quantity })).sort((a, b) => b.id - a.id))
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
            <td><template v-if="journal"><strong class="time mono">{{ time.format(new Date(task.created_at)) }}</strong><small class="subline">{{ day.format(new Date(task.created_at)) }}</small></template><span v-else class="item-code mono">№ {{ String(task.id).padStart(3, '0') }}</span></td>
            <td><div class="operation-cell"><span class="op-icon" :class="'op-' + task.type"><DeskIcon :name="task.type" /></span>
              <span><strong>{{ operationNames[task.type] }}</strong><button v-if="getProduct(task.product_id)" class="inline-link" @click="emit('product', task.product_id)">{{ getProduct(task.product_id)?.name }}</button><small v-else class="subline">Товар № {{ task.product_id }}</small></span>
            </div></td>
            <td><div class="route"><template v-for="(id, index) in [task.from_cell_id, task.to_cell_id]" :key="index">
              <DeskIcon v-if="index === 1 && task.from_cell_id !== null && id !== null" name="arrow" />
              <button v-if="id !== null && getCell(id)" class="address" :aria-label="'Открыть ячейку ' + getCell(id)?.address" @click="emit('map', id)">{{ getCell(id)?.address }}</button>
              <small v-else-if="id !== null" class="mono muted">№ {{ id }}</small>
            </template></div></td>
            <td class="numeric amount">{{ number(task.quantity) }}</td>
            <td v-if="!journal"><span class="task-status" :class="task.status"><DeskIcon :name="task.status === 'completed' ? 'check' : 'clock'" />{{ statusNames[task.status] }}</span></td>
          </tr>
          <tr v-if="!rows.length"><td :colspan="journal ? 4 : 5" class="empty-message">{{ journal ? 'Подтверждённых операций пока нет' : 'Заданий с таким статусом нет' }}</td></tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
