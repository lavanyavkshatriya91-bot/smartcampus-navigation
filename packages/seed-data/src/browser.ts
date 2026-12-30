import {
  CampusBundleSchema,
  type CampusBundle,
  type OccupancySnapshot,
} from '@scn/shared-types';
import campusRaw from './data/campus.json';
import buildingsRaw from './data/buildings.json';
import floorsRaw from './data/floors.json';
import outdoorZonesRaw from './data/outdoorZones.json';
import roomsRaw from './data/rooms.json';
import peopleRaw from './data/people.json';
import graphRaw from './data/graph.json';
import closuresRaw from './data/closures.json';
import eventsRaw from './data/events.json';
import qrAnchorsRaw from './data/qrAnchors.json';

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
