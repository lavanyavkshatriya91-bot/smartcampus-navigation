import { loadSeedBundle } from '@scn/seed-data';
import type {
  Building,
  CampusBundle,
  CampusEvent,
  CampusGraph,
  CampusOrigin,
  Closure,
  OccupancySnapshot,
  RoomPoi,
  SearchResultItem,
} from '@scn/shared-types';
import type {
  CampusRepository,
  ClosureChangeEvent,
  ClosureChangeListener,
  SearchFilters,
} from './campusRepository.js';

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
}

function scoreMatch(queryNorm: string, primary: string, code: string, aliases: string[], extra: string): number {
  if (!queryNorm) return 10;
  const p = normalize(primary);
  const c = normalize(code);
  const e = normalize(extra);
  const tokens = queryNorm.split(' ').filter(Boolean);

  let score = 0;
  if (c === queryNorm || p === queryNorm) score += 120;
  else if (c.startsWith(queryNorm) || p.startsWith(queryNorm)) score += 90;
  else if (p.includes(queryNorm) || c.includes(queryNorm)) score += 65;

  for (const rawAlias of aliases) {
    const a = normalize(rawAlias);
    if (a === queryNorm) score += 100;
    else if (a.startsWith(queryNorm)) score += 72;
    else if (a.includes(queryNorm)) score += 50;
  }

  if (score === 0 && tokens.length > 0) {
    const haystack = `${p} ${c} ${aliases.map(normalize).join(' ')} ${e}`;
    const matched = tokens.filter((t) => haystack.includes(t)).length;
    if (matched === tokens.length) score += 45;
    else if (matched > 0) score += Math.round((matched / tokens.length) * 28);
  }

  return score;
}

export class InMemoryCampusRepository implements CampusRepository {
  readonly backendName = 'in-memory' as const;
  private bundle: CampusBundle;
  private readonly listeners = new Set<ClosureChangeListener>();

  constructor(initialBundle?: CampusBundle) {
    this.bundle = initialBundle ?? loadSeedBundle();
  }

  async getCampusOrigin(): Promise<CampusOrigin> {
    return this.bundle.campus.origin;
  }

  async getGraphVersion(): Promise<number> {
    return this.bundle.campus.graphVersion;
  }

  async getBundle(): Promise<CampusBundle> {
    return structuredClone(this.bundle);
  }

  async getGraph(): Promise<CampusGraph> {
    return structuredClone(this.bundle.graph);
  }

  async getBuildings(): Promise<Building[]> {
    return structuredClone(this.bundle.buildings);
  }

  async getRooms(): Promise<RoomPoi[]> {
    return structuredClone(this.bundle.rooms);
  }

  async getClosures(): Promise<Closure[]> {
    return structuredClone(this.bundle.closures);
  }

  async toggleClosure(closureId: string, isActive?: boolean): Promise<ClosureChangeEvent | null> {
    const target = this.bundle.closures.find((c) => c.id === closureId);
    if (!target) return null;

    target.isActive = typeof isActive === 'boolean' ? isActive : !target.isActive;
    this.bundle.campus.graphVersion += 1;

    const event: ClosureChangeEvent = {
      closures: structuredClone(this.bundle.closures),
      graphVersion: this.bundle.campus.graphVersion,
    };

    for (const listener of this.listeners) {
      listener(event);
    }

    return event;
  }

  async getEvents(): Promise<CampusEvent[]> {
    return structuredClone(this.bundle.events);
  }

  async getOccupancy(): Promise<OccupancySnapshot> {
    return structuredClone(this.bundle.occupancy);
  }

