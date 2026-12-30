import { createRequire } from 'node:module';
import {
  CampusBundleSchema,
  type CampusBundle,
  type OccupancySnapshot,
} from '@scn/shared-types';

const require = createRequire(import.meta.url);
const campusRaw = require('./data/campus.json');
const buildingsRaw = require('./data/buildings.json');
const floorsRaw = require('./data/floors.json');
const outdoorZonesRaw = require('./data/outdoorZones.json');
const roomsRaw = require('./data/rooms.json');
const peopleRaw = require('./data/people.json');
const graphRaw = require('./data/graph.json');
const closuresRaw = require('./data/closures.json');
const eventsRaw = require('./data/events.json');
const qrAnchorsRaw = require('./data/qrAnchors.json');

export const INITIAL_OCCUPANCY: OccupancySnapshot = {
  timestamp: '2026-12-30T15:00:00Z',
  isSimulated: true,
  label: 'Simulated daytime campus activity',
  byRoomId: {
    'room-a-101': 0.58,
    'room-a-102': 0.42,
    'room-a-syslab': 0.65,
    'room-a-complab': 0.52,
    'room-a-ailab': 0.78,
    'room-b-lib': 0.64,
    'room-c-canteen': 0.72,
    'room-c-coffee': 0.55,
    'room-c-audi': 0.6,
  },
  byEdgeId: {
    'e-out-plaza-a': 0.45,
    'e-c1-canteen': 0.74,
    'e-c1-en-lift': 0.58,
    'e-c1-es-lift': 0.52,
    'e-out-arcade-ab': 0.25,
    'e-out-arcade-ac-1': 0.22,
    'e-out-arcade-bc-1': 0.2,
    'e-skybridge-ab': 0.18,
  },
  byBuildingId: {
    'bldg-a': 0.58,
    'bldg-b': 0.49,
    'bldg-c': 0.66,
  },
  parkingAvailable: {
    'poi-parking-p1': { available: 42, total: 120 },
    'poi-parking-p2': { available: 16, total: 40 },
  },
};

export function loadSeedBundle(): CampusBundle {
  const bundle: CampusBundle = {
    campus: campusRaw as CampusBundle['campus'],
    buildings: buildingsRaw as CampusBundle['buildings'],
    floors: floorsRaw as CampusBundle['floors'],
    outdoorZones: outdoorZonesRaw as CampusBundle['outdoorZones'],
    rooms: roomsRaw as CampusBundle['rooms'],
    people: peopleRaw as CampusBundle['people'],
    graph: graphRaw as CampusBundle['graph'],
    closures: closuresRaw as CampusBundle['closures'],
    events: eventsRaw as CampusBundle['events'],
    qrAnchors: qrAnchorsRaw as CampusBundle['qrAnchors'],
    occupancy: structuredClone(INITIAL_OCCUPANCY),
  };

  return CampusBundleSchema.parse(bundle);
}

export interface GraphValidationReport {
  valid: boolean;
  nodeCount: number;
  edgeCount: number;
  missingNodeRefs: string[];
  danglingEdgeRefs: string[];
  orphanNodeIds: string[];
  unreachableFromMainGate: string[];
}

export function validateSeedGraph(bundle: CampusBundle): GraphValidationReport {
  const nodeIds = new Set(bundle.graph.nodes.map((n) => n.id));
  const adjacency = new Map<string, Set<string>>();
  for (const id of nodeIds) adjacency.set(id, new Set());

  const danglingEdgeRefs: string[] = [];
  for (const e of bundle.graph.edges) {
    if (!nodeIds.has(e.fromNodeId)) danglingEdgeRefs.push(`${e.id}.fromNodeId=${e.fromNodeId}`);
    if (!nodeIds.has(e.toNodeId)) danglingEdgeRefs.push(`${e.id}.toNodeId=${e.toNodeId}`);
    if (nodeIds.has(e.fromNodeId) && nodeIds.has(e.toNodeId)) {
      adjacency.get(e.fromNodeId)!.add(e.toNodeId);
      if (e.isBidirectional) adjacency.get(e.toNodeId)!.add(e.fromNodeId);
    }
  }

  const missingNodeRefs: string[] = [];
  for (const r of bundle.rooms) {
    if (!nodeIds.has(r.navNodeId)) missingNodeRefs.push(`room:${r.id}->${r.navNodeId}`);
  }
  for (const q of bundle.qrAnchors) {
    if (!nodeIds.has(q.navNodeId)) missingNodeRefs.push(`qr:${q.id}->${q.navNodeId}`);
  }

  const orphanNodeIds = [...adjacency.entries()]
    .filter(([, neighbors]) => neighbors.size === 0)
    .map(([id]) => id);

  const visited = new Set<string>();
  const startId = 'n-out-main-gate';
  if (nodeIds.has(startId)) {
    const queue = [startId];
    visited.add(startId);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const next of adjacency.get(curr) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
  }
  const unreachableFromMainGate = [...nodeIds].filter((id) => !visited.has(id));

  return {
    valid:
      missingNodeRefs.length === 0 &&
      danglingEdgeRefs.length === 0 &&
      orphanNodeIds.length === 0 &&
      unreachableFromMainGate.length === 0,
    nodeCount: bundle.graph.nodes.length,
    edgeCount: bundle.graph.edges.length,
    missingNodeRefs,
    danglingEdgeRefs,
    orphanNodeIds,
    unreachableFromMainGate,
  };
}
