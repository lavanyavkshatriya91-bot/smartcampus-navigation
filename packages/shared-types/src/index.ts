import { z } from 'zod';

// ---- Coordinate Helpers (Local ENU meters <-> WGS84 [lng, lat]) ----
export const CampusOriginSchema = z.object({
  lat: z.number(),
  lng: z.number(),
  altM: z.number().default(0),
});
export type CampusOrigin = z.infer<typeof CampusOriginSchema>;

const METERS_PER_DEG_LAT = 110574;

export function enuToLngLat(xM: number, yM: number, origin: CampusOrigin): [number, number] {
  const metersPerDegLng = 111320 * Math.cos((origin.lat * Math.PI) / 180);
  const lng = origin.lng + xM / metersPerDegLng;
  const lat = origin.lat + yM / METERS_PER_DEG_LAT;
  return [lng, lat];
}

export function lngLatToEnu(lng: number, lat: number, origin: CampusOrigin): { xM: number; yM: number } {
  const metersPerDegLng = 111320 * Math.cos((origin.lat * Math.PI) / 180);
  return {
    xM: (lng - origin.lng) * metersPerDegLng,
    yM: (lat - origin.lat) * METERS_PER_DEG_LAT,
  };
}

// ---- Core Enums ----
export const RouteProfileSchema = z.enum(['shortest', 'step_free', 'covered', 'least_crowded']);
export type RouteProfile = z.infer<typeof RouteProfileSchema>;

export const NodeTypeSchema = z.enum([
  'corridor',
  'junction',
  'entrance',
  'room_door',
  'stair_landing',
  'lift_landing',
  'ramp_landing',
  'outdoor_waypoint',
  'skybridge',
  'parking',
  'assembly_point',
]);
export type NodeType = z.infer<typeof NodeTypeSchema>;

export const EdgeTypeSchema = z.enum([
  'walkway',
  'corridor',
  'doorway',
  'stairs',
  'lift',
  'ramp',
  'skybridge',
  'crosswalk',
]);
export type EdgeType = z.infer<typeof EdgeTypeSchema>;

export const RoomCategorySchema = z.enum([
  'classroom',
  'lab',
  'office',
  'canteen',
  'coffee',
  'library',
  'study_room',
  'auditorium',
  'seminar_hall',
  'washroom',
  'first_aid',
  'help_desk',
  'parking',
  'assembly_point',
  'entrance',
  'exit',
  'other',
]);
export type RoomCategory = z.infer<typeof RoomCategorySchema>;

export const UserRoleSchema = z.enum(['student', 'staff', 'admin']);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const ClosureSeveritySchema = z.enum(['blocked', 'advisory']);
export type ClosureSeverity = z.infer<typeof ClosureSeveritySchema>;

export const ClosureTargetTypeSchema = z.enum(['edge', 'node', 'room', 'building', 'floor']);
export type ClosureTargetType = z.infer<typeof ClosureTargetTypeSchema>;

// ---- Campus Entities ----
export const Point2DSchema = z.object({ x: z.number(), y: z.number() });
export type Point2D = z.infer<typeof Point2DSchema>;

export const CampusSchema = z.object({
  id: z.string(),
  name: z.string(),
  shortName: z.string(),
  origin: CampusOriginSchema,
  boundsM: z.object({
    minX: z.number(),
    maxX: z.number(),
    minY: z.number(),
    maxY: z.number(),
  }),
  graphVersion: z.number().int().nonnegative(),
  dataNotice: z.string(),
});
export type Campus = z.infer<typeof CampusSchema>;

export const BuildingSchema = z.object({
  id: z.string(),
  campusId: z.string(),
  code: z.string(),
  name: z.string(),
  category: z.string(),
  description: z.string(),
  footprintM: z.array(Point2DSchema).min(3),
  heightM: z.number().positive(),
  floors: z.number().int().positive(),
  hasLift: z.boolean(),
  isAccessible: z.boolean(),
  color: z.string(),
  hours: z.string(),
});
export type Building = z.infer<typeof BuildingSchema>;

export const FloorSchema = z.object({
  id: z.string(),
  buildingId: z.string(),
  levelNumber: z.number().int(),
  label: z.string(),
  elevationM: z.number(),
  outlineM: z.array(Point2DSchema).min(3),
});
export type Floor = z.infer<typeof FloorSchema>;

export const RoomPoiSchema = z.object({
  id: z.string(),
  buildingId: z.string().nullable(),
  floorId: z.string().nullable(),
  floorLevel: z.number().int(),
  navNodeId: z.string(),
  code: z.string(),
  name: z.string(),
  category: RoomCategorySchema,
  department: z.string().nullable(),
  aliases: z.array(z.string()),
  centerM: Point2DSchema,
  polygonM: z.array(Point2DSchema).min(3),
  isAccessible: z.boolean(),
  capacity: z.number().int().nonnegative().optional(),
  hours: z.string(),
  isEmergencyTarget: z.boolean().optional(),
  isFreeRoomCandidate: z.boolean().optional(),
});
export type RoomPoi = z.infer<typeof RoomPoiSchema>;

