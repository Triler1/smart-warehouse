import type { Cell } from './warehouse'

export type Point3 = readonly [number, number, number]
export type Point2 = readonly [number, number]
export interface SceneCell { cell: Cell; x: number; y: number; z: number }
export interface SceneZone { zone: string; x0: number; x1: number; z0: number; z1: number }
export const cellSize = { x: 1.12, y: .92, z: 1.04 }

// Addresses provide logical positions, not the physical measurements of the warehouse.
// Long aisles wrap into runs of ten racks to keep the schematic readable.
export function layoutWarehouse(cells: Cell[]) {
  const blocks: SceneCell[] = []
  const zones: SceneZone[] = []
  let nextZ = 0
  for (const zone of new Set(cells.map(cell => cell.zone))) {
    const zoneCells = cells.filter(cell => cell.zone === zone)
    const startZ = nextZ
    let width = 0
    for (const row of [...new Set(zoneCells.map(cell => cell.row))].sort((a, b) => a - b)) {
      const rowCells = zoneCells.filter(cell => cell.row === row)
      const slots = [...new Set(rowCells.map(cell => cell.slot))].sort((a, b) => a - b)
      for (let offset = 0; offset < slots.length; offset += 10) {
        const run = slots.slice(offset, offset + 10)
        width = Math.max(width, run.length * 1.38)
        run.forEach((slot, index) => {
          const rack = rowCells.filter(cell => cell.slot === slot)
            .sort((a, b) => (a.level ?? 1) - (b.level ?? 1) || a.address.localeCompare(b.address))
          rack.forEach((cell, levelIndex) => {
            blocks.push({ cell, x: .36 + index * 1.38, y: .12 + levelIndex * 1.13, z: nextZ + .36 })
          })
        })
        nextZ += 2.35
      }
    }
    zones.push({ zone, x0: -.2, x1: width + .35, z0: startZ, z1: nextZ - .75 })
    nextZ += .9
  }
  return { blocks, zones }
}

export function createProjection(yaw: number, pitch: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const cp = Math.cos(pitch), sp = Math.sin(pitch)
  return {
    project: ([x, y, z]: Point3): Point2 => [x * c - z * s, (x * s + z * c) * sp - y * cp],
    depth: ([x, y, z]: Point3) => (x * s + z * c) * cp + y * sp,
    xSide: s >= 0 ? 1 : -1,
    zSide: c >= 0 ? 1 : -1
  }
}

export function blockFaces(block: SceneCell, xSide: number, zSide: number) {
  const { x, y, z } = block
  const x1 = x + cellSize.x, y1 = y + cellSize.y, z1 = z + cellSize.z
  const sideX = xSide > 0 ? x1 : x
  const sideZ = zSide > 0 ? z1 : z
  const top: Point3[] = [[x, y1, z], [x1, y1, z], [x1, y1, z1], [x, y1, z1]]
  const side: Point3[] = [[sideX, y, z], [sideX, y, z1], [sideX, y1, z1], [sideX, y1, z]]
  const front: Point3[] = [[x, y, sideZ], [x1, y, sideZ], [x1, y1, sideZ], [x, y1, sideZ]]
  return { top, side, front, center: [x + cellSize.x / 2, y1, z + cellSize.z / 2] as Point3 }
}
