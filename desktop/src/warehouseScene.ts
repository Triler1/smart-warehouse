import type { Cell } from './warehouse'

export type Point3 = readonly [number, number, number]
export type Point2 = readonly [number, number]
export interface SceneCell { cell: Cell; x: number; y: number; z: number }
export interface SceneZone { zone: string; x0: number; x1: number; z0: number; z1: number }
export const cellSize = { x: 1.12, y: .92, z: 1.04 }
export interface RackPart { x: number; y: number; z: number; width: number; height: number; depth: number; kind: 'steel' | 'shelf' | 'cargo' }
export const maxCargoBoxes = 6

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
    zones.push({ zone, x0: -.2, x1: width + .35, z0: startZ, z1: nextZ - .15 })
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
  return cuboidFaces({ ...block, width: cellSize.x, height: cellSize.y, depth: cellSize.z }, xSide, zSide)
}

export function cuboidFaces(part: Pick<RackPart, 'x' | 'y' | 'z' | 'width' | 'height' | 'depth'>, xSide: number, zSide: number) {
  const { x, y, z, width, height, depth } = part
  const x1 = x + width, y1 = y + height, z1 = z + depth
  const sideX = xSide > 0 ? x1 : x
  const sideZ = zSide > 0 ? z1 : z
  const top: Point3[] = [[x, y1, z], [x1, y1, z], [x1, y1, z1], [x, y1, z1]]
  const side: Point3[] = [[sideX, y, z], [sideX, y, z1], [sideX, y1, z1], [sideX, y1, z]]
  const front: Point3[] = [[x, y, sideZ], [x1, y, sideZ], [x1, y1, sideZ], [x, y1, sideZ]]
  return { top, side, front, center: [x + width / 2, y1, z + depth / 2] as Point3 }
}

// The boxes are a visual inventory indicator, not a count of physical packages.
export function cargoBoxCount(quantity: number, capacity?: number) {
  if (quantity <= 0) return 0
  const count = typeof capacity === 'number' && Number.isFinite(capacity) && capacity > 0
    ? Math.ceil(quantity / capacity * maxCargoBoxes)
    : Math.ceil(quantity / 10)
  return Math.max(1, Math.min(maxCargoBoxes, count))
}

export function rackParts(block: SceneCell, quantity: number): RackPart[] {
  const parts: RackPart[] = []
  const { x, y, z } = block
  const { x: w, y: h, z: d } = cellSize
  const rail = .07
  const add = (dx: number, dy: number, dz: number, width: number, height: number, depth: number, kind: RackPart['kind']) =>
    parts.push({ x: x + dx, y: y + dy, z: z + dz, width, height, depth, kind })
  add(0, 0, 0, w, .09, d, 'shelf')
  for (const dx of [0, w - rail]) {
    for (const dz of [0, d - rail]) add(dx, 0, dz, rail, h, rail, 'steel')
    add(dx, h - rail, rail, rail, rail, d - 2 * rail, 'steel')
  }
  for (const dz of [0, d - rail]) add(rail, h - rail, dz, w - 2 * rail, rail, rail, 'steel')
  const count = cargoBoxCount(quantity, block.cell.capacity)
  for (let index = 0; index < count; index++) {
    // Pack the row facing the aisle first; no package overlaps a frame or another package.
    const dx = .13 + index % 3 * .29
    const dz = .56 - Math.floor(index / 3) * .42
    add(dx, .09, dz, .26, .34 + (index % 2) * .08, .35, 'cargo')
  }
  return parts
}

// The left corridor is outside all rack footprints. The cross aisle lies
// just past the target rack, so the route never goes through another cell.
export function routeToCell(block: SceneCell, zones: SceneZone[]): Point3[] {
  if (!zones.length) return []
  const y = .015
  const corridorX = Math.min(...zones.map(zone => zone.x0)) - .65
  const entryZ = Math.min(...zones.map(zone => zone.z0)) - .6
  const aisleZ = block.z + cellSize.z + .42
  const targetX = block.x + cellSize.x / 2
  return [[corridorX, y, entryZ], [corridorX, y, aisleZ], [targetX, y, aisleZ], [targetX, y, block.z + cellSize.z + .13]]
}