export const OutdoorZoneSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['plaza', 'lawn', 'covered_arcade', 'parking', 'assembly_point']),
  polygonM: z.array(Point2DSchema).min(3),
  isCovered: z.boolean().optional(),
});
export type OutdoorZone = z.infer<typeof OutdoorZoneSchema>;

export const PersonEntrySchema = z.object({
  id: z.string(),
  fullName: z.string(),
  title: z.string(),
  department: z.string(),
  email: z.string(),
  roomId: z.string(),
  aliases: z.array(z.string()),
});
export type PersonEntry = z.infer<typeof PersonEntrySchema>;

export const NavNodeSchema = z.object({
  id: z.string(),
  buildingId: z.string().nullable(),
  floorId: z.string().nullable(),
  floorLevel: z.number().int(),
  nodeType: NodeTypeSchema,
  xM: z.number(),
  yM: z.number(),
  zM: z.number(),
  label: z.string(),
  isAccessible: z.boolean(),
  isIndoor: z.boolean(),
});
export type NavNode = z.infer<typeof NavNodeSchema>;

export const NavEdgeSchema = z.object({
  id: z.string(),
  fromNodeId: z.string(),
  toNodeId: z.string(),
  edgeType: EdgeTypeSchema,
  lengthM: z.number().nonnegative(),
  isBidirectional: z.boolean().default(true),
  isStepFree: z.boolean(),
  isCovered: z.boolean(),
  isIndoor: z.boolean(),
  speedFactor: z.number().positive().default(1.0),
  widthM: z.number().positive().default(2.0),
  label: z.string().optional(),
});
export type NavEdge = z.infer<typeof NavEdgeSchema>;

export const CampusGraphSchema = z.object({
  nodes: z.array(NavNodeSchema),
  edges: z.array(NavEdgeSchema),
});
export type CampusGraph = z.infer<typeof CampusGraphSchema>;

export const ClosureSchema = z.object({
  id: z.string(),
  targetType: ClosureTargetTypeSchema,
  targetId: z.string(),
  title: z.string(),
  reason: z.string(),
  severity: ClosureSeveritySchema,
  startsAt: z.string(),
  endsAt: z.string(),
  isActive: z.boolean(),
});
export type Closure = z.infer<typeof ClosureSchema>;

export const CampusEventSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  buildingId: z.string(),
  roomId: z.string(),
  organizer: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  category: z.string(),
  isActive: z.boolean(),
});
export type CampusEvent = z.infer<typeof CampusEventSchema>;

export const QrAnchorSchema = z.object({
  id: z.string(),
  shortCode: z.string(),
  navNodeId: z.string(),
  buildingId: z.string().nullable(),
  floorLevel: z.number().int(),
  headingDeg: z.number(),
  mountDescription: z.string(),
  isActive: z.boolean(),
});
export type QrAnchor = z.infer<typeof QrAnchorSchema>;

// ---- Simulated Occupancy ----
export const OccupancySnapshotSchema = z.object({
  timestamp: z.string(),
  isSimulated: z.literal(true),
  label: z.string(),
  byRoomId: z.record(z.string(), z.number().min(0).max(1)),
  byEdgeId: z.record(z.string(), z.number().min(0).max(1)),
  byBuildingId: z.record(z.string(), z.number().min(0).max(1)),
  parkingAvailable: z.record(
    z.string(),
    z.object({ available: z.number().int().nonnegative(), total: z.number().int().positive() })
  ),
});
export type OccupancySnapshot = z.infer<typeof OccupancySnapshotSchema>;

// ---- Routing Contracts ----
export const RouteStopRefSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('node'), id: z.string() }),
  z.object({ type: z.literal('room'), id: z.string() }),
  z.object({ type: z.literal('gps'), lat: z.number(), lng: z.number(), floorLevel: z.number().int().optional() }),
]);
export type RouteStopRef = z.infer<typeof RouteStopRefSchema>;

export const RouteStepSchema = z.object({
  index: z.number().int().nonnegative(),
  instructionKey: z.string(),
  instruction: z.string(),
  distanceM: z.number().nonnegative(),
  durationS: z.number().nonnegative(),
  edgeType: EdgeTypeSchema,
  isCovered: z.boolean(),
  isStepFree: z.boolean(),
  floorLevel: z.number().int(),
  fromFloor: z.number().int().optional(),
  toFloor: z.number().int().optional(),
  anchorNodeId: z.string(),
  endNodeId: z.string(),
  buildingId: z.string().nullable(),
  crowdLevel: z.number().min(0).max(1).optional(),
  legIndex: z.number().int().nonnegative().optional(),
});
export type RouteStep = z.infer<typeof RouteStepSchema>;

