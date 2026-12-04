<script setup lang="ts">
import { computed, ref } from 'vue'

type Page = 'products' | 'tasks' | 'warehouse' | 'operations'

interface Section {
  id: Page
  label: string
  title: string
  description: string
  icon: string
  columns?: string[]
  emptyTitle: string
  emptyText: string
}

const sections: Section[] = [
  { id: 'products', label: 'Товары', title: 'Товары и остатки', description: 'Поиск товаров, актуальные остатки и адреса хранения.', icon: 'M4 7l8-4 8 4v10l-8 4-8-4V7Zm0 0 8 4 8-4m-8 4v10M8 5l8 4', columns: ['Наименование', 'Код товара', 'Остаток', 'Адреса хранения'], emptyTitle: 'Нет загруженных товаров', emptyText: 'Здесь появятся товары и остатки после подключения данных.' },
  { id: 'tasks', label: 'Задания', title: 'Задания кладовщику', description: 'Размещение, перемещение и отбор товаров.', icon: 'M9 4h6l1 3h4v14H4V7h4l1-3Zm0 3h6m-7 5 2 2 4-4m-6 8h8', columns: ['Тип операции', 'Товар', 'Адрес', 'Количество', 'Статус'], emptyTitle: 'Нет заданий', emptyText: 'Созданные оператором задания и их статусы будут отображаться здесь.' },
  { id: 'warehouse', label: 'Карта склада', title: 'Карта склада', description: 'Адресное хранение и визуальная загрузка ячеек.', icon: 'M3 5h7v6H3V5Zm11 0h7v6h-7V5ZM3 15h7v4H3v-4Zm11 0h7v4h-7v-4Z', emptyTitle: 'Карта пока не загружена', emptyText: 'Здесь будет интерактивная схема складских зон и ячеек.' },
  { id: 'operations', label: 'Журнал', title: 'Журнал операций', description: 'История подтверждённых складских операций.', icon: 'M4 4h16v16H4V4Zm4 5h8m-8 4h8m-8 4h5', columns: ['Время', 'Операция', 'Товар', 'Адреса', 'Количество'], emptyTitle: 'Журнал пока пуст', emptyText: 'Подтверждённые операции кладовщика будут отображаться в журнале.' }
]

const activePage = ref<Page>('products')
const currentPage = computed(() => sections.find(section => section.id === activePage.value)!)
</script>

<template>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3 8 12 3l9 5v9l-9 5-9-5V8Zm0 0 9 5 9-5m-9 5v9M7.5 5.5l9 5"/></svg>
        </div>
        <div><strong>Smart Warehouse</strong><span>Рабочее место оператора</span></div>
      </div>
      <div class="section-label">УПРАВЛЕНИЕ СКЛАДОМ</div>
      <nav aria-label="Разделы приложения">
        <button v-for="section in sections" :key="section.id" type="button"
          :class="{ active: activePage === section.id }"
          :aria-current="activePage === section.id ? 'page' : undefined"
          @click="activePage = section.id">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="section.icon"/></svg>
          {{ section.label }}
        </button>
      </nav>
      <footer class="sidebar-footer">
        <div class="project"><span class="project-dot"></span><div><strong>Hack iN Home 2026</strong><small>Smart Warehouse</small></div></div>
        <small>Версия разработки 0.1</small>
      </footer>
    </aside>

    <div class="workspace">
      <header class="topbar">
        <div class="breadcrumb">Склад <span>/</span> <strong>{{ currentPage.label }}</strong></div>
        <div class="topbar-right">
          <span class="connection" title="Интеграция с API ещё не выполнена"><i></i>Режим разработки</span>
          <span class="avatar" aria-label="Оператор">О</span>
        </div>
      </header>
      <main class="main-content" :aria-label="currentPage.title">
        <div class="page-heading">
          <div class="eyebrow">SMART WAREHOUSE / WMS</div>
          <h1>{{ currentPage.title }}</h1>
          <p>{{ currentPage.description }}</p>
        </div>
        <section class="panel" :aria-label="currentPage.label">
          <header class="panel-header">
            <div><h2>{{ currentPage.label }}</h2><p>Единый складской учёт</p></div>
            <span class="badge">Ожидает подключения</span>
          </header>
          <div v-if="currentPage.columns" class="table-scroll">
            <table>
              <thead><tr><th v-for="column in currentPage.columns" :key="column" scope="col">{{ column }}</th></tr></thead>
              <tbody><tr><td :colspan="currentPage.columns.length">
                <div class="empty-state">
                  <div class="empty-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path :d="currentPage.icon"/></svg></div>
                  <h3>{{ currentPage.emptyTitle }}</h3><p>{{ currentPage.emptyText }}</p>
                </div>
              </td></tr></tbody>
            </table>
          </div>
          <div v-else class="map-preview">
            <div class="legend"><span><i></i>Пустая ячейка</span><span><i class="occupied"></i>Занятая ячейка</span></div>
            <div class="empty-state">
              <div class="empty-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path :d="currentPage.icon"/></svg></div>
              <h3>{{ currentPage.emptyTitle }}</h3><p>{{ currentPage.emptyText }}</p>
            </div>
          </div>
        </section>
        <footer class="workspace-footer"><span>Адресное хранение и управление складом</span><span>Рабочий прототип</span></footer>
      </main>
    </div>
  </div>
</template>

