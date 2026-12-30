import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  Layers,
  Minus,
  MousePointerClick,
  Plus,
} from 'lucide-react';
import type {
  Building,
  CampusBundle,
  NavNode,
  Point2D,
  RoomPoi,
  RouteResult,
} from '@scn/shared-types';

export type MapPickMode = 'inspect' | 'set_start' | 'set_end';

interface CampusMap2DProps {
  bundle: CampusBundle;
  activeFloor: number;
  onFloorChange: (floor: number) => void;
  route: RouteResult | null;
  startNodeId: string | null;
  endNodeId: string | null;
  selectedRoomId: string | null;
  selectedBuildingId: string | null;
  focusNodeId: string | null;
  pickMode: MapPickMode;
  onPickModeChange: (mode: MapPickMode) => void;
  onRoomClick: (room: RoomPoi) => void;
  onBuildingClick: (building: Building) => void;
  highContrast: boolean;
}

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const DEFAULT_VB: ViewBox = { x: -115, y: -88, w: 230, h: 204 };

// Convert campus ENU meters (y north-up) -> SVG coords (y down)
function sy(yM: number): number {
  return -yM;
}

function toPolyPoints(pts: Point2D[]): string {
  return pts.map((p) => `${p.x},${sy(p.y)}`).join(' ');
}

function categoryFill(category: RoomPoi['category'], highContrast: boolean): string {
  if (highContrast) return '#1f2937';
  switch (category) {
    case 'lab':
      return '#dbeafe';
    case 'classroom':
      return '#eff6ff';
    case 'library':
    case 'study_room':
      return '#ccfbf1';
    case 'canteen':
    case 'coffee':
      return '#fef3c7';
    case 'auditorium':
    case 'seminar_hall':
      return '#fde68a';
    case 'washroom':
      return '#f1f5f9';
    case 'first_aid':
    case 'exit':
      return '#fee2e2';
    case 'help_desk':
    case 'office':
      return '#e0e7ff';
    default:
      return '#f8fafc';
  }
}

