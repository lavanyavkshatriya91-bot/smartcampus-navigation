import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Crosshair, Layers, RotateCcw } from 'lucide-react';
import type {
  Building,
  CampusBundle,
  NavNode,
  Point2D,
  RoomPoi,
  RouteResult,
} from '@scn/shared-types';
import type { MapPickMode } from './CampusMap2D';

export type FloorViewMode = 'all' | 'isolate' | 'cutaway' | 'exploded';

interface CampusMap3DProps {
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
  onSwitchTo2D: () => void;
}

const FLOOR_HEIGHT_NORMAL = 5.2;
const FLOOR_HEIGHT_EXPLODED = 15.0;

function floorY(level: number, mode: FloorViewMode): number {
  const step = mode === 'exploded' ? FLOOR_HEIGHT_EXPLODED : FLOOR_HEIGHT_NORMAL;
  return (level - 1) * step + 0.25;
}

function makeShape(points: Point2D[]): THREE.Shape {
  const shape = new THREE.Shape();
  // Map ENU (xM, yM) -> Shape (x, y) then rotateX(-PI/2) puts Shape.y onto -Z (North = -Z!)
  points.forEach((p, idx) => {
    if (idx === 0) shape.moveTo(p.x, p.y);
    else shape.lineTo(p.x, p.y);
  });
  shape.closePath();
  return shape;
}

function roomColor(category: RoomPoi['category'], highContrast: boolean): number {
  if (highContrast) return 0x334155;
  switch (category) {
    case 'lab':
      return 0x60a5fa;
    case 'classroom':
      return 0x93c5fd;
    case 'library':
    case 'study_room':
      return 0x5eead4;
    case 'canteen':
    case 'coffee':
      return 0xfcd34d;
    case 'auditorium':
    case 'seminar_hall':
      return 0xfbbf24;
    case 'washroom':
      return 0xcbd5e1;
    case 'first_aid':
    case 'exit':
      return 0xfca5a5;
    case 'help_desk':
    case 'office':
      return 0xa5b4fc;
    default:
      return 0xe2e8f0;
  }
}

function createLabelSprite(text: string, bg: string, fg: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'bold 34px Inter, system-ui, sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 28;
  canvas.width = Math.max(128, Math.ceil(metrics.width + padX * 2));
  canvas.height = 68;

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(4, 4, canvas.width - 8, canvas.height - 8, 16);
  ctx.fill();

  ctx.font = 'bold 34px Inter, system-ui, sans-serif';
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  const aspect = canvas.width / canvas.height;
  sprite.scale.set(aspect * 5.2, 5.2, 1);
  sprite.renderOrder = 20;
  return sprite;
}

function createTubeSegment(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  material: THREE.Material
): THREE.Mesh | null {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 0.05) return null;
  const geom = new THREE.CylinderGeometry(radius, radius, len, 10, 1);
  const mesh = new THREE.Mesh(geom, material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

function disposeGroup(group: THREE.Group) {
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).geometry) {
      (obj as THREE.Mesh).geometry.dispose();
    }
    const mat = (obj as THREE.Mesh).material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => {
        if ((m as THREE.SpriteMaterial).map) (m as THREE.SpriteMaterial).map?.dispose();
        m.dispose();
      });
    } else if (mat) {
      if ((mat as THREE.SpriteMaterial).map) (mat as THREE.SpriteMaterial).map?.dispose();
      mat.dispose();
    }
  });
  group.clear();
}

