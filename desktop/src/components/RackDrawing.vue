<script setup lang="ts">
import { computed, useId } from 'vue'
import { cells, occupiedCells, zones } from '../warehouse'

const props = defineProps<{ highlighted: number[] }>()
const gridId = useId()
const racks = computed(() => {
  let offset = 27
  return zones.value.map(zone => {
    const zoneCells = cells.value.filter(cell => cell.zone === zone)
    const rows = [...new Set(zoneCells.map(cell => cell.row))].sort((a, b) => a - b)
    const slots = [...new Set(zoneCells.map(cell => cell.slot))].sort((a, b) => a - b)
    const width = slots.length * 22.5
    const height = rows.length * 20
    const rack = {
      zone, width, height, offset,
      slots: zoneCells.map(cell => ({
        id: cell.id, x: slots.indexOf(cell.slot) * 22.5, y: rows.indexOf(cell.row) * 20
      }))
    }
    offset += width + 59
    return rack
  })
})
const width = computed(() => Math.max(320, ...racks.value.map(rack => rack.offset + rack.width + 44)))
const top = computed(() => Math.max(54, ...racks.value.map(rack => rack.width * .21 + 18)))
const height = computed(() => Math.max(140, ...racks.value.map(rack => top.value + rack.height + 26)))
</script>

<template>
  <svg class="rack-drawing" :viewBox="'0 0 ' + width + ' ' + height" role="img" aria-label="Размещение по стеллажам склада">
    <defs>
      <pattern :id="gridId" width="12" height="12" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r=".65" fill="#52716c" />
      </pattern>
    </defs>
    <rect :width="width" :height="height" :fill="'url(#' + gridId + ')'" opacity=".6" />
    <g v-for="rack in racks" :key="rack.zone" :transform="'translate(' + rack.offset + ' ' + top + ')'">
      <g transform="matrix(1 -.21 0 1 0 0)">
        <path :d="'M0 0 15 -8h' + rack.width + 'L' + rack.width + ' 0z'" fill="#3e5b52" stroke="#89a393" stroke-width="1" />
        <path :d="'m' + rack.width + ' 0 15-8v' + rack.height + 'l-15 8z'" fill="#29473f" stroke="#89a393" stroke-width="1" />
        <g v-for="cell in rack.slots" :key="cell.id"
           :transform="'translate(' + cell.x + ' ' + cell.y + ')'">
          <rect width="22.5" height="20" fill="#1b332e" stroke="#81988a" stroke-width=".85"/>
          <g v-if="occupiedCells.has(cell.id)">
            <path d="m3 8 4-3h13l-4 3z" :fill="props.highlighted.includes(cell.id) ? '#e8f3a7' : '#708b78'"/>
            <path d="M3 8h13v10H3z" :fill="props.highlighted.includes(cell.id) ? '#d2e77a' : '#526d5e'"/>
            <path d="m16 8 4-3v10l-4 3z" :fill="props.highlighted.includes(cell.id) ? '#a9c258' : '#3f5950'"/>
          </g>
        </g>
        <path :d="'M0 ' + rack.height + 'v5 M' + rack.width + ' ' + rack.height + 'v5 M' + (rack.width + 15) + ' ' + (rack.height - 8) + 'v5'" stroke="#96a99b" stroke-width="2" />
      </g>
      <text :x="rack.width / 2" :y="rack.height + 16" text-anchor="middle" fill="#c0cfc0" font-size="9" letter-spacing="1.4" font-family="monospace">ЗОНА {{ rack.zone }}</text>
    </g>
  </svg>
</template>