export function CampusMap2D({
  bundle,
  activeFloor,
  onFloorChange,
  route,
  startNodeId,
  endNodeId,
  selectedRoomId,
  selectedBuildingId,
  focusNodeId,
  pickMode,
  onPickModeChange,
  onRoomClick,
  onBuildingClick,
  highContrast,
}: CampusMap2DProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [vb, setVb] = useState<ViewBox>(DEFAULT_VB);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; vb: ViewBox; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    vb: DEFAULT_VB,
    moved: false,
  });

  const nodeById = useMemo(
    () => new Map<string, NavNode>(bundle.graph.nodes.map((n) => [n.id, n])),
    [bundle.graph.nodes]
  );

  const edgeById = useMemo(
    () => new Map(bundle.graph.edges.map((e) => [e.id, e])),
    [bundle.graph.edges]
  );

  const activeBlockedClosures = useMemo(
    () => bundle.closures.filter((c) => c.isActive && c.severity === 'blocked'),
    [bundle.closures]
  );

  const blockedEdgeIds = useMemo(
    () => new Set(activeBlockedClosures.filter((c) => c.targetType === 'edge').map((c) => c.targetId)),
    [activeBlockedClosures]
  );

  const fitToCampus = useCallback(() => {
    setVb(DEFAULT_VB);
  }, []);

  const fitToRoute = useCallback(() => {
    if (!route || route.points.length === 0) {
      fitToCampus();
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of route.points) {
      minX = Math.min(minX, pt.xM);
      maxX = Math.max(maxX, pt.xM);
      minY = Math.min(minY, sy(pt.yM));
      maxY = Math.max(maxY, sy(pt.yM));
    }
    const pad = 26;
    const w = Math.max(maxX - minX + pad * 2, 75);
    const h = Math.max(maxY - minY + pad * 2, 75);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    setVb({ x: cx - w / 2, y: cy - h / 2, w, h });
  }, [route, fitToCampus]);

  useEffect(() => {
    if (!focusNodeId) return;
    const node = nodeById.get(focusNodeId);
    if (!node) return;
    const w = 88;
    const h = 72;
    setVb({ x: node.xM - w / 2, y: sy(node.yM) - h / 2, w, h });
  }, [focusNodeId, nodeById]);

  const zoom = (factor: number) => {
    setVb((prev) => {
      const nextW = Math.min(Math.max(prev.w * factor, 45), 320);
      const nextH = (nextW * prev.h) / prev.w;
      const cx = prev.x + prev.w / 2;
      const cy = prev.y + prev.h / 2;
      return { x: cx - nextW / 2, y: cy - nextH / 2, w: nextW, h: nextH };
    });
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    zoom(e.deltaY > 0 ? 1.12 : 0.89);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      vb,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.active || !svgRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = dragRef.current.vb.w / rect.width;
    const scaleY = dragRef.current.vb.h / rect.height;
    setVb({
      ...dragRef.current.vb,
      x: dragRef.current.vb.x - dx * scaleX,
      y: dragRef.current.vb.y - dy * scaleY,
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const indoorRoomsOnFloor = useMemo(
    () => bundle.rooms.filter((r) => r.buildingId !== null && r.floorLevel === activeFloor),
    [bundle.rooms, activeFloor]
  );

  const outdoorPois = useMemo(
    () => bundle.rooms.filter((r) => r.buildingId === null),
    [bundle.rooms]
  );

  const visibleWalkEdges = useMemo(() => {
    return bundle.graph.edges.filter((e) => {
      const from = nodeById.get(e.fromNodeId);
      const to = nodeById.get(e.toNodeId);
      if (!from || !to) return false;
      if (e.edgeType === 'lift' || e.edgeType === 'stairs') return false;
      if (e.edgeType === 'skybridge') return activeFloor === 2;
      if (!e.isIndoor) return true;
      return from.floorLevel === activeFloor && to.floorLevel === activeFloor;
    });
  }, [bundle.graph.edges, nodeById, activeFloor]);

  const verticalNodes = useMemo(
    () =>
      bundle.graph.nodes.filter(
        (n) => (n.nodeType === 'lift_landing' || n.nodeType === 'stair_landing') && n.floorLevel === activeFloor
      ),
    [bundle.graph.nodes, activeFloor]
  );

  // Split route segments into active floor vs other floor
  const routeSegments = useMemo(() => {
    if (!route || route.points.length < 2) return [];
    const segs: Array<{
      id: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      onActiveFloor: boolean;
      isVertical: boolean;
      isSkybridge: boolean;
    }> = [];

    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1];
      const b = route.points[i];
      const isVertical = a.floorLevel !== b.floorLevel;
      const isSkybridge = b.edgeTypeFromPrev === 'skybridge';
      const onActiveFloor =
        isVertical
          ? a.floorLevel === activeFloor || b.floorLevel === activeFloor
          : !b.isIndoor || (a.floorLevel === activeFloor && b.floorLevel === activeFloor);

      segs.push({
        id: `${a.nodeId}-${b.nodeId}-${i}`,
        x1: a.xM,
        y1: sy(a.yM),
        x2: b.xM,
        y2: sy(b.yM),
        onActiveFloor,
        isVertical,
        isSkybridge,
      });
    }
    return segs;
  }, [route, activeFloor]);

  const startNode = startNodeId ? nodeById.get(startNodeId) : undefined;
  const endNode = endNodeId ? nodeById.get(endNodeId) : undefined;
  const routeFloors = useMemo(() => {
    if (!route) return new Set<number>();
    return new Set(route.points.map((p) => p.floorLevel));
  }, [route]);

  const mainGatePoi = outdoorPois.find((r) => r.id === 'poi-main-gate');
  const closedEdgeMarkers = useMemo(() => {
    const items: Array<{ id: string; title: string; x1: number; y1: number; x2: number; y2: number; floor: number }> = [];
    for (const c of activeBlockedClosures) {
      if (c.targetType !== 'edge') continue;
      const edge = edgeById.get(c.targetId);
      if (!edge) continue;
      const a = nodeById.get(edge.fromNodeId);
      const b = nodeById.get(edge.toNodeId);
      if (!a || !b) continue;
      items.push({
        id: c.id,
        title: c.title,
        x1: a.xM,
        y1: sy(a.yM),
        x2: b.xM,
        y2: sy(b.yM),
        floor: a.floorLevel,
      });
    }
    return items;
  }, [activeBlockedClosures, edgeById, nodeById]);

  const otherFloorClosures = closedEdgeMarkers.filter((m) => m.floor !== activeFloor);

  return (
    <div className="map-stage" data-contrast={highContrast ? 'high' : 'normal'}>
      {/* Floating Floor Switcher */}
      <div className="map-top-left">
        <div className="floor-switcher" role="group" aria-label="Select building floor">
          <span className="floor-switcher-label">
            <Layers size={14} /> Floor
          </span>
          {[1, 2].map((lvl) => (
            <button
              key={lvl}
              type="button"
              className={`floor-btn ${activeFloor === lvl ? 'active' : ''}`}
              onClick={() => onFloorChange(lvl)}
              aria-pressed={activeFloor === lvl}
            >
              F{lvl}
              {routeFloors.has(lvl) && <span className="floor-route-dot" title="Route uses this floor" />}
            </button>
          ))}
        </div>

        {/* Click-on-map pick mode */}
        <div className="pick-mode-bar" role="group" aria-label="Map click action">
          <span className="pick-mode-label">
            <MousePointerClick size={14} /> Click map:
          </span>
          {(
            [
              ['inspect', 'Inspect'],
              ['set_start', 'Set Start'],
              ['set_end', 'Set Dest'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className={`pick-btn ${pickMode === mode ? 'active' : ''}`}
              onClick={() => onPickModeChange(mode)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Prompt pill if a blocked closure is on another floor */}
      {otherFloorClosures.length > 0 && (
        <button
          type="button"
          className="other-floor-alert-pill"
          onClick={() => onFloorChange(otherFloorClosures[0].floor)}
        >
          <AlertTriangle size={14} />
          <span>
            Closure on Floor {otherFloorClosures[0].floor}: {otherFloorClosures[0].title} — View F
            {otherFloorClosures[0].floor}
          </span>
        </button>
      )}

      {/* Map zoom & fit controls */}
      <div className="map-controls">
        <button type="button" className="map-ctrl-btn" onClick={() => zoom(0.8)} title="Zoom in" aria-label="Zoom in">
          <Plus size={16} />
        </button>
        <button type="button" className="map-ctrl-btn" onClick={() => zoom(1.25)} title="Zoom out" aria-label="Zoom out">
          <Minus size={16} />
        </button>
        <button
          type="button"
          className="map-ctrl-btn"
          onClick={fitToRoute}
          title="Fit route in view"
          aria-label="Fit route in view"
        >
          <Crosshair size={16} />
        </button>
        <button
          type="button"
          className="map-ctrl-btn text-ctrl"
          onClick={fitToCampus}
          title="Reset campus view"
        >
          All
        </button>
      </div>

      {/* Interactive SVG Campus Map */}
      <svg
        ref={svgRef}
        className={`campus-svg ${pickMode !== 'inspect' ? 'picking-cursor' : ''}`}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        role="img"
        aria-label="Interactive 2D Campus Map showing Horizon Institute of Technology"
      >
        <defs>
          <pattern id="arcade-stripes" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="4" height="4" fill={highContrast ? '#111827' : '#d5eef1'} />
            <line x1="0" y1="0" x2="0" y2="4" stroke={highContrast ? '#38bdf8' : '#7ec8d4'} strokeWidth="1.2" />
          </pattern>
          <pattern id="closure-hatch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="3" stroke="#dc2626" strokeWidth="1.6" />
          </pattern>
          <filter id="bldg-shadow" x="-10%" y="-10%" width="125%" height="125%">
            <feDropShadow dx="1.2" dy="1.8" stdDeviation="1.6" floodColor="#1e293b" floodOpacity="0.14" />
          </filter>
          <filter id="pin-shadow" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="0.9" stdDeviation="0.8" floodColor="#0f172a" floodOpacity="0.3" />
          </filter>
        </defs>

        {/* Subtle daytime coordinate grid */}
        <rect x="-250" y="-200" width="500" height="400" fill={highContrast ? '#0b1120' : '#eef3ea'} />

        {/* Outdoor Zones (polygons only) */}
        {bundle.outdoorZones.map((zone) => {
          let fill = '#dbe9d2';
          let stroke = '#b8d1ab';
          if (zone.kind === 'plaza') {
            fill = highContrast ? '#1f2937' : '#ece7da';
            stroke = highContrast ? '#94a3b8' : '#cfc7b2';
          } else if (zone.kind === 'parking') {
            fill = highContrast ? '#111827' : '#e2e8f0';
            stroke = highContrast ? '#cbd5e1' : '#94a3b8';
          } else if (zone.kind === 'assembly_point') {
            fill = highContrast ? '#064e3b' : '#dcfce7';
            stroke = highContrast ? '#34d399' : '#4ade80';
          } else if (zone.kind === 'covered_arcade') {
            fill = 'url(#arcade-stripes)';
            stroke = highContrast ? '#38bdf8' : '#0ea5a4';
          } else if (highContrast) {
            fill = '#111827';
            stroke = '#475569';
          }

          return (
            <polygon
              key={zone.id}
              points={toPolyPoints(zone.polygonM)}
              fill={fill}
              stroke={stroke}
              strokeWidth={zone.kind === 'covered_arcade' ? 0.6 : 0.45}
              strokeDasharray={zone.kind === 'assembly_point' ? '2,1.5' : undefined}
            />
          );
        })}

        {/* Main Entrance Road Apron */}
        <rect
          x="-22"
          y="78"
          width="44"
          height="22"
          rx="1.5"
          fill={highContrast ? '#1e293b' : '#d6d3cb'}
          stroke={highContrast ? '#94a3b8' : '#b8b3a6'}
          strokeWidth="0.4"
        />

        {/* Outdoor Walkways (under zone labels & buildings) */}
        {visibleWalkEdges
          .filter((edge) => !edge.isIndoor && edge.edgeType !== 'skybridge')
          .map((edge) => {
            const a = nodeById.get(edge.fromNodeId);
            const b = nodeById.get(edge.toNodeId);
            if (!a || !b) return null;
            const isBlocked = blockedEdgeIds.has(edge.id);
            return (
              <line
                key={edge.id}
                x1={a.xM}
                y1={sy(a.yM)}
                x2={b.xM}
                y2={sy(b.yM)}
                stroke={
                  isBlocked
                    ? '#dc2626'
                    : edge.isCovered
                      ? highContrast
                        ? '#22d3ee'
                        : '#0d9488'
                      : highContrast
                        ? '#64748b'
                        : '#ffffff'
                }
                strokeWidth={isBlocked ? 2.4 : 2.1}
                strokeLinecap="round"
                strokeDasharray={isBlocked ? '2.2,1.3' : undefined}
                opacity={0.9}
              />
            );
          })}

        {/* Outdoor Zone Labels (drawn clearly above walkways) */}
        {bundle.outdoorZones
          .filter((z) => z.kind === 'plaza' || z.kind === 'parking' || z.kind === 'assembly_point')
          .map((zone) => {
            const cx = zone.polygonM.reduce((s, p) => s + p.x, 0) / zone.polygonM.length;
            const cy = zone.polygonM.reduce((s, p) => s + sy(p.y), 0) / zone.polygonM.length;
            const labelY = zone.id === 'zone-north-lawn' ? cy - 2 : zone.id === 'zone-south-court' ? cy : cy;
            return (
              <text
                key={`lbl-${zone.id}`}
                x={cx}
                y={labelY}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize="2.6"
                fontWeight="700"
                fill={highContrast ? '#e2e8f0' : '#334155'}
                stroke={highContrast ? '#0b1120' : '#f8fafc'}
                strokeWidth="0.9"
                paintOrder="stroke"
                pointerEvents="none"
              >
                {zone.name}
              </text>
            );
          })}

        {/* Skybridge outline */}
        <g>
          <rect
            x="-20"
            y="-33"
            width="40"
            height="6"
            rx="0.8"
            fill={activeFloor === 2 ? (highContrast ? '#1e3a8a' : '#dbeafe') : 'none'}
            stroke={activeFloor === 2 ? (highContrast ? '#60a5fa' : '#2563eb') : '#94a3b8'}
            strokeWidth={activeFloor === 2 ? 0.6 : 0.4}
            strokeDasharray={activeFloor === 2 ? undefined : '1.6,1.2'}
          />
          <text
            x="0"
            y="-30"
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize="2.2"
            fontWeight="700"
            fill={activeFloor === 2 ? (highContrast ? '#f8fafc' : '#1e40af') : '#64748b'}
            pointerEvents="none"
          >
            {activeFloor === 2 ? 'Floor 2 Skybridge A–B' : 'Skybridge overhead (F2)'}
          </text>
        </g>

        {/* Indoor Corridors & Skybridge edges */}
        {visibleWalkEdges
          .filter((edge) => edge.isIndoor || edge.edgeType === 'skybridge')
          .map((edge) => {
            const a = nodeById.get(edge.fromNodeId);
            const b = nodeById.get(edge.toNodeId);
            if (!a || !b) return null;
            const isBlocked = blockedEdgeIds.has(edge.id);
            return (
              <line
                key={edge.id}
                x1={a.xM}
                y1={sy(a.yM)}
                x2={b.xM}
                y2={sy(b.yM)}
                stroke={
                  isBlocked
                    ? '#dc2626'
                    : highContrast
                      ? '#475569'
                      : '#cbd5e1'
                }
                strokeWidth={isBlocked ? 2.4 : 1.5}
                strokeLinecap="round"
                strokeDasharray={isBlocked ? '2.2,1.3' : undefined}
                opacity={0.95}
              />
            );
          })}

        {/* Buildings */}
        {bundle.buildings.map((bldg) => {
          const isSelected = selectedBuildingId === bldg.id;
          const cx = bldg.footprintM.reduce((s, p) => s + p.x, 0) / bldg.footprintM.length;
          const minY = Math.min(...bldg.footprintM.map((p) => sy(p.y)));
          return (
            <g key={bldg.id}>
              <polygon
                points={toPolyPoints(bldg.footprintM)}
                fill={highContrast ? '#0f172a' : '#f8fafc'}
                stroke={isSelected ? '#2563eb' : highContrast ? '#e2e8f0' : bldg.color}
                strokeWidth={isSelected ? 1.3 : 0.9}
                filter={highContrast ? undefined : 'url(#bldg-shadow)'}
                className="clickable-shape"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!dragRef.current.moved) onBuildingClick(bldg);
                }}
              />
              {/* Building title banner just above footprint */}
              <g pointerEvents="none">
                <rect
                  x={cx - 21}
                  y={minY - 6.6}
                  width={42}
                  height={5.2}
                  rx="1.2"
                  fill={highContrast ? '#facc15' : bldg.color}
                />
                <text
                  x={cx}
                  y={minY - 3.9}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize="2.5"
                  fontWeight="700"
                  fill={highContrast ? '#0f172a' : '#ffffff'}
                >
                  Block {bldg.code} · {activeFloor === 1 ? 'Floor 1' : 'Floor 2'}
                </text>
              </g>
            </g>
          );
        })}

        {/* Floor corridor center band inside buildings for visual clarity */}
        <g pointerEvents="none" opacity={highContrast ? 0.5 : 0.9}>
          <rect x="-68" y="-32.5" width="48" height="5" fill={highContrast ? '#334155' : '#e2e8f0'} rx="0.6" />
          <rect x="20" y="-32.5" width="48" height="5" fill={highContrast ? '#334155' : '#e2e8f0'} rx="0.6" />
          <rect x="-33" y="34.5" width="66" height="5" fill={highContrast ? '#334155' : '#e2e8f0'} rx="0.6" />
        </g>

        {/* Indoor Rooms for Active Floor */}
        {indoorRoomsOnFloor.map((room) => {
          const isSelected = selectedRoomId === room.id;
          const isDest = room.navNodeId === endNodeId;
          const isStart = room.navNodeId === startNodeId;
          return (
            <g key={room.id}>
              <polygon
                points={toPolyPoints(room.polygonM)}
                fill={
                  isDest
                    ? highContrast
                      ? '#991b1b'
                      : '#fee2e2'
                    : isStart
                      ? highContrast
                        ? '#14532d'
                        : '#dcfce7'
                      : isSelected
                        ? highContrast
                          ? '#1e3a8a'
                          : '#bfdbfe'
                        : categoryFill(room.category, highContrast)
                }
                stroke={
                  isDest
                    ? '#dc2626'
                    : isStart
                      ? '#16a34a'
                      : isSelected
                        ? '#2563eb'
                        : highContrast
                          ? '#94a3b8'
                          : '#94a3b8'
                }
                strokeWidth={isDest || isStart || isSelected ? 0.9 : 0.4}
                className="clickable-shape"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!dragRef.current.moved) onRoomClick(room);
                }}
              />
              <text
                x={room.centerM.x}
                y={sy(room.centerM.y) - 0.8}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize="2.2"
                fontWeight="700"
                fill={highContrast ? '#f8fafc' : '#1e293b'}
                pointerEvents="none"
              >
                {room.code}
              </text>
              <text
                x={room.centerM.x}
                y={sy(room.centerM.y) + 2.0}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize="1.45"
                fill={highContrast ? '#cbd5e1' : '#475569'}
                pointerEvents="none"
              >
                {room.id === 'room-a-complab'
                  ? 'Comp Lab'
                  : room.code === 'A-W2' || room.code === 'A-W1' || room.code === 'B-W1' || room.code === 'B-W2'
                    ? 'WC'
                    : room.name.length > 13
                      ? `${room.name.slice(0, 12)}…`
                      : room.name}
              </text>
            </g>
          );
        })}

        {/* Vertical connectors (Lifts & Stairs) */}
        {verticalNodes.map((n) => {
          const isLift = n.nodeType === 'lift_landing';
          return (
            <g key={n.id} pointerEvents="none">
              <rect
                x={n.xM - 2.3}
                y={sy(n.yM) - 2.3}
                width={4.6}
                height={4.6}
                rx="0.9"
                fill={isLift ? '#0f766e' : '#64748b'}
                stroke="#ffffff"
                strokeWidth="0.45"
              />
              <text
                x={n.xM}
                y={sy(n.yM) + 0.15}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize="2.1"
                fontWeight="800"
                fill="#ffffff"
              >
                {isLift ? 'L' : 'S'}
              </text>
            </g>
          );
        })}

        {/* Outdoor clickable POIs (Parking, APs, Main Gate) */}
        {outdoorPois.map((poi) => {
          const isMainGate = poi.id === 'poi-main-gate';
          if (isMainGate) return null;
          return (
            <circle
              key={poi.id}
              cx={poi.centerM.x}
              cy={sy(poi.centerM.y)}
              r="3.2"
              fill={selectedRoomId === poi.id ? '#2563eb' : 'transparent'}
              fillOpacity={0.25}
              stroke={selectedRoomId === poi.id ? '#2563eb' : 'transparent'}
              strokeWidth="0.5"
              className="clickable-shape"
              onClick={(e) => {
                e.stopPropagation();
                if (!dragRef.current.moved) onRoomClick(poi);
              }}
            />
          );
        })}

        {/* Active route — other floor (ghost dashed) */}
        {routeSegments
          .filter((s) => !s.onActiveFloor)
          .map((s) => (
            <line
              key={`bg-${s.id}`}
              x1={s.x1}
              y1={s.y1}
              x2={s.x2}
              y2={s.y2}
              stroke={highContrast ? '#94a3b8' : '#64748b'}
              strokeWidth={1.3}
              strokeDasharray="2,1.6"
              strokeLinecap="round"
              opacity={0.55}
            />
          ))}

        {/* Active route — current floor (bold casing + animated dash) */}
        {routeSegments
          .filter((s) => s.onActiveFloor)
          .map((s) => (
            <g key={`fg-${s.id}`} pointerEvents="none">
              <line
                x1={s.x1}
                y1={s.y1}
                x2={s.x2}
                y2={s.y2}
                stroke={highContrast ? '#000000' : '#ffffff'}
                strokeWidth={3.1}
                strokeLinecap="round"
              />
              <line
                x1={s.x1}
                y1={s.y1}
                x2={s.x2}
                y2={s.y2}
                stroke={
                  s.isSkybridge
                    ? highContrast
                      ? '#38bdf8'
                      : '#0284c7'
                    : highContrast
                      ? '#facc15'
                      : '#2563eb'
                }
                strokeWidth={1.9}
                strokeLinecap="round"
              />
              <line
                x1={s.x1}
                y1={s.y1}
                x2={s.x2}
                y2={s.y2}
                stroke="#ffffff"
                strokeWidth={0.7}
                strokeDasharray="1.8,3.6"
                strokeLinecap="round"
                className="route-flow"
              />
            </g>
          ))}

        {/* Active Blocked Closure Overlays */}
        {closedEdgeMarkers.map((m) => {
          const isHere = m.floor === activeFloor;
          const mx = (m.x1 + m.x2) / 2;
          const my = (m.y1 + m.y2) / 2;
          return (
            <g key={m.id} opacity={isHere ? 1 : 0.45} pointerEvents="none">
              <line
                x1={m.x1}
                y1={m.y1}
                x2={m.x2}
                y2={m.y2}
                stroke="#dc2626"
                strokeWidth={isHere ? 3.2 : 1.8}
                strokeLinecap="round"
              />
              <line
                x1={m.x1}
                y1={m.y1}
                x2={m.x2}
                y2={m.y2}
                stroke="#fef08a"
                strokeWidth={isHere ? 1.1 : 0.6}
                strokeDasharray="1.6,1.6"
              />
              <circle cx={mx} cy={my} r={isHere ? 3.1 : 2.1} fill="#dc2626" stroke="#ffffff" strokeWidth="0.6" />
              <text
                x={mx}
                y={my + 0.2}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={isHere ? '3.3' : '2.2'}
                fontWeight="900"
                fill="#ffffff"
              >
                !
              </text>
              {isHere && (
                <g>
                  <rect x={mx - 12} y={my - 8.2} width="24" height="4.2" rx="1" fill="#991b1b" />
                  <text
                    x={mx}
                    y={my - 6.0}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize="2"
                    fontWeight="700"
                    fill="#ffffff"
                  >
                    CLOSED (MAINT.)
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Main Gate Landmark */}
        {mainGatePoi && (
          <g
            className="clickable-shape"
            onClick={(e) => {
              e.stopPropagation();
              if (!dragRef.current.moved) onRoomClick(mainGatePoi);
            }}
          >
            <polygon
              points={toPolyPoints(mainGatePoi.polygonM)}
              fill={highContrast ? '#14532d' : '#dcfce7'}
              stroke={highContrast ? '#4ade80' : '#15803d'}
              strokeWidth="0.8"
            />
            <text
              x={mainGatePoi.centerM.x}
              y={sy(mainGatePoi.centerM.y) + 2.1}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="2.2"
              fontWeight="800"
              fill={highContrast ? '#ffffff' : '#14532d'}
              pointerEvents="none"
            >
              MAIN GATE
            </text>
          </g>
        )}

        {/* Start Marker Pin */}
        {startNode && (
          <g
            transform={`translate(${startNode.xM}, ${startNode.id === 'n-out-main-gate' ? sy(startNode.yM) - 2.3 : sy(startNode.yM)})`}
            pointerEvents="none"
            filter="url(#pin-shadow)"
          >
            <circle r="2.7" fill="#16a34a" stroke="#ffffff" strokeWidth="0.8" />
            <circle r="1.0" fill="#ffffff" />
          </g>
        )}

        {/* Destination Marker Pin */}
        {endNode && (
          <g transform={`translate(${endNode.xM}, ${sy(endNode.yM)})`} pointerEvents="none" filter="url(#pin-shadow)">
            <path
              d="M 0 0 C -2.8 -2.8, -3.5 -5.2, 0 -7.2 C 3.5 -5.2, 2.8 -2.8, 0 0 Z"
              fill="#dc2626"
              stroke="#ffffff"
              strokeWidth="0.7"
            />
            <circle cx="0" cy="-4.3" r="1.25" fill="#ffffff" />
          </g>
        )}
      </svg>

      {/* Map Legend */}
      <div className="map-legend" aria-label="Map legend">
        <span><i className="leg-dot leg-start" /> Start</span>
        <span><i className="leg-dot leg-end" /> Destination</span>
        <span><i className="leg-line leg-route" /> Active route (F{activeFloor})</span>
        <span><i className="leg-line leg-other" /> Other floor</span>
        <span><i className="leg-line leg-closed" /> Closed corridor</span>
        <span><i className="leg-badge leg-lift">L</i> Lift</span>
        <span><i className="leg-badge leg-stairs">S</i> Stairs</span>
      </div>
    </div>
  );
}
