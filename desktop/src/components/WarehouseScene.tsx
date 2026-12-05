import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { blockFaces, cellSize, createProjection, layoutWarehouse, type Point3 } from '../warehouseScene'
import { number, type EntityId, type Warehouse } from '../warehouse'

interface Props {
  warehouse: Warehouse
  selectedId?: EntityId
  matches: Set<EntityId>
  onSelect: (id: EntityId) => void
}

const initialCamera = { yaw: -.42, pitch: .95, zoom: 1, offsetX: 0, offsetY: 0 }
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const WIDTH = 880, HEIGHT = 530

export default function WarehouseScene({ warehouse, selectedId, matches, onSelect }: Props) {
  const [camera, setCamera] = useState(initialCamera)
  const [hoveredId, setHoveredId] = useState<EntityId | null>(null)
  const [dragging, setDragging] = useState(false)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ pointerId: number; x: number; y: number; camera: typeof initialCamera; cell?: EntityId; moved: boolean; pan: boolean } | null>(null)
  const { blocks, zones } = useMemo(() => layoutWarehouse(warehouse.cells), [warehouse.cells])
  const quantities = useMemo(() => {
    const totals = new Map<EntityId, number>()
    warehouse.stocks.forEach(stock => totals.set(stock.cell_id, (totals.get(stock.cell_id) ?? 0) + stock.quantity))
    return totals
  }, [warehouse.stocks])
  const projection = createProjection(camera.yaw, camera.pitch)
  const ground = zones.flatMap(zone => [[zone.x0, 0, zone.z0], [zone.x1, 0, zone.z0], [zone.x0, 0, zone.z1], [zone.x1, 0, zone.z1]] as Point3[])
  const geometry = ground.concat(blocks.flatMap(block => {
    const faces = blockFaces(block, projection.xSide, projection.zSide)
    return [...faces.top, ...faces.side, ...faces.front]
  })).map(projection.project)
  const xs = geometry.map(point => point[0]), ys = geometry.map(point => point[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  const fit = geometry.length ? Math.min((WIDTH - 112) / Math.max(1, maxX - minX), (HEIGHT - 100) / Math.max(1, maxY - minY)) : 1
  const scale = fit * camera.zoom
  function screen(point: Point3) {
    const [x, y] = projection.project(point)
    return [WIDTH / 2 + (x - (minX + maxX) / 2) * scale + camera.offsetX, HEIGHT / 2 + (y - (minY + maxY) / 2) * scale + camera.offsetY]
  }
  const polygon = (points: Point3[]) => points.map(point => screen(point).join(',')).join(' ')
  const ordered = [...blocks].sort((a, b) => projection.depth([a.x + cellSize.x / 2, a.y + cellSize.y / 2, a.z + cellSize.z / 2])
    - projection.depth([b.x + cellSize.x / 2, b.y + cellSize.y / 2, b.z + cellSize.z / 2]))
  const zoom = (factor: number) => setCamera(previous => ({ ...previous, zoom: clamp(previous.zoom * factor, .65, 2.7) }))
  useEffect(() => {
    const element = svg.current
    if (!element) return
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      setCamera(previous => ({ ...previous, zoom: clamp(previous.zoom * Math.exp(-event.deltaY * .0015), .65, 2.7) }))
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [])

  function pointerDown(event: PointerEvent<SVGSVGElement>) {
    if ((event.button !== 0 && event.button !== 1) || drag.current) return
    const target = (event.target as Element).closest('[data-scene-cell]')
    const index = target ? Number(target.getAttribute('data-scene-cell')) : -1
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, camera, cell: blocks[index]?.cell.id, moved: false, pan: event.shiftKey || event.button === 1 }
    if (event.button === 1) event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function pointerMove(event: PointerEvent<SVGSVGElement>) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    const dx = event.clientX - current.x, dy = event.clientY - current.y
    if (!current.moved && Math.hypot(dx, dy) < 5) return
    current.moved = true
    setDragging(true)
    setHoveredId(null)
    if (current.pan) {
      const bounds = event.currentTarget.getBoundingClientRect()
      const ratio = Math.min(bounds.width / WIDTH, bounds.height / HEIGHT) || 1
      setCamera(previous => ({ ...previous, offsetX: clamp(current.camera.offsetX + dx / ratio, -WIDTH, WIDTH), offsetY: clamp(current.camera.offsetY + dy / ratio, -HEIGHT, HEIGHT) }))
    } else {
      setCamera(previous => ({ ...previous, yaw: current.camera.yaw + dx * .008, pitch: clamp(current.camera.pitch + dy * .007, .4, 1.42) }))
    }
  }
  function pointerEnd(event: PointerEvent<SVGSVGElement>, cancelled = false) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    drag.current = null
    setDragging(false)
    if (!cancelled && !current.pan && !current.moved && current.cell !== undefined) onSelect(current.cell)
  }
  const activeCell = warehouse.getCell(hoveredId ?? selectedId ?? '')
  const rotate = (amount: number) => setCamera(previous => ({ ...previous, yaw: previous.yaw + amount }))

  return <div className="warehouse-scene">
    <div className="scene-toolbar">
      <div className="scene-view-label"><span className="scene-live-dot"/>Пространственная схема <small>· {blocks.length} ячеек</small></div>
      <div className="scene-controls" role="group" aria-label="Управление 3D-картой">
        <button type="button" title="Повернуть влево" aria-label="Повернуть влево" onClick={() => rotate(-Math.PI / 8)}>↶</button>
        <button type="button" title="Повернуть вправо" aria-label="Повернуть вправо" onClick={() => rotate(Math.PI / 8)}>↷</button>
        <button type="button" aria-label="Уменьшить масштаб" disabled={camera.zoom <= .65} onClick={() => zoom(1 / 1.2)}>−</button>
        <span className="scene-scale">{Math.round(camera.zoom * 100)}%</span>
        <button type="button" aria-label="Увеличить масштаб" disabled={camera.zoom >= 2.7} onClick={() => zoom(1.2)}>+</button>
        <button type="button" className="scene-reset" onClick={() => setCamera(initialCamera)}>Сброс</button>
      </div>
    </div>
    <svg ref={svg} className={'scene-viewport' + (dragging ? ' dragging' : '')} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="group" aria-label="Интерактивная трёхмерная модель склада"
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={event => pointerEnd(event)}
      onPointerCancel={event => pointerEnd(event, true)} onLostPointerCapture={event => pointerEnd(event, true)}
      onPointerLeave={() => setHoveredId(null)}>
      {/* Draw zone floors before depth-sorted rack faces. */}
      {zones.map(zone => {
        const label = screen([zone.x0, 0, (zone.z0 + zone.z1) / 2])
        return <g key={zone.zone} className="scene-zone">
          <polygon points={polygon([[zone.x0, 0, zone.z0], [zone.x1, 0, zone.z0], [zone.x1, 0, zone.z1], [zone.x0, 0, zone.z1]])}/>
          <text x={label[0]} y={label[1]} textAnchor="middle" dominantBaseline="middle">ЗОНА {zone.zone}</text>
        </g>
      })}
      {ordered.map(block => {
        const { cell } = block
        const faces = blockFaces(block, projection.xSide, projection.zSide)
        const label = screen(faces.center)
        const qty = quantities.get(cell.id) ?? 0
        const selected = cell.id === selectedId
        const matched = matches.has(cell.id)
        const addressSize = clamp(scale * .19, 9, 15)
        const description = `${cell.address} · ${qty ? number(qty) + ' ед.' : 'Пусто'}${cell.capacity ? ' из ' + number(cell.capacity) + ' ед.' : ''}`
        return <g key={cell.id} data-scene-cell={blocks.indexOf(block)} role="button" tabIndex={0} aria-label={description} aria-pressed={selected}
          className={['scene-cell', qty > 0 ? 'occupied' : 'free', matched && 'match', selected && 'chosen'].filter(Boolean).join(' ')}
          onPointerEnter={() => { if (!drag.current) setHoveredId(cell.id) }} onPointerLeave={() => setHoveredId(null)}
          onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(cell.id) } }}
          onClick={event => { if (event.detail === 0) onSelect(cell.id) }}>
          <title>{description}</title>
          <polygon className="scene-side" points={polygon(faces.side)}/>
          <polygon className="scene-front" points={polygon(faces.front)}/>
          <polygon className="scene-top" points={polygon(faces.top)}/>
          {scale >= 28 && <text className="scene-address" x={label[0]} y={label[1]} fontSize={addressSize} textAnchor="middle" dominantBaseline="middle">{cell.address}</text>}
        </g>
      })}
    </svg>
    <div className="scene-bottom">
      <span>Перетащите для вращения · Shift + перетаскивание — сдвиг · прокрутка — масштаб</span>
      {activeCell && <strong className="mono">{activeCell.address} · {number(quantities.get(activeCell.id) ?? 0)} ед.</strong>}
    </div>
    <p className="scene-caption">Схема построена по адресам хранения, без привязки к физическим размерам.</p>
  </div>
}