  async search(query: string, filters: SearchFilters = {}): Promise<SearchResultItem[]> {
    const queryNorm = normalize(query);
    const limit = Math.min(Math.max(filters.limit ?? 15, 1), 50);
    const buildingById = new Map(this.bundle.buildings.map((b) => [b.id, b]));
    const roomById = new Map(this.bundle.rooms.map((r) => [r.id, r]));
    const results: SearchResultItem[] = [];

    if (!filters.type || filters.type === 'room') {
      for (const room of this.bundle.rooms) {
        if (filters.category && room.category !== filters.category) continue;
        if (filters.accessible && !room.isAccessible) continue;
        const bldg = room.buildingId ? buildingById.get(room.buildingId) : undefined;
        const extra = `${bldg ? `block ${bldg.code} ${bldg.name}` : 'outdoor'} floor ${room.floorLevel} ${room.category} ${room.department ?? ''}`;
        const score = scoreMatch(queryNorm, room.name, room.code, room.aliases, extra);
        if (queryNorm && score <= 0) continue;

        results.push({
          id: room.id,
          entityType: 'room',
          title: room.buildingId ? `${room.name} (${room.code})` : room.name,
          subtitle: bldg
            ? `Block ${bldg.code} · Floor ${room.floorLevel} · ${bldg.name}`
            : `Outdoor · ${room.department ?? room.category}`,
          category: room.category,
          buildingId: room.buildingId,
          floorLevel: room.floorLevel,
          navNodeId: room.navNodeId,
          roomId: room.id,
          isAccessible: room.isAccessible,
          score,
          badge: room.code,
          occupancy: this.bundle.occupancy.byRoomId[room.id],
          isSimulatedOccupancy: true,
        });
      }
    }

    if (!filters.type || filters.type === 'building') {
      for (const b of this.bundle.buildings) {
        if (filters.accessible && !b.isAccessible) continue;
        const entryNode =
          b.id === 'bldg-a'
            ? 'n-a1-entrance-s'
            : b.id === 'bldg-b'
              ? 'n-b1-entrance-s'
              : 'n-c1-entrance-n';
        const score = scoreMatch(
          queryNorm,
          b.name,
          `Block ${b.code}`,
          [b.code, `block ${b.code}`, `building ${b.code}`],
          `${b.category} ${b.description}`
        );
        if (queryNorm && score <= 0) continue;

        results.push({
          id: b.id,
          entityType: 'building',
          title: `Block ${b.code} — ${b.name}`,
          subtitle: `${b.floors} floors · ${b.hasLift ? 'Lift available' : 'Stairs only'} · ${b.hours}`,
          category: b.category,
          buildingId: b.id,
          floorLevel: 1,
          navNodeId: entryNode,
          roomId: null,
          isAccessible: b.isAccessible,
          score: score - 2,
          badge: `BLDG ${b.code}`,
          occupancy: this.bundle.occupancy.byBuildingId[b.id],
          isSimulatedOccupancy: true,
        });
      }
    }

    if (!filters.type || filters.type === 'person') {
      for (const p of this.bundle.people) {
        const room = roomById.get(p.roomId);
        if (!room) continue;
        if (filters.accessible && !room.isAccessible) continue;
        const bldg = room.buildingId ? buildingById.get(room.buildingId) : undefined;
        const score = scoreMatch(
          queryNorm,
          p.fullName,
          room.code,
          p.aliases,
          `${p.title} ${p.department} ${room.name}`
        );
        if (queryNorm && score <= 0) continue;

        results.push({
          id: p.id,
          entityType: 'person',
          title: p.fullName,
          subtitle: `${p.title} · ${room.name} (${room.code})${bldg ? `, Block ${bldg.code} F${room.floorLevel}` : ''}`,
          category: 'person',
          buildingId: room.buildingId,
          floorLevel: room.floorLevel,
          navNodeId: room.navNodeId,
          roomId: room.id,
          isAccessible: room.isAccessible,
          score,
          badge: 'STAFF',
        });
      }
    }

    if (!filters.type || filters.type === 'event') {
      for (const evt of this.bundle.events) {
        if (!evt.isActive) continue;
        const room = roomById.get(evt.roomId);
        if (!room) continue;
        const bldg = buildingById.get(evt.buildingId);
        const score = scoreMatch(
          queryNorm,
          evt.title,
          evt.category,
          [evt.organizer, evt.category],
          `${evt.description} ${room.name}`
        );
        if (queryNorm && score <= 0) continue;

        results.push({
          id: evt.id,
          entityType: 'event',
          title: evt.title,
          subtitle: `${evt.organizer} · ${room.name}${bldg ? ` (Block ${bldg.code} F${room.floorLevel})` : ''}`,
          category: 'event',
          buildingId: evt.buildingId,
          floorLevel: room.floorLevel,
          navNodeId: room.navNodeId,
          roomId: room.id,
          isAccessible: room.isAccessible,
          score,
          badge: 'EVENT',
        });
      }
    }

    results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
    return results.slice(0, limit);
  }

  subscribeToClosures(listener: ClosureChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
