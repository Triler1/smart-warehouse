<script setup lang="ts">
import { useId } from 'vue'
import { cells, occupiedCells, zones } from '../warehouse'

const props = defineProps<{ highlighted: number[] }>()
const gridId = useId()
</script>

<template>
  <svg class="rack-drawing" viewBox="0 0 320 140" role="img" aria-label="Размещение по стеллажам двух зон">
    <defs>
      <pattern :id="gridId" width="12" height="12" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r=".65" fill="#52716c" />
      </pattern>
    </defs>
    <rect width="320" height="140" :fill="'url(#' + gridId + ')'" opacity=".6" />
    <g v-for="(zone, index) in zones" :key="zone" :transform="'translate(' + (27 + index * 149) + ' 54)'">
      <g transform="matrix(1 -.21 0 1 0 0)">
        <path d="M0 0 15 -8h90L90 0z" fill="#3e5b52" stroke="#89a393" stroke-width="1" />
        <path d="m90 0 15-8v61l-15 8z" fill="#29473f" stroke="#89a393" stroke-width="1" />
        <g v-for="cell in cells.filter(item => item.zone === zone)" :key="cell.id"
           :transform="'translate(' + (cell.slot - 1) * 22.5 + ' ' + (cell.row - 1) * 20 + ')'">
          <rect width="22.5" height="20" fill="#1b332e" stroke="#81988a" stroke-width=".85"/>
          <g v-if="occupiedCells.has(cell.id)">
            <path d="m3 8 4-3h13l-4 3z" :fill="props.highlighted.includes(cell.id) ? '#e8f3a7' : '#708b78'"/>
            <path d="M3 8h13v10H3z" :fill="props.highlighted.includes(cell.id) ? '#d2e77a' : '#526d5e'"/>
            <path d="m16 8 4-3v10l-4 3z" :fill="props.highlighted.includes(cell.id) ? '#a9c258' : '#3f5950'"/>
          </g>
        </g>
        <path d="M0 61v5m90-5v5m15-13v5" stroke="#96a99b" stroke-width="2" />
      </g>
      <text x="47" y="76" text-anchor="middle" fill="#c0cfc0" font-size="9" letter-spacing="1.4" font-family="monospace">ЗОНА {{ zone }}</text>
    </g>
  </svg>
</template>