<style>
:root { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #182b25; background: #f4f6f4; font-synthesis: none; }
* { box-sizing: border-box; }
body { margin: 0; min-width: 640px; }
button { font: inherit; }
button:focus-visible { outline: 3px solid #9dd9a8; outline-offset: 3px; }
.app-shell { display: flex; min-height: 100vh; }
.sidebar { position: sticky; top: 0; height: 100vh; min-height: 420px; flex: 0 0 250px; display: flex; flex-direction: column; padding: 28px 17px 20px; background: #132f28; color: #d8e6df; }
.brand { display: flex; align-items: center; gap: 10px; padding: 0 5px 44px; }
.brand-mark { flex: 0 0 40px; display: grid; place-items: center; height: 40px; color: #192f25; background: #c8ebaa; border-radius: 11px; }
.brand-mark svg { width: 25px; height: 25px; }
.brand strong, .brand span, .project strong, .project small { display: block; }
.brand strong { font-size: 14px; color: white; letter-spacing: -.2px; }
.brand span { margin-top: 5px; color: #a3b9ae; font-size: 11px; }
.section-label { padding: 0 11px 12px; color: #92aca0; font-size: 10px; font-weight: 700; letter-spacing: 1.1px; }
nav { display: grid; gap: 5px; }
nav button { display: flex; align-items: center; gap: 12px; width: 100%; padding: 13px 12px; border: 0; border-radius: 8px; text-align: left; background: transparent; color: #c1d5ca; font-size: 14px; cursor: pointer; transition: background .16s, color .16s; }
nav button svg { width: 20px; height: 20px; flex-shrink: 0; }
nav button:hover { background: #24463a; color: white; }
nav button.active, nav button.active:hover { background: #d4edb9; color: #183428; font-weight: 700; }
.sidebar-footer { margin-top: auto; padding: 18px 6px 0; color: #8fa99d; }
.project { display: flex; gap: 10px; align-items: center; border-top: 1px solid #355248; padding: 18px 0; }
.project-dot { width: 8px; height: 8px; border-radius: 50%; background: #c8ebaa; flex-shrink: 0; }
.project strong { font-size: 12px; color: #eef8f0; }
.project small { margin-top: 4px; }
.sidebar-footer small { font-size: 11px; }
.workspace { min-width: 0; flex: 1; }
.topbar { min-height: 65px; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 0 33px; background: #fff; border-bottom: 1px solid #e3e9e3; }
.breadcrumb, .topbar-right { display: flex; align-items: center; gap: 12px; font-size: 13px; color: #6e8175; }
.breadcrumb strong { color: #263d30; }
.breadcrumb span { color: #bcc8c0; }
.connection { display: flex; align-items: center; gap: 7px; font-size: 12px; color: #6f6752; white-space: nowrap; }
.connection i { background: #e6a846; width: 7px; height: 7px; border-radius: 50%; }
.avatar { width: 33px; height: 33px; display: grid; place-items: center; border-radius: 50%; background: #e8efe9; color: #315c40; font-weight: 700; }
.main-content { padding: 35px 33px; max-width: 1500px; margin: auto; }
.page-heading { margin-bottom: 28px; }
.eyebrow { font-size: 10px; font-weight: 700; letter-spacing: 1.7px; color: #66816e; margin-bottom: 9px; }
.page-heading h1 { font-size: 30px; line-height: 1.2; letter-spacing: -.8px; margin: 0 0 9px; }
.page-heading p { margin: 0; font-size: 14px; color: #64766a; line-height: 1.5; }
.panel { background: #fff; border: 1px solid #e0e8e1; border-radius: 12px; box-shadow: 0 4px 16px #203d2906; overflow: hidden; }
.panel-header { display: flex; justify-content: space-between; gap: 16px; align-items: center; padding: 21px 23px; }
.panel-header h2 { margin: 0 0 5px; font-size: 17px; }
.panel-header p { font-size: 12px; color: #728479; margin: 0; }
.badge { background: #f1f4ef; border: 1px solid #e3e9e1; padding: 6px 9px; border-radius: 6px; color: #708075; white-space: nowrap; font-size: 11px; }
.table-scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; text-align: left; }
th { background: #f5f7f4; border-block: 1px solid #e4ebe3; color: #68796c; font-size: 12px; padding: 13px 23px; font-weight: 600; white-space: nowrap; }
td { padding: 0; }
.empty-state { display: flex; align-items: center; flex-direction: column; justify-content: center; min-height: 290px; text-align: center; padding: 32px 22px; }
.empty-icon { height: 56px; width: 56px; border-radius: 15px; display: grid; place-items: center; color: #547a5e; background: #ecf4eb; }
.empty-icon svg { width: 28px; height: 28px; }
.empty-state h3 { font-size: 16px; margin: 17px 0 7px; }
.empty-state p { max-width: 340px; color: #6b7d70; margin: 0; line-height: 1.6; font-size: 13px; }
.map-preview { margin: 0 23px 23px; border: 1px solid #e4ebe3; border-radius: 8px; padding: 16px; background: #f8faf7; }
.legend { display: flex; gap: 18px; font-size: 12px; color: #68796c; }
.legend span { display: flex; align-items: center; gap: 6px; }
.legend i { width: 15px; height: 15px; border-radius: 4px; background: #edf0eb; border: 1px solid #d5ddd4; }
.legend i.occupied { background: #cce8b4; border-color: #abcf91; }
.workspace-footer { display: flex; justify-content: space-between; gap: 10px; color: #829387; font-size: 11px; padding: 15px 1px; }
@media (max-width: 850px) {
  .sidebar { flex-basis: 190px; padding-inline: 12px; }
  .brand { gap: 7px; }
  .brand-mark { flex-basis: 33px; height: 33px; }
  .brand strong { font-size: 12px; }
  .brand span { font-size: 10px; }
  .main-content { padding: 26px 20px; }
  .topbar { padding-inline: 20px; }
  th { padding-inline: 13px; }
}
</style>
