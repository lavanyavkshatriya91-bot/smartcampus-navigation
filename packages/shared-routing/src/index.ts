import {
  lngLatToEnu,
  type Building,
  type CampusGraph,
  type CampusOrigin,
  type Closure,
  type NavEdge,
  type NavNode,
  type OccupancySnapshot,
  type RoomPoi,
  type RoutePoint,
  type RouteProfile,
  type RouteResult,
  type RouteStep,
  type RouteStopRef,
  type RouteWarning,
} from '@scn/shared-types';

export interface RouterInput {
  graph: CampusGraph;
  closures?: Closure[];
  occupancy?: OccupancySnapshot;
  rooms?: RoomPoi[];
  buildings?: Building[];
  origin?: CampusOrigin;
  graphVersion?: number;
}

export interface BlockedClosureInfo {
  id: string;
  title: string;
  reason: string;
  targetType: Closure['targetType'];
  targetId: string;
}

export class RouteBlockedError extends Error {
  readonly code = 'ROUTE_BLOCKED' as const;
  readonly profile: RouteProfile;
  readonly blockingClosures: BlockedClosureInfo[];
  readonly availableAlternatives: RouteProfile[];

  constructor(
    message: string,
    profile: RouteProfile,
    blockingClosures: BlockedClosureInfo[],
    availableAlternatives: RouteProfile[]
  ) {
    super(message);
    this.name = 'RouteBlockedError';
    this.profile = profile;
    this.blockingClosures = blockingClosures;
    this.availableAlternatives = availableAlternatives;
  }
}

export class RouteStopNotFoundError extends Error {
  readonly code = 'STOP_NOT_FOUND' as const;

  constructor(message: string) {
    super(message);
    this.name = 'RouteStopNotFoundError';
  }
}

interface AdjEdge {
  edge: NavEdge;
  from: string;
  to: string;
}

interface AStarResult {
  nodeIds: string[];
  edges: NavEdge[];
  totalCost: number;
}

const ALL_PROFILES: RouteProfile[] = ['shortest', 'step_free', 'covered', 'least_crowded'];

function baseWalkingSpeed(profile: RouteProfile): number {
  return profile === 'step_free' ? 1.0 : 1.35;
}

function transitionPenaltyS(edge: NavEdge): number {
  if (edge.edgeType === 'lift') return 25;
  if (edge.edgeType === 'stairs') return 12;
  return 0;
}

function getEdgeBaseDurationS(edge: NavEdge, profile: RouteProfile): number {
  const speed = baseWalkingSpeed(profile) * (edge.speedFactor || 1.0);
  return edge.lengthM / speed + transitionPenaltyS(edge);
}

function isClosureActiveNow(c: Closure, nowMs: number): boolean {
  if (!c.isActive) return false;
  const start = Date.parse(c.startsAt);
  const end = Date.parse(c.endsAt);
  if (Number.isFinite(start) && nowMs < start) return false;
  if (Number.isFinite(end) && nowMs > end) return false;
  return true;
}

