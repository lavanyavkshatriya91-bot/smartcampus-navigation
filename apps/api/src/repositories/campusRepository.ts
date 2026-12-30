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

export interface SearchFilters {
  type?: 'room' | 'building' | 'person' | 'event';
  category?: string;
  accessible?: boolean;
  limit?: number;
}

export interface ClosureChangeEvent {
  closures: Closure[];
  graphVersion: number;
}

export type ClosureChangeListener = (event: ClosureChangeEvent) => void;

/**
 * Storage-agnostic data access contract for campus entities and graph data.
 * Implementations can be backed by in-memory seed data (dev) or PostgreSQL/PostGIS (prod)
 * without changing routing or HTTP controller code.
 */
export interface CampusRepository {
  readonly backendName: 'in-memory' | 'postgis';
  getCampusOrigin(): Promise<CampusOrigin>;
  getGraphVersion(): Promise<number>;
  getBundle(): Promise<CampusBundle>;
  getGraph(): Promise<CampusGraph>;
  getBuildings(): Promise<Building[]>;
  getRooms(): Promise<RoomPoi[]>;
  getClosures(): Promise<Closure[]>;
  toggleClosure(closureId: string, isActive?: boolean): Promise<ClosureChangeEvent | null>;
  getEvents(): Promise<CampusEvent[]>;
  getOccupancy(): Promise<OccupancySnapshot>;
  search(query: string, filters?: SearchFilters): Promise<SearchResultItem[]>;
  subscribeToClosures(listener: ClosureChangeListener): () => void;
}