export function CampusMap3D({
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
  onSwitchTo2D,
}: CampusMap3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewMode, setViewMode] = useState<FloorViewMode>('cutaway');
  const [webglError, setWebglError] = useState<string | null>(null);

  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const worldGroupRef = useRef<THREE.Group | null>(null);
  const routeGroupRef = useRef<THREE.Group | null>(null);
  const clickableRef = useRef<THREE.Object3D[]>([]);
  const beaconRef = useRef<THREE.Mesh | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);

  const callbacksRef = useRef({ onRoomClick, onBuildingClick });
  callbacksRef.current = { onRoomClick, onBuildingClick };

  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    []
  );

  const nodeById = useMemo(
    () => new Map<string, NavNode>(bundle.graph.nodes.map((n) => [n.id, n])),
    [bundle.graph.nodes]
  );

  const edgeById = useMemo(
    () => new Map(bundle.graph.edges.map((e) => [e.id, e])),
    [bundle.graph.edges]
  );

  const routeFloors = useMemo(() => {
    if (!route) return new Set<number>();
    return new Set(route.points.map((p) => p.floorLevel));
  }, [route]);

  const resetCamera = useCallback(() => {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.set(18, 132, 206);
    controlsRef.current.target.set(0, 2, 16);
    controlsRef.current.update();
  }, []);

  const focusOnRoute = useCallback(() => {
    if (!route || route.points.length === 0 || !cameraRef.current || !controlsRef.current) {
      resetCamera();
      return;
    }
    const box = new THREE.Box3();
    for (const pt of route.points) {
      box.expandByPoint(new THREE.Vector3(pt.xM, floorY(pt.floorLevel, viewMode), -pt.yM));
    }
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const span = Math.max(size.x, size.z, 45);
    cameraRef.current.position.set(center.x + span * 0.2, span * 0.95 + 16, center.z + span * 0.95 + 12);
    controlsRef.current.target.copy(center);
    controlsRef.current.update();
  }, [route, viewMode, resetCamera]);

  // Initialize Three.js WebGL renderer once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setWebglError('WebGL is not available on this device or browser.');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(highContrast ? 0x020617 : 0xdde9f2);
    scene.fog = new THREE.Fog(highContrast ? 0x020617 : 0xdde9f2, 210, 440);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(44, container.clientWidth / container.clientHeight, 0.5, 900);
    camera.position.set(18, 132, 206);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !prefersReducedMotion;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.08;
    controls.minDistance = 24;
    controls.maxDistance = 360;
    controls.target.set(0, 2, 16);
    controls.update();
    controlsRef.current = controls;

    // Daytime lighting
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0xa8c3a0, 0.95);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.15);
    sun.position.set(85, 145, 95);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 360;
    sun.shadow.camera.left = -130;
    sun.shadow.camera.right = 130;
    sun.shadow.camera.top = 130;
    sun.shadow.camera.bottom = -130;
    scene.add(sun);

    const worldGroup = new THREE.Group();
    const routeGroup = new THREE.Group();
    scene.add(worldGroup);
    scene.add(routeGroup);
    worldGroupRef.current = worldGroup;
    routeGroupRef.current = routeGroup;

    // Raycasting click handler (distinguish click from orbit drag)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const handlePointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableRef.current, false);
      if (hits.length === 0) return;
      const userData = hits[0].object.userData as { kind?: 'room' | 'building'; data?: RoomPoi | Building };
      if (userData.kind === 'room' && userData.data) {
        callbacksRef.current.onRoomClick(userData.data as RoomPoi);
      } else if (userData.kind === 'building' && userData.data) {
        callbacksRef.current.onBuildingClick(userData.data as Building);
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      if (beaconRef.current && !prefersReducedMotion) {
        const s = 1 + Math.sin(clock.getElapsedTime() * 4) * 0.16;
        beaconRef.current.scale.set(s, s, s);
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      controls.dispose();
      disposeGroup(worldGroup);
      disposeGroup(routeGroup);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [prefersReducedMotion]);

  // Update background/fog on High Contrast change
  useEffect(() => {
    if (!sceneRef.current) return;
    const bg = highContrast ? 0x020617 : 0xdde9f2;
    sceneRef.current.background = new THREE.Color(bg);
    sceneRef.current.fog = new THREE.Fog(bg, 210, 440);
  }, [highContrast]);

  // Build 3D campus world (ground, zones, buildings, floors, rooms, skybridge, closures)
  useEffect(() => {
    const world = worldGroupRef.current;
    if (!world) return;
    disposeGroup(world);
    clickableRef.current = [];

    // Ground plane
    const groundGeom = new THREE.PlaneGeometry(760, 760);
    const groundMat = new THREE.MeshStandardMaterial({
      color: highContrast ? 0x0b1120 : 0xdde8d6,
      roughness: 0.95,
    });
    const ground = new THREE.Mesh(groundGeom, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    world.add(ground);

    // Outdoor zones
    for (const zone of bundle.outdoorZones) {
      const isArcade = zone.kind === 'covered_arcade';
      if (isArcade) continue;
      const shape = makeShape(zone.polygonM);
      const geom = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false });
      let color = 0xcfe2c4;
      if (zone.kind === 'plaza') color = 0xe8e2d3;
      else if (zone.kind === 'parking') color = 0xdbe3ec;
      else if (zone.kind === 'assembly_point') color = 0xbbefc9;
      if (highContrast) color = 0x1e293b;

      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.03;
      mesh.receiveShadow = true;
      world.add(mesh);
    }

    // Outdoor walkways (flat paving strips lying flush on the ground)
    const walkwayMat = new THREE.MeshStandardMaterial({
      color: highContrast ? 0x475569 : 0xf8fafc,
      roughness: 0.9,
    });
    for (const edge of bundle.graph.edges) {
      if (edge.isIndoor || edge.edgeType === 'lift' || edge.edgeType === 'stairs' || edge.edgeType === 'skybridge') {
        continue;
      }
      const a = nodeById.get(edge.fromNodeId);
      const b = nodeById.get(edge.toNodeId);
      if (!a || !b) continue;
      const dx = b.xM - a.xM;
      const dz = -b.yM - -a.yM;
      const len = Math.hypot(dx, dz);
      if (len < 0.1) continue;
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(len, 0.18, edge.isCovered ? 3.2 : 2.3),
        edge.isCovered
          ? new THREE.MeshStandardMaterial({
              color: highContrast ? 0x0e7490 : 0x99d9e0,
              roughness: 0.8,
            })
          : walkwayMat
      );
      strip.position.set((a.xM + b.xM) / 2, 0.14, (-a.yM + -b.yM) / 2);
      strip.rotation.y = -Math.atan2(dz, dx);
      strip.receiveShadow = true;
      world.add(strip);
    }

    // Main Gate arch + label
    const gatePoi = bundle.rooms.find((r) => r.id === 'poi-main-gate');
    if (gatePoi) {
      const pillarMat = new THREE.MeshStandardMaterial({ color: highContrast ? 0x4ade80 : 0x15803d });
      const pLeft = new THREE.Mesh(new THREE.BoxGeometry(1.6, 5.4, 1.6), pillarMat);
      pLeft.position.set(-10, 2.7, -gatePoi.centerM.y);
      pLeft.castShadow = true;
      const pRight = pLeft.clone();
      pRight.position.set(10, 2.7, -gatePoi.centerM.y);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(22.5, 1.4, 1.8), pillarMat);
      beam.position.set(0, 5.6, -gatePoi.centerM.y);
      beam.castShadow = true;
      world.add(pLeft, pRight, beam);

      const gateLabel = createLabelSprite('MAIN GATE', highContrast ? '#facc15' : '#15803d', highContrast ? '#0f172a' : '#ffffff');
      gateLabel.position.set(0, 9.6, -gatePoi.centerM.y);
      world.add(gateLabel);

      const gateHit = new THREE.Mesh(
        new THREE.BoxGeometry(26, 2.5, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      gateHit.position.set(0, 1.5, -gatePoi.centerM.y);
      gateHit.userData = { kind: 'room', data: gatePoi };
      world.add(gateHit);
      clickableRef.current.push(gateHit);
    }

    // Buildings, Floors, Rooms, Vertical Cores
    for (const bldg of bundle.buildings) {
      const bldgColor = new THREE.Color(highContrast ? '#facc15' : bldg.color).getHex();
      const bldgFloors = bundle.floors.filter((f) => f.buildingId === bldg.id);
      const cx = bldg.footprintM.reduce((s, p) => s + p.x, 0) / bldg.footprintM.length;
      const cz = bldg.footprintM.reduce((s, p) => s + -p.y, 0) / bldg.footprintM.length;

      for (const floor of bldgFloors) {
        const isCurrent = floor.levelNumber === activeFloor;
        const isUpper = floor.levelNumber > activeFloor;
        if (viewMode === 'isolate' && !isCurrent) continue;

        const ghosted = viewMode === 'cutaway' && isUpper;
        const yBase = floorY(floor.levelNumber, viewMode);
        const shape = makeShape(floor.outlineM);

        // Floor slab
        const slabGeom = new THREE.ExtrudeGeometry(shape, { depth: 0.45, bevelEnabled: false });
        const slabMat = new THREE.MeshStandardMaterial({
          color: highContrast ? 0x1e293b : 0xf1f5f9,
          transparent: ghosted,
          opacity: ghosted ? 0.18 : 1,
          roughness: 0.85,
        });
        const slab = new THREE.Mesh(slabGeom, slabMat);
        slab.rotation.x = -Math.PI / 2;
        slab.position.y = yBase;
        slab.castShadow = !ghosted;
        slab.receiveShadow = true;
        slab.userData = { kind: 'building', data: bldg };
        world.add(slab);
        clickableRef.current.push(slab);

        // Outer translucent wall rim
        const wallEdges = new THREE.EdgesGeometry(new THREE.ExtrudeGeometry(shape, { depth: 3.1, bevelEnabled: false }));
        const wallLine = new THREE.LineSegments(
          wallEdges,
          new THREE.LineBasicMaterial({
            color: selectedBuildingId === bldg.id ? 0x2563eb : bldgColor,
            transparent: true,
            opacity: ghosted ? 0.25 : 0.85,
          })
        );
        wallLine.rotation.x = -Math.PI / 2;
        wallLine.position.y = yBase + 0.45;
        world.add(wallLine);

        // Rooms on this floor
        const roomsHere = bundle.rooms.filter(
          (r) => r.buildingId === bldg.id && r.floorLevel === floor.levelNumber
        );
        for (const room of roomsHere) {
          const isSelected = room.id === selectedRoomId;
          const isDest = room.navNodeId === endNodeId;
          const isStart = room.navNodeId === startNodeId;
          const rShape = makeShape(room.polygonM);
          const roomHeight = ghosted ? 1.2 : isCurrent || viewMode === 'exploded' ? 2.6 : 2.1;
          const rGeom = new THREE.ExtrudeGeometry(rShape, { depth: roomHeight, bevelEnabled: false });
          const color = isDest
            ? 0xef4444
            : isStart
              ? 0x22c55e
              : isSelected
                ? 0x2563eb
                : roomColor(room.category, highContrast);

          const rMat = new THREE.MeshStandardMaterial({
            color,
            transparent: ghosted || (!isCurrent && viewMode === 'all'),
            opacity: ghosted ? 0.14 : isCurrent || viewMode === 'exploded' ? 0.88 : 0.55,
            roughness: 0.65,
          });
          const rMesh = new THREE.Mesh(rGeom, rMat);
          rMesh.rotation.x = -Math.PI / 2;
          rMesh.position.y = yBase + 0.45;
          rMesh.castShadow = !ghosted;
          rMesh.receiveShadow = true;
          rMesh.userData = { kind: 'room', data: room };
          world.add(rMesh);
          if (!ghosted) clickableRef.current.push(rMesh);
        }
      }

      // Vertical lift & stair shafts connecting F1 <-> F2
      const vNodes = bundle.graph.nodes.filter(
        (n) =>
          n.buildingId === bldg.id &&
          n.floorLevel === 1 &&
          (n.nodeType === 'lift_landing' || n.nodeType === 'stair_landing')
      );
      const shaftTop = floorY(2, viewMode) + 3.0;
      const shaftBot = floorY(1, viewMode) + 0.4;
      for (const vn of vNodes) {
        const isLift = vn.nodeType === 'lift_landing';
        const shaft = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, shaftTop - shaftBot, 3.2),
          new THREE.MeshStandardMaterial({
            color: isLift ? 0x0f766e : 0x64748b,
            transparent: true,
            opacity: isLift ? 0.55 : 0.4,
          })
        );
        shaft.position.set(vn.xM, (shaftTop + shaftBot) / 2, -vn.yM);
        world.add(shaft);
      }

      // Building label floating overhead
      const labelTop =
        (viewMode === 'isolate' ? floorY(activeFloor, viewMode) : floorY(2, viewMode)) + 10.6;
      const bLabel = createLabelSprite(
        `Block ${bldg.code} · ${bldg.name.split(' ')[0]}`,
        highContrast ? '#facc15' : bldg.color,
        highContrast ? '#0f172a' : '#ffffff'
      );
      bLabel.position.set(cx, labelTop, cz);
      world.add(bLabel);
    }

    // Floor 2 Skybridge A–B
    if (viewMode !== 'isolate' || activeFloor === 2) {
      const sy = floorY(2, viewMode);
      const bridge = new THREE.Mesh(
        new THREE.BoxGeometry(40, 2.8, 5.8),
        new THREE.MeshStandardMaterial({
          color: highContrast ? 0x38bdf8 : 0xbae6fd,
          transparent: true,
          opacity: viewMode === 'cutaway' && activeFloor < 2 ? 0.25 : 0.68,
          roughness: 0.35,
        })
      );
      bridge.position.set(0, sy + 1.5, -30);
      world.add(bridge);

      const bridgeLabel = createLabelSprite(
        'Skybridge A–B (F2)',
        highContrast ? '#0284c7' : '#1d4ed8',
        '#ffffff'
      );
      bridgeLabel.scale.multiplyScalar(0.65);
      bridgeLabel.position.set(0, sy + 5.2, -30);
      world.add(bridgeLabel);
    }

    // Blocked closures overlay bars in 3D
    const activeBlocked = bundle.closures.filter((c) => c.isActive && c.severity === 'blocked');
    for (const c of activeBlocked) {
      if (c.targetType !== 'edge') continue;
      const edge = edgeById.get(c.targetId);
      if (!edge) continue;
      const a = nodeById.get(edge.fromNodeId);
      const b = nodeById.get(edge.toNodeId);
      if (!a || !b) continue;
      if (viewMode === 'isolate' && a.floorLevel !== activeFloor && b.floorLevel !== activeFloor) {
        continue;
      }
      const y = floorY(a.floorLevel, viewMode) + 2.2;
      const bar = createTubeSegment(
        new THREE.Vector3(a.xM, y, -a.yM),
        new THREE.Vector3(b.xM, y, -b.yM),
        0.9,
        new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.35 })
      );
      if (bar) world.add(bar);
      const tag = createLabelSprite('CLOSED', '#dc2626', '#ffffff');
      tag.scale.multiplyScalar(0.6);
      tag.position.set((a.xM + b.xM) / 2, y + 3.4, -(a.yM + b.yM) / 2);
      world.add(tag);
    }
  }, [bundle, activeFloor, viewMode, selectedRoomId, selectedBuildingId, startNodeId, endNodeId, highContrast, nodeById, edgeById]);

  // Build 3D active route tube & start/end markers
  useEffect(() => {
    const group = routeGroupRef.current;
    if (!group) return;
    disposeGroup(group);
    beaconRef.current = null;

    if (route && route.points.length >= 2) {
      const routeMat = new THREE.MeshStandardMaterial({
        color: highContrast ? 0xfacc15 : 0x2563eb,
        emissive: highContrast ? 0xa16207 : 0x1d4ed8,
        emissiveIntensity: 0.45,
        roughness: 0.3,
      });
      const skyMat = new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        emissive: 0x0891b2,
        emissiveIntensity: 0.45,
      });

      for (let i = 1; i < route.points.length; i++) {
        const a = route.points[i - 1];
        const b = route.points[i];
        const ya = floorY(a.floorLevel, viewMode) + 0.9;
        const yb = floorY(b.floorLevel, viewMode) + 0.9;
        const seg = createTubeSegment(
          new THREE.Vector3(a.xM, ya, -a.yM),
          new THREE.Vector3(b.xM, yb, -b.yM),
          0.75,
          b.edgeTypeFromPrev === 'skybridge' ? skyMat : routeMat
        );
        if (seg) group.add(seg);

        // Node joint sphere for smooth corners
        const joint = new THREE.Mesh(new THREE.SphereGeometry(0.8, 10, 10), routeMat);
        joint.position.set(b.xM, yb, -b.yM);
        group.add(joint);
      }
    }

    if (startNodeId) {
      const s = nodeById.get(startNodeId);
      if (s) {
        const pin = new THREE.Mesh(
          new THREE.SphereGeometry(2.1, 16, 16),
          new THREE.MeshStandardMaterial({ color: 0x16a34a, emissive: 0x14532d, emissiveIntensity: 0.35 })
        );
        pin.position.set(s.xM, floorY(s.floorLevel, viewMode) + 2.5, -s.yM);
        group.add(pin);
      }
    }

    if (endNodeId) {
      const e = nodeById.get(endNodeId);
      if (e) {
        const beacon = new THREE.Mesh(
          new THREE.OctahedronGeometry(2.5, 0),
          new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.5 })
        );
        beacon.position.set(e.xM, floorY(e.floorLevel, viewMode) + 5.0, -e.yM);
        group.add(beacon);
        beaconRef.current = beacon;
      }
    }
  }, [route, startNodeId, endNodeId, viewMode, highContrast, nodeById]);

  // Focus camera when user clicks a turn-by-turn step
  useEffect(() => {
    if (!focusNodeId || !cameraRef.current || !controlsRef.current) return;
    const n = nodeById.get(focusNodeId);
    if (!n) return;
    const y = floorY(n.floorLevel, viewMode);
    controlsRef.current.target.set(n.xM, y + 1, -n.yM);
    cameraRef.current.position.set(n.xM + 26, y + 48, -n.yM + 48);
    controlsRef.current.update();
  }, [focusNodeId, nodeById, viewMode]);

  if (webglError) {
    return (
      <div className="loading-screen">
        <p>{webglError}</p>
        <button type="button" className="btn-primary" style={{ maxWidth: 180 }} onClick={onSwitchTo2D}>
          Return to 2D Map
        </button>
      </div>
    );
  }

  return (
    <div className="map-stage" data-contrast={highContrast ? 'high' : 'normal'}>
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

        <div className="pick-mode-bar" role="group" aria-label="3D floor display mode">
          {(
            [
              ['all', 'All'],
              ['cutaway', 'Cutaway'],
              ['isolate', 'Isolate'],
              ['exploded', 'Exploded'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className={`pick-btn ${viewMode === mode ? 'active' : ''}`}
              onClick={() => setViewMode(mode)}
              aria-pressed={viewMode === mode}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="pick-mode-bar" role="group" aria-label="Click action">
          {(
            [
              ['inspect', 'Inspect'],
              ['set_start', 'Start'],
              ['set_end', 'Dest'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              className={`pick-btn ${pickMode === mode ? 'active' : ''}`}
              onClick={() => onPickModeChange(mode)}
              aria-pressed={pickMode === mode}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="map-controls">
        <button type="button" className="map-ctrl-btn" onClick={focusOnRoute} title="Fit route in 3D view" aria-label="Fit route in 3D view">
          <Crosshair size={16} />
        </button>
        <button type="button" className="map-ctrl-btn" onClick={resetCamera} title="Reset 3D camera" aria-label="Reset 3D camera">
          <RotateCcw size={16} />
        </button>
      </div>

      <div
        ref={containerRef}
        className="three-canvas-host"
        aria-label="Interactive 3D Digital Campus Scene"
      />

      <div className="map-legend">
        <span>Drag to orbit · Scroll to zoom · Right-drag to pan</span>
        <span><i className="leg-dot leg-start" /> Start</span>
        <span><i className="leg-dot leg-end" /> Dest</span>
        <span><i className="leg-line leg-route" /> 3D Route</span>
        <span><i className="leg-line leg-closed" /> Closed</span>
      </div>
    </div>
  );
}

export default CampusMap3D;