function euclidean3D(a: NavNode, b: NavNode): number {
  const dx = a.xM - b.xM;
  const dy = a.yM - b.yM;
  const dz = a.zM - b.zM;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function compassDirection(from: NavNode, to: NavNode): string {
  const dx = to.xM - from.xM;
  const dy = to.yM - from.yM;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return 'ahead';
  const angle = (Math.atan2(dx, dy) * 180) / Math.PI; // 0 = north, 90 = east
  const norm = (angle + 360) % 360;
  if (norm < 22.5 || norm >= 337.5) return 'north';
  if (norm < 67.5) return 'northeast';
  if (norm < 112.5) return 'east';
  if (norm < 157.5) return 'southeast';
  if (norm < 202.5) return 'south';
  if (norm < 247.5) return 'southwest';
  if (norm < 292.5) return 'west';
  return 'northwest';
}

export class CampusRouter {
  private readonly nodeById = new Map<string, NavNode>();
  private readonly adjacency = new Map<string, AdjEdge[]>();
  private readonly roomById = new Map<string, RoomPoi>();
  private readonly roomByNodeId = new Map<string, RoomPoi>();
  private readonly buildingById = new Map<string, Building>();
  private readonly closures: Closure[];
  private readonly occupancy?: OccupancySnapshot;
  private readonly origin?: CampusOrigin;
  private readonly graphVersion: number;

  constructor(input: RouterInput) {
    this.closures = input.closures ?? [];
    this.occupancy = input.occupancy;
    this.origin = input.origin;
    this.graphVersion = input.graphVersion ?? 1;

    for (const node of input.graph.nodes) {
      this.nodeById.set(node.id, node);
      this.adjacency.set(node.id, []);
    }

    for (const edge of input.graph.edges) {
      if (!this.nodeById.has(edge.fromNodeId) || !this.nodeById.has(edge.toNodeId)) continue;
      this.adjacency.get(edge.fromNodeId)!.push({
        edge,
        from: edge.fromNodeId,
        to: edge.toNodeId,
      });
      if (edge.isBidirectional) {
        this.adjacency.get(edge.toNodeId)!.push({
          edge,
          from: edge.toNodeId,
          to: edge.fromNodeId,
        });
      }
    }

    for (const room of input.rooms ?? []) {
      this.roomById.set(room.id, room);
      this.roomByNodeId.set(room.navNodeId, room);
    }

    for (const b of input.buildings ?? []) {
      this.buildingById.set(b.id, b);
    }
  }

  private resolveStopNodeId(stop: RouteStopRef): string {
    if (stop.type === 'node') {
      if (!this.nodeById.has(stop.id)) {
        throw new RouteStopNotFoundError(`Navigation node not found: ${stop.id}`);
      }
      return stop.id;
    }

    if (stop.type === 'room') {
      const room = this.roomById.get(stop.id);
      if (!room) {
        throw new RouteStopNotFoundError(`Room/POI not found: ${stop.id}`);
      }
      if (!this.nodeById.has(room.navNodeId)) {
        throw new RouteStopNotFoundError(`Room ${room.code} links to missing node ${room.navNodeId}`);
      }
      return room.navNodeId;
    }

    if (!this.origin) {
      throw new RouteStopNotFoundError('Campus origin required to resolve GPS stop.');
    }
    const { xM, yM } = lngLatToEnu(stop.lng, stop.lat, this.origin);
    let bestId: string | null = null;
    let bestDist = Infinity;
    for (const node of this.nodeById.values()) {
      if (stop.floorLevel !== undefined && node.floorLevel !== stop.floorLevel) continue;
      if (stop.floorLevel === undefined && node.isIndoor) continue;
      const d = Math.hypot(node.xM - xM, node.yM - yM);
      if (d < bestDist) {
        bestDist = d;
        bestId = node.id;
      }
    }
    if (!bestId) {
      throw new RouteStopNotFoundError('Could not snap GPS location to a campus walkway.');
    }
    return bestId;
  }

  private getBlockedSets(nowMs: number): {
    blockedEdges: Map<string, BlockedClosureInfo>;
    blockedNodes: Map<string, BlockedClosureInfo>;
    advisoryEdges: Map<string, BlockedClosureInfo>;
    advisoryNodes: Map<string, BlockedClosureInfo>;
  } {
    const blockedEdges = new Map<string, BlockedClosureInfo>();
    const blockedNodes = new Map<string, BlockedClosureInfo>();
    const advisoryEdges = new Map<string, BlockedClosureInfo>();
    const advisoryNodes = new Map<string, BlockedClosureInfo>();

    for (const c of this.closures) {
      if (!isClosureActiveNow(c, nowMs)) continue;
      const info: BlockedClosureInfo = {
        id: c.id,
        title: c.title,
        reason: c.reason,
        targetType: c.targetType,
        targetId: c.targetId,
      };
      const targetEdges = c.severity === 'blocked' ? blockedEdges : advisoryEdges;
      const targetNodes = c.severity === 'blocked' ? blockedNodes : advisoryNodes;

      if (c.targetType === 'edge') {
        targetEdges.set(c.targetId, info);
      } else if (c.targetType === 'node') {
        targetNodes.set(c.targetId, info);
      } else if (c.targetType === 'room') {
        const room = this.roomById.get(c.targetId);
        if (room) targetNodes.set(room.navNodeId, info);
      } else if (c.targetType === 'floor') {
        for (const node of this.nodeById.values()) {
          if (node.floorId === c.targetId) targetNodes.set(node.id, info);
        }
      } else if (c.targetType === 'building') {
        for (const node of this.nodeById.values()) {
          if (node.buildingId === c.targetId) targetNodes.set(node.id, info);
        }
      }
    }

    return { blockedEdges, blockedNodes, advisoryEdges, advisoryNodes };
  }

  private edgeCost(edge: NavEdge, profile: RouteProfile): number | null {
    if (profile === 'step_free' && (!edge.isStepFree || edge.edgeType === 'stairs')) {
      return null;
    }

    const baseS = getEdgeBaseDurationS(edge, profile);

    if (profile === 'shortest') {
      return baseS;
    }

    if (profile === 'step_free') {
      const liftBonus = edge.edgeType === 'lift' || edge.edgeType === 'ramp' ? 0.92 : 1.0;
      const widthBonus = edge.widthM >= 2.5 ? 0.96 : 1.0;
      return baseS * liftBonus * widthBonus;
    }

    if (profile === 'covered') {
      const exposedMultiplier = !edge.isCovered && !edge.isIndoor ? 3.2 : 1.0;
      return baseS * exposedMultiplier;
    }

    // least_crowded
    const crowd = this.occupancy?.byEdgeId[edge.id] ?? 0.25;
    return baseS * (1.0 + crowd * 2.2);
  }

  private runAStar(
    startId: string,
    endId: string,
    profile: RouteProfile,
    blockedEdges: Map<string, BlockedClosureInfo>,
    blockedNodes: Map<string, BlockedClosureInfo>,
    ignoreClosures = false
  ): AStarResult | null {
    if (!ignoreClosures && (blockedNodes.has(startId) || blockedNodes.has(endId))) {
      return null;
    }

    const endNode = this.nodeById.get(endId)!;
    const gScore = new Map<string, number>([[startId, 0]]);
    const fScore = new Map<string, number>([
      [startId, euclidean3D(this.nodeById.get(startId)!, endNode) / 1.5],
    ]);
    const cameFrom = new Map<string, { prevId: string; edge: NavEdge }>();
    const openSet = new Set<string>([startId]);
    const closedSet = new Set<string>();

    while (openSet.size > 0) {
      let current = '';
      let bestF = Infinity;
      for (const id of openSet) {
        const f = fScore.get(id) ?? Infinity;
        if (f < bestF) {
          bestF = f;
          current = id;
        }
      }

      if (current === endId) {
        const nodeIds: string[] = [current];
        const edges: NavEdge[] = [];
        let cursor = current;
        while (cameFrom.has(cursor)) {
          const step = cameFrom.get(cursor)!;
          edges.push(step.edge);
          nodeIds.push(step.prevId);
          cursor = step.prevId;
        }
        nodeIds.reverse();
        edges.reverse();
        return { nodeIds, edges, totalCost: gScore.get(endId)! };
      }

      openSet.delete(current);
      closedSet.add(current);

      const neighbors = this.adjacency.get(current) ?? [];
      for (const adj of neighbors) {
        if (closedSet.has(adj.to)) continue;
        if (!ignoreClosures) {
          if (blockedEdges.has(adj.edge.id)) continue;
          if (blockedNodes.has(adj.to)) continue;
        }

        const cost = this.edgeCost(adj.edge, profile);
        if (cost === null) continue;

        const tentativeG = (gScore.get(current) ?? Infinity) + cost;
        if (tentativeG < (gScore.get(adj.to) ?? Infinity)) {
          cameFrom.set(adj.to, { prevId: current, edge: adj.edge });
          gScore.set(adj.to, tentativeG);
          const h = euclidean3D(this.nodeById.get(adj.to)!, endNode) / 1.5;
          fScore.set(adj.to, tentativeG + h);
          openSet.add(adj.to);
        }
      }
    }

    return null;
  }

  private buildSteps(
    nodeIds: string[],
    edges: NavEdge[],
    profile: RouteProfile,
    endLabel: string
  ): RouteStep[] {
    const steps: RouteStep[] = [];
    if (edges.length === 0) {
      const node = this.nodeById.get(nodeIds[0])!;
      steps.push({
        index: 0,
        instructionKey: 'step.already_here',
        instruction: `You are already at ${endLabel}.`,
        distanceM: 0,
        durationS: 0,
        edgeType: 'walkway',
        isCovered: node.isIndoor,
        isStepFree: true,
        floorLevel: node.floorLevel,
        anchorNodeId: node.id,
        endNodeId: node.id,
        buildingId: node.buildingId,
      });
      return steps;
    }

    let i = 0;
    while (i < edges.length) {
      const edge = edges[i];
      const fromNode = this.nodeById.get(nodeIds[i])!;
      const toNode = this.nodeById.get(nodeIds[i + 1])!;
      const durationS = Math.round(getEdgeBaseDurationS(edge, profile));
      const crowd = this.occupancy?.byEdgeId[edge.id];

      // Vertical transitions stay individual clear steps
      if (edge.edgeType === 'lift' || edge.edgeType === 'stairs') {
        const direction = toNode.floorLevel > fromNode.floorLevel ? 'up' : 'down';
        const label = edge.label || (edge.edgeType === 'lift' ? 'the lift' : 'the stairs');
        steps.push({
          index: steps.length,
          instructionKey: edge.edgeType === 'lift' ? 'step.take_lift' : 'step.take_stairs',
          instruction: `Take ${label} ${direction} from Floor ${fromNode.floorLevel} to Floor ${toNode.floorLevel}.`,
          distanceM: round1(edge.lengthM),
          durationS,
          edgeType: edge.edgeType,
          isCovered: edge.isCovered,
          isStepFree: edge.isStepFree,
          floorLevel: fromNode.floorLevel,
          fromFloor: fromNode.floorLevel,
          toFloor: toNode.floorLevel,
          anchorNodeId: fromNode.id,
          endNodeId: toNode.id,
          buildingId: toNode.buildingId,
          crowdLevel: crowd,
        });
        i += 1;
        continue;
      }

      // Skybridge gets its own highlighted step
      if (edge.edgeType === 'skybridge') {
        const targetBldg = toNode.buildingId ? this.buildingById.get(toNode.buildingId) : undefined;
        steps.push({
          index: steps.length,
          instructionKey: 'step.cross_skybridge',
          instruction: `Cross ${edge.label ?? 'the Floor 2 Skybridge'} (${Math.round(edge.lengthM)} m)${
            targetBldg ? ` into Block ${targetBldg.code}` : ''
          }.`,
          distanceM: round1(edge.lengthM),
          durationS,
          edgeType: 'skybridge',
          isCovered: true,
          isStepFree: edge.isStepFree,
          floorLevel: fromNode.floorLevel,
          anchorNodeId: fromNode.id,
          endNodeId: toNode.id,
          buildingId: toNode.buildingId,
          crowdLevel: crowd,
        });
        i += 1;
        continue;
      }

      // Group consecutive same-floor walking segments within the same indoor/outdoor context
      let groupDist = edge.lengthM;
      let groupDur = durationS;
      let groupCovered = edge.isCovered || edge.isIndoor;
      let groupStepFree = edge.isStepFree;
      let groupEndIdx = i + 1;
      let primaryLabel = edge.label ?? '';
      let maxCrowd = crowd ?? 0;
      let hasCrowd = crowd !== undefined;

      while (groupEndIdx < edges.length) {
        const nextEdge = edges[groupEndIdx];
        const nextFrom = this.nodeById.get(nodeIds[groupEndIdx])!;
        const nextTo = this.nodeById.get(nodeIds[groupEndIdx + 1])!;
        if (
          nextEdge.edgeType === 'lift' ||
          nextEdge.edgeType === 'stairs' ||
          nextEdge.edgeType === 'skybridge' ||
          nextFrom.floorLevel !== fromNode.floorLevel ||
          nextTo.buildingId !== toNode.buildingId ||
          nextEdge.isIndoor !== edge.isIndoor
        ) {
          break;
        }
        groupDist += nextEdge.lengthM;
        groupDur += Math.round(getEdgeBaseDurationS(nextEdge, profile));
        groupCovered = groupCovered && (nextEdge.isCovered || nextEdge.isIndoor);
        groupStepFree = groupStepFree && nextEdge.isStepFree;
        if (!primaryLabel && nextEdge.label) primaryLabel = nextEdge.label;
        const nc = this.occupancy?.byEdgeId[nextEdge.id];
        if (nc !== undefined) {
          hasCrowd = true;
          maxCrowd = Math.max(maxCrowd, nc);
        }
        groupEndIdx += 1;
      }

      const endNode = this.nodeById.get(nodeIds[groupEndIdx])!;
      const dir = compassDirection(fromNode, endNode);
      const via = primaryLabel ? ` along ${primaryLabel}` : '';
      const distLabel = `${Math.round(groupDist)} m`;
      const isFinal = groupEndIdx === edges.length;
      const destText = isFinal ? endLabel : endNode.label;
      const coveredNote =
        !edge.isIndoor && groupCovered ? ' (covered)' : '';

      steps.push({
        index: steps.length,
        instructionKey: edge.isIndoor ? 'step.walk_indoor' : 'step.walk_outdoor',
        instruction: `Walk ${dir} ${distLabel}${via}${coveredNote} toward ${destText}.`,
        distanceM: round1(groupDist),
        durationS: groupDur,
        edgeType: edge.edgeType,
        isCovered: groupCovered,
        isStepFree: groupStepFree,
        floorLevel: fromNode.floorLevel,
        anchorNodeId: fromNode.id,
        endNodeId: endNode.id,
        buildingId: endNode.buildingId,
        crowdLevel: hasCrowd ? maxCrowd : undefined,
      });

      i = groupEndIdx;
    }

    // Add concise arrival note on the last step's target
    const destNode = this.nodeById.get(nodeIds[nodeIds.length - 1])!;
    steps.push({
      index: steps.length,
      instructionKey: 'step.arrive',
      instruction: `Arrive at ${endLabel} (Floor ${destNode.floorLevel}).`,
      distanceM: 0,
      durationS: 0,
      edgeType: 'doorway',
      isCovered: destNode.isIndoor,
      isStepFree: true,
      floorLevel: destNode.floorLevel,
      anchorNodeId: destNode.id,
      endNodeId: destNode.id,
      buildingId: destNode.buildingId,
    });

    return steps;
  }

  public computeRoute(
    start: RouteStopRef,
    end: RouteStopRef,
    profile: RouteProfile = 'shortest',
    nowIso?: string
  ): RouteResult {
    const t0 = performance.now();
    const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
    const startId = this.resolveStopNodeId(start);
    const endId = this.resolveStopNodeId(end);

    const { blockedEdges, blockedNodes, advisoryEdges, advisoryNodes } = this.getBlockedSets(nowMs);
    const result = this.runAStar(startId, endId, profile, blockedEdges, blockedNodes, false);

    if (!result) {
      // Determine which closures actually stand on the unblocked path
      const baseline = this.runAStar(startId, endId, profile, blockedEdges, blockedNodes, true);
      const blockingClosures: BlockedClosureInfo[] = [];
      const seenClosureIds = new Set<string>();

      const record = (info?: BlockedClosureInfo) => {
        if (info && !seenClosureIds.has(info.id)) {
          seenClosureIds.add(info.id);
          blockingClosures.push(info);
        }
      };

      if (baseline) {
        for (const edge of baseline.edges) record(blockedEdges.get(edge.id));
        for (const nid of baseline.nodeIds) record(blockedNodes.get(nid));
      } else {
        for (const info of blockedEdges.values()) record(info);
        for (const info of blockedNodes.values()) record(info);
      }

      const availableAlternatives = ALL_PROFILES.filter(
        (alt) => alt !== profile && this.runAStar(startId, endId, alt, blockedEdges, blockedNodes, false) !== null
      );

      const reasonNames = blockingClosures.map((c) => `"${c.title}"`).join(', ');
      const altHint =
        availableAlternatives.length > 0
          ? ` Alternative profile available: ${availableAlternatives.join(', ')}.`
          : ' No alternate route is currently open.';

      throw new RouteBlockedError(
        blockingClosures.length > 0
          ? `No ${profile.replace('_', '-')} route is available because ${reasonNames} blocks all valid paths.${altHint}`
          : `No ${profile.replace('_', '-')} route exists between the selected locations.${altHint}`,
        profile,
        blockingClosures,
        availableAlternatives
      );
    }

    // Build points
    const points: RoutePoint[] = result.nodeIds.map((nid, idx) => {
      const node = this.nodeById.get(nid)!;
      const prevEdge = idx > 0 ? result.edges[idx - 1] : undefined;
      return {
        nodeId: node.id,
        xM: node.xM,
        yM: node.yM,
        zM: node.zM,
        floorLevel: node.floorLevel,
        buildingId: node.buildingId,
        isIndoor: node.isIndoor,
        isCovered: prevEdge ? prevEdge.isCovered || prevEdge.isIndoor : node.isIndoor,
        edgeTypeFromPrev: prevEdge?.edgeType,
        edgeIdFromPrev: prevEdge?.id,
        crowdLevelFromPrev: prevEdge ? this.occupancy?.byEdgeId[prevEdge.id] : undefined,
      };
    });

    // Aggregate metrics
    let distanceM = 0;
    let etaSeconds = 0;
    let coveredM = 0;
    let floorChanges = 0;
    let crowdSum = 0;
    let crowdWeight = 0;
    let isStepFree = true;

    for (let idx = 0; idx < result.edges.length; idx++) {
      const edge = result.edges[idx];
      const fromNode = this.nodeById.get(result.nodeIds[idx])!;
      const toNode = this.nodeById.get(result.nodeIds[idx + 1])!;
      distanceM += edge.lengthM;
      etaSeconds += getEdgeBaseDurationS(edge, profile);
      if (edge.isCovered || edge.isIndoor) coveredM += edge.lengthM;
      if (fromNode.floorLevel !== toNode.floorLevel) floorChanges += 1;
      if (!edge.isStepFree || edge.edgeType === 'stairs') isStepFree = false;
      const c = this.occupancy?.byEdgeId[edge.id];
      if (c !== undefined) {
        crowdSum += c * Math.max(edge.lengthM, 1);
        crowdWeight += Math.max(edge.lengthM, 1);
      }
    }

    // Detect closure detour vs unblocked baseline
    const warnings: RouteWarning[] = [];
    if (blockedEdges.size > 0 || blockedNodes.size > 0) {
      const unblocked = this.runAStar(startId, endId, profile, blockedEdges, blockedNodes, true);
      if (unblocked) {
        const hitClosures: BlockedClosureInfo[] = [];
        const seen = new Set<string>();
        for (const e of unblocked.edges) {
          const info = blockedEdges.get(e.id);
          if (info && !seen.has(info.id)) {
            seen.add(info.id);
            hitClosures.push(info);
          }
        }
        for (const nid of unblocked.nodeIds) {
          const info = blockedNodes.get(nid);
          if (info && !seen.has(info.id)) {
            seen.add(info.id);
            hitClosures.push(info);
          }
        }
        for (const info of hitClosures) {
          warnings.push({
            type: 'closure_detour',
            message: `Detouring around "${info.title}". ${info.reason}`,
          });
        }
      }
    }

    // Advisory notices on active path
    const seenAdvisory = new Set<string>();
    for (const e of result.edges) {
      const adv = advisoryEdges.get(e.id);
      if (adv && !seenAdvisory.has(adv.id)) {
        seenAdvisory.add(adv.id);
        warnings.push({
          type: 'fallback_notice',
          message: `Advisory on route: ${adv.title} — ${adv.reason}`,
        });
      }
    }
    for (const nid of result.nodeIds) {
      const adv = advisoryNodes.get(nid);
      if (adv && !seenAdvisory.has(adv.id)) {
        seenAdvisory.add(adv.id);
        warnings.push({
          type: 'fallback_notice',
          message: `Advisory on route: ${adv.title} — ${adv.reason}`,
        });
      }
    }

    const endRoom = end.type === 'room' ? this.roomById.get(end.id) : this.roomByNodeId.get(endId);
    const endLabel = endRoom
      ? `${endRoom.name} (${endRoom.code})`
      : this.nodeById.get(endId)!.label;

    const steps = this.buildSteps(result.nodeIds, result.edges, profile, endLabel);

    return {
      graphVersion: this.graphVersion,
      profile,
      distanceM: round1(distanceM),
      etaSeconds: Math.round(etaSeconds),
      floorChanges,
      avgCrowdLevel: crowdWeight > 0 ? round2(crowdSum / crowdWeight) : 0.25,
      coveredPercent: distanceM > 0 ? Math.round((coveredM / distanceM) * 100) : 100,
      isStepFree,
      isSimulatedCrowd: Boolean(this.occupancy?.isSimulated),
      computeTimeMs: round2(performance.now() - t0),
      usedEdgeIds: result.edges.map((e) => e.id),
      usedNodeIds: result.nodeIds,
      warnings,
      points,
      steps,
    };
  }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeRoute(
  input: RouterInput,
  start: RouteStopRef,
  end: RouteStopRef,
  profile: RouteProfile = 'shortest',
  nowIso?: string
): RouteResult {
  const router = new CampusRouter(input);
  return router.computeRoute(start, end, profile, nowIso);
}