export const RoutePointSchema = z.object({
  nodeId: z.string(),
  xM: z.number(),
  yM: z.number(),
  zM: z.number(),
  floorLevel: z.number().int(),
  buildingId: z.string().nullable(),
  isIndoor: z.boolean(),
  isCovered: z.boolean().optional(),
  edgeTypeFromPrev: EdgeTypeSchema.optional(),
  edgeIdFromPrev: z.string().optional(),
  crowdLevelFromPrev: z.number().min(0).max(1).optional(),
});
export type RoutePoint = z.infer<typeof RoutePointSchema>;

export const RouteWarningSchema = z.object({
  type: z.enum(['closure_detour', 'crowd_detour', 'evacuation_no_lift', 'fallback_notice']),
  message: z.string(),
  isSimulated: z.boolean().optional(),
});
export type RouteWarning = z.infer<typeof RouteWarningSchema>;

export const RouteResultSchema = z.object({
  graphVersion: z.number().int(),
  profile: RouteProfileSchema,
  distanceM: z.number().nonnegative(),
  etaSeconds: z.number().nonnegative(),
  floorChanges: z.number().int().nonnegative(),
  avgCrowdLevel: z.number().min(0).max(1),
  coveredPercent: z.number().min(0).max(100),
  isStepFree: z.boolean(),
  isSimulatedCrowd: z.boolean(),
  computeTimeMs: z.number().nonnegative(),
  usedEdgeIds: z.array(z.string()),
  usedNodeIds: z.array(z.string()),
  stopOrder: z.array(z.string()).optional(),
  warnings: z.array(RouteWarningSchema),
  points: z.array(RoutePointSchema),
  steps: z.array(RouteStepSchema),
});
export type RouteResult = z.infer<typeof RouteResultSchema>;

export const RouteRequestSchema = z.object({
  start: RouteStopRefSchema,
  end: RouteStopRefSchema,
  profile: RouteProfileSchema.default('shortest'),
});
export type RouteRequest = z.infer<typeof RouteRequestSchema>;

export const MultiStopRequestSchema = z.object({
  start: RouteStopRefSchema,
  stops: z.array(RouteStopRefSchema).min(1).max(6),
  profile: RouteProfileSchema.default('shortest'),
  optimizeOrder: z.boolean().default(true),
});
export type MultiStopRequest = z.infer<typeof MultiStopRequestSchema>;

// ---- Search ----
export const SearchResultItemSchema = z.object({
  id: z.string(),
  entityType: z.enum(['room', 'building', 'person', 'event']),
  title: z.string(),
  subtitle: z.string(),
  category: z.string(),
  buildingId: z.string().nullable(),
  floorLevel: z.number().int().nullable(),
  navNodeId: z.string(),
  roomId: z.string().nullable(),
  isAccessible: z.boolean(),
  score: z.number(),
  badge: z.string().optional(),
  occupancy: z.number().min(0).max(1).optional(),
  isSimulatedOccupancy: z.boolean().optional(),
});
export type SearchResultItem = z.infer<typeof SearchResultItemSchema>;

// ---- Auth ----
export const AuthUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string(),
  role: UserRoleSchema,
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

// ---- Full Campus Bundle (for offline PWA & fast initial load) ----
export const CampusBundleSchema = z.object({
  campus: CampusSchema,
  buildings: z.array(BuildingSchema),
  floors: z.array(FloorSchema),
  outdoorZones: z.array(OutdoorZoneSchema),
  rooms: z.array(RoomPoiSchema),
  people: z.array(PersonEntrySchema),
  graph: CampusGraphSchema,
  closures: z.array(ClosureSchema),
  events: z.array(CampusEventSchema),
  qrAnchors: z.array(QrAnchorSchema),
  occupancy: OccupancySnapshotSchema,
});
export type CampusBundle = z.infer<typeof CampusBundleSchema>;

// ---- WebSocket Messages ----
export const WsServerMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('connected'), graphVersion: z.number().int() }),
  z.object({ type: z.literal('occupancy.updated'), payload: OccupancySnapshotSchema }),
  z.object({ type: z.literal('closure.updated'), closures: z.array(ClosureSchema), graphVersion: z.number().int() }),
  z.object({ type: z.literal('event.updated'), events: z.array(CampusEventSchema) }),
  z.object({ type: z.literal('pong'), ts: z.number() }),
]);
export type WsServerMessage = z.infer<typeof WsServerMessageSchema>;
