import { useId } from 'react'
import type { EntityId, Warehouse } from '../warehouse'

export default function RackDrawing({ warehouse, highlighted }: { warehouse: Warehouse; highlighted: EntityId[] }) {
  const gridId = 'rack-' + useId()
  let offset = 27
  const racks = warehouse.zones.map(zone => {
    const zoneCells = warehouse.cells.filter(cell => cell.zone === zone)
    const columnCount = Math.min(5, new Set(zoneCells.map(cell => cell.slot)).size)
    const width = columnCount * 22.5
    const height = Math.ceil(zoneCells.length / columnCount) * 20
    const rack = { zone, width, height, offset, slots: zoneCells.map((cell, index) => ({
      id: cell.id, x: (index % columnCount) * 22.5, y: Math.floor(index / columnCount) * 20
    })) }
    offset += width + 59
    return rack
  })
  const width = Math.max(320, ...racks.map(rack => rack.offset + rack.width + 44))
  const top = Math.max(54, ...racks.map(rack => rack.width * .21 + 18))
  const height = Math.max(140, ...racks.map(rack => top + rack.height + 26))
  return (
    <svg className="rack-drawing" viewBox={'0 0 ' + width + ' ' + height} role="img" aria-label="Размещение по стеллажам склада">
      <defs><pattern id={gridId} width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".65" fill="#52716c"/></pattern></defs>
      <rect width={width} height={height} fill={'url(#' + gridId + ')'} opacity=".6"/>
      {racks.map(rack => (
        <g key={rack.zone} transform={'translate(' + rack.offset + ' ' + top + ')'}>
          <g transform="matrix(1 -.21 0 1 0 0)">
            <path d={'M0 0 15 -8h' + rack.width + 'L' + rack.width + ' 0z'} fill="#3b555e" stroke="#849fa8" strokeWidth="1"/>
            <path d={'m' + rack.width + ' 0 15-8v' + rack.height + 'l-15 8z'} fill="#274149" stroke="#849fa8" strokeWidth="1"/>
            {rack.slots.map(cell => (
              <g key={cell.id} transform={'translate(' + cell.x + ' ' + cell.y + ')'}>
                <rect width="22.5" height="20" fill="#1a2e34" stroke="#7c959d" strokeWidth=".85"/>
                {warehouse.occupiedCells.has(cell.id) && <g>
                  <path d="m3 8 4-3h13l-4 3z" fill={highlighted.includes(cell.id) ? '#FFE9B0' : '#6a8791'}/>
                  <path d="M3 8h13v10H3z" fill={highlighted.includes(cell.id) ? '#FFC247' : '#4e6871'}/>
                  <path d="m16 8 4-3v10l-4 3z" fill={highlighted.includes(cell.id) ? '#B98633' : '#3c545c'}/>
                </g>}
              </g>
            ))}
            <path d={'M0 ' + rack.height + 'v5 M' + rack.width + ' ' + rack.height + 'v5 M' + (rack.width + 15) + ' ' + (rack.height - 8) + 'v5'} stroke="#92a6ad" strokeWidth="2"/>
          </g>
          <text x={rack.width / 2} y={rack.height + 16} textAnchor="middle" fill="#beccd1" fontSize="9" letterSpacing="1.4" fontFamily="monospace">ЗОНА {rack.zone}</text>
        </g>
      ))}
    </svg>
  )
}
