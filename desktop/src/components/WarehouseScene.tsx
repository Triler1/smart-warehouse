import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { blockFaces, cellSize, createProjection, cuboidFaces, layoutWarehouse, rackParts, routeToCell, type Point3 } from '../warehouseScene'
import { capacityLoad, loadBand, loadLabel, number, type EntityId, type Warehouse } from '../warehouse'

interface Props {
  warehouse: Warehouse
  selectedId?: EntityId
  matches: Set<EntityId>
  heatmap: boolean
  onSelect: (id: EntityId) => void
}

const initialCamera = { yaw: -.42, pitch: .95, zoom: 1, offsetX: 0, offsetY: 0 }
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const WIDTH = 880, HEIGHT = 530

export default function WarehouseScene({ warehouse, selectedId, matches, heatmap, onSelect }: Props) {
  const [camera, setCamera] = useState(initialCamera)
  const [hoveredId, setHoveredId] = useState<EntityId | null>(null)
  const [dragging, setDragging] = useState(false)
  const [showRoute, setShowRoute] = useState(true)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ pointerId: number; x: number; y: number; camera: typeof initialCamera; cell?: EntityId; moved: boolean; pan: boolean } | null>(null)
  const { blocks, zones } = useMemo(() => layoutWarehouse(warehouse.cells), [warehouse.cells])
  const quantities = useMemo(() => {
    const totals = new Map<EntityId, number>()
    warehouse.stocks.forEach(stock => totals.set(stock.cell_id, (totals.get(stock.cell_id) ?? 0) + stock.quantity))
    return totals
  }, [warehouse.stocks])
  const projection = createProjection(camera.yaw, camera.pitch)
  const floor = zones.length ? {
    x0: Math.min(...zones.map(zone => zone.x0)) - 1.15,
    x1: Math.max(...zones.map(zone => zone.x1)) + .25,
    z0: Math.min(...zones.map(zone => zone.z0)) - .95,
    z1: Math.max(...zones.map(zone => zone.z1)) + .25
  } : null
  const floorPoints: Point3[] = floor ? [[floor.x0, 0, floor.z0], [floor.x1, 0, floor.z0], [floor.x1, 0, floor.z1], [floor.x0, 0, floor.z1]] : []
  const ground = floorPoints.concat(zones.flatMap(zone => [[zone.x0, 0, zone.z0], [zone.x1, 0, zone.z0], [zone.x0, 0, zone.z1], [zone.x1, 0, zone.z1]] as Point3[]))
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
  const destination = blocks.find(block => block.cell.id === selectedId)
  const route = showRoute && destination ? routeToCell(destination, zones) : []
  const routeStart = route.length ? screen(route[0]) : null
  const routeEnd = route.length ? screen(route[route.length - 1]) : null
  const unknownCapacity = blocks.some(block => !(block.cell.capacity && block.cell.capacity > 0))
  const rotate = (amount: number) => setCamera(previous => ({ ...previous, yaw: previous.yaw + amount }))

  return <div className="warehouse-scene">
    <div className="scene-toolbar">
      <div className="scene-view-label"><span className="scene-live-dot"/>{heatmap ? 'Тепловая карта 3D' : 'Модель склада'} <small>· {blocks.length} ячеек</small></div>
      <div className="scene-controls" role="group" aria-label="Управление 3D-картой">
        <button type="button" title="Повернуть влево" aria-label="Повернуть влево" onClick={() => rotate(-Math.PI / 8)}>↶</button>
        <button type="button" title="Повернуть вправо" aria-label="Повернуть вправо" onClick={() => rotate(Math.PI / 8)}>↷</button>
        <button type="button" title="Уменьшить масштаб" aria-label="Уменьшить масштаб" disabled={camera.zoom <= .65} onClick={() => zoom(1 / 1.2)}>−</button>
        <span className="scene-scale">{Math.round(camera.zoom * 100)}%</span>
        <button type="button" title="Увеличить масштаб" aria-label="Увеличить масштаб" disabled={camera.zoom >= 2.7} onClick={() => zoom(1.2)}>+</button>
        <button type="button" title="Вернуть начальный ракурс и масштаб" className="scene-reset" onClick={() => setCamera(initialCamera)}>Сброс</button>
      </div>
    </div>
    <div className="scene-navigation">
      <button type="button" className="scene-route-toggle" title="Показать или скрыть маршрут к выбранной ячейке" aria-pressed={showRoute} onClick={() => setShowRoute(value => !value)}>
        <span className="scene-route-symbol"/>Маршрут
      </button>
      {showRoute && destination ? <span>Вход <b>→</b> <strong className="mono">{destination.cell.address}</strong> <small>· по свободным проходам</small></span> : <span>Выберите ячейку и включите маршрут.</span>}
    </div>
    <svg ref={svg} className={'scene-viewport' + (dragging ? ' dragging' : '')} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="group" aria-label="Интерактивная трёхмерная модель склада"
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={event => pointerEnd(event)}
      onPointerCancel={event => pointerEnd(event, true)} onLostPointerCapture={event => pointerEnd(event, true)}
      onPointerLeave={() => setHoveredId(null)}>
      {/* Draw zone floors before depth-sorted rack faces. */}
      {floorPoints.length > 0 && <polygon className="scene-floor" points={polygon(floorPoints)}/>}
      {zones.map(zone => {
        const label = screen([zone.x0, 0, (zone.z0 + zone.z1) / 2])
        return <g key={zone.zone} className="scene-zone">
          <polygon points={polygon([[zone.x0, 0, zone.z0], [zone.x1, 0, zone.z0], [zone.x1, 0, zone.z1], [zone.x0, 0, zone.z1]])}/>
          <text x={label[0]} y={label[1]} textAnchor="middle" dominantBaseline="middle">ЗОНА {zone.zone}</text>
        </g>
      })}
      {routeStart && routeEnd && <g className="scene-route" aria-label={'Маршрут от входа до ' + destination?.cell.address}>
        <polyline className="scene-route-underlay" points={polygon(route)}/>
        <polyline className="scene-route-path" points={polygon(route)}/>
        <circle className="scene-route-start" cx={routeStart[0]} cy={routeStart[1]} r="5"/>
        <text x={routeStart[0]} y={routeStart[1] - 10} textAnchor="middle">ВХОД</text>
        <circle className="scene-route-end" cx={routeEnd[0]} cy={routeEnd[1]} r="7"/>
        <circle className="scene-route-start" cx={routeEnd[0]} cy={routeEnd[1]} r="3"/>
      </g>}
      {ordered.map(block => {
        const { cell } = block
        const faces = blockFaces(block, projection.xSide, projection.zSide)
        const label = screen(faces.center)
        const qty = quantities.get(cell.id) ?? 0
        const percent = capacityLoad(qty, cell.capacity)
        const selected = cell.id === selectedId
        const matched = matches.has(cell.id)
        const addressSize = clamp(scale * .17, 8, 14)
        const labelWidth = Math.max(26, Math.max(cell.address.length, heatmap ? loadLabel(percent).length : 0) * addressSize * .61 + 8)
        const description = `${cell.address} · ${qty ? number(qty) + ' ед.' : 'Пусто'}${cell.capacity ? ' из ' + number(cell.capacity) + ' ед.' : ''}${heatmap ? ' · загрузка ' + (percent === null ? 'неизвестна' : loadLabel(percent)) : ''}`
        const parts = rackParts(block, qty).sort((a, b) => projection.depth([a.x + a.width / 2, a.y + a.height / 2, a.z + a.depth / 2])
          - projection.depth([b.x + b.width / 2, b.y + b.height / 2, b.z + b.depth / 2]))
        return <g key={cell.id} data-scene-cell={blocks.indexOf(block)} role="button" tabIndex={0} aria-label={description} aria-pressed={selected}
          className={['scene-cell', heatmap && 'heat-cell heat-' + loadBand(percent), qty > 0 ? 'occupied' : 'free', matched && 'match', selected && 'chosen'].filter(Boolean).join(' ')}
          onPointerEnter={() => { if (!drag.current) setHoveredId(cell.id) }} onPointerLeave={() => setHoveredId(null)}
          onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(cell.id) } }}
          onClick={event => { if (event.detail === 0) onSelect(cell.id) }}>
          <title>{description}</title>
          {/* Transparent envelope keeps even completely empty shelves clickable. */}
          <polygon className="scene-hit" points={polygon(faces.side)}/>
          <polygon className="scene-hit" points={polygon(faces.front)}/>
          <polygon className="scene-hit" points={polygon(faces.top)}/>
          <polygon className="scene-rack-base" points={polygon([[block.x, block.y, block.z], [block.x + cellSize.x, block.y, block.z], [block.x + cellSize.x, block.y, block.z + cellSize.z], [block.x, block.y, block.z + cellSize.z]])}/>
          {parts.map((part, index) => {
            const p = cuboidFaces(part, projection.xSide, projection.zSide)
            const tape = part.kind === 'cargo' ? [
              [part.x + part.width / 2, part.y + part.height, part.z],
              [part.x + part.width / 2, part.y + part.height, part.z + part.depth]
            ] as Point3[] : null
            return <g key={index} className={'scene-part scene-' + part.kind}>
              <polygon className="scene-side" points={polygon(p.side)}/>
              <polygon className="scene-front" points={polygon(p.front)}/>
              <polygon className="scene-top" points={polygon(p.top)}/>
              {tape && <polyline className="scene-box-tape" points={polygon(tape)}/>}
            </g>
          })}
          {scale >= 25 && <g className="scene-address-plate" transform={`translate(${label[0]},${label[1] - (heatmap ? addressSize + 5 : 5)})`}>
            <rect x={-labelWidth / 2} y={-addressSize / 2 - 2} width={labelWidth} height={heatmap ? addressSize * 2 + 5 : addressSize + 4} rx="2"/>
            <text className="scene-address" fontSize={addressSize} textAnchor="middle" dominantBaseline="middle">{cell.address}</text>
            {heatmap && <text className="scene-address scene-load-label" y={addressSize + 1} fontSize={addressSize} textAnchor="middle" dominantBaseline="middle">{loadLabel(percent)}</text>}
          </g>}
        </g>
      })}
    </svg>
    <div className="scene-bottom">
      <span>Перетащите для вращения · Shift + перетаскивание — сдвиг · прокрутка — масштаб</span>
      {activeCell && <strong className="mono">{activeCell.address} · {number(quantities.get(activeCell.id) ?? 0)} ед.{heatmap && ' · ' + loadLabel(capacityLoad(quantities.get(activeCell.id) ?? 0, activeCell.capacity))}</strong>}
    </div>
    <p className="scene-caption">Коробки условно показывают {unknownCapacity ? 'количество (без вместимости — на каждые 10 ед., до 6 коробок)' : 'долю занятой вместимости (до 6 коробок)'}. Маршрут от условного входа, без привязки к физическим размерам.</p>
  </div>
}
