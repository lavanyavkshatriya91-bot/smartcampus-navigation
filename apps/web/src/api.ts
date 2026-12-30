import { loadSeedBundle } from '@scn/seed-data/browser';
import { CampusRouter, RouteBlockedError, RouteStopNotFoundError } from '@scn/shared-routing';
import type {
  CampusBundle,
  Closure,
  RouteProfile,
  RouteResult,
  RouteStopRef,
  SearchResultItem,
} from '@scn/shared-types';

export interface RouteBlockedPayload {
  code: string;
  message: string;
  details?: {
    profile: RouteProfile;
    blockingClosures: Array<{
      id: string;
      title: string;
      reason: string;
      targetType: string;
      targetId: string;
    }>;
    availableAlternatives: RouteProfile[];
  };
}

export class RouteApiError extends Error {
  readonly payload: RouteBlockedPayload;
  readonly status: number;

  constructor(status: number, payload: RouteBlockedPayload) {
    super(payload.message);
    this.status = status;
    this.payload = payload;
  }
}

const API_BASE = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
const IS_DEV = Boolean((import.meta as unknown as { env?: Record<string, unknown> }).env?.DEV);

// Use the backend API in local dev (via Vite proxy) or when VITE_API_BASE_URL is configured.
// On standalone static hosts like Vercel (without a separate API server), run the exact same
// CampusRouter and seed data directly in the browser for instant zero-latency routing.
export const USE_REMOTE_API = Boolean(API_BASE) || IS_DEV;

export function getStreamUrl(): string {
  return `${API_BASE}/api/v1/stream`;
}

// Local browser-side fallback store (used on static Vercel deploys)
let localBundle: CampusBundle | null = null;

function getLocalBundle(): CampusBundle {
  if (!localBundle) {
    localBundle = loadSeedBundle();
  }
  return localBundle;
}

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

function localSearch(query: string, accessible = false): SearchResultItem[] {
  const bundle = getLocalBundle();
  const queryNorm = normalize(query);
  const buildingById = new Map(bundle.buildings.map((b) => [b.id, b]));
  const roomById = new Map(bundle.rooms.map((r) => [r.id, r]));
  const results: SearchResultItem[] = [];

  for (const room of bundle.rooms) {
    if (accessible && !room.isAccessible) continue;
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
      occupancy: bundle.occupancy.byRoomId[room.id],
      isSimulatedOccupancy: true,
    });
  }

  for (const b of bundle.buildings) {
    if (accessible && !b.isAccessible) continue;
    const entryNode =
      b.id === 'bldg-a' ? 'n-a1-entrance-s' : b.id === 'bldg-b' ? 'n-b1-entrance-s' : 'n-c1-entrance-n';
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
      occupancy: bundle.occupancy.byBuildingId[b.id],
      isSimulatedOccupancy: true,
    });
  }

  for (const p of bundle.people) {
    const room = roomById.get(p.roomId);
    if (!room) continue;
    if (accessible && !room.isAccessible) continue;
    const bldg = room.buildingId ? buildingById.get(room.buildingId) : undefined;
    const score = scoreMatch(queryNorm, p.fullName, room.code, p.aliases, `${p.title} ${p.department} ${room.name}`);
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

  for (const evt of bundle.events) {
    if (!evt.isActive) continue;
    const room = roomById.get(evt.roomId);
    if (!room) continue;
    const bldg = buildingById.get(evt.buildingId);
    const score = scoreMatch(queryNorm, evt.title, evt.category, [evt.organizer, evt.category], `${evt.description} ${room.name}`);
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

  results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return results.slice(0, 12);
}

export async function fetchCampusBundle(): Promise<CampusBundle> {
  if (!USE_REMOTE_API) {
    return structuredClone(getLocalBundle());
  }
  const res = await fetch(`${API_BASE}/api/v1/campus/bundle`);
  if (!res.ok) throw new Error(`Failed to load campus data (${res.status})`);
  return res.json();
}

export async function searchCampus(query: string, accessible = false): Promise<SearchResultItem[]> {
  if (!USE_REMOTE_API) {
    return localSearch(query, accessible);
  }
  const params = new URLSearchParams({ q: query, limit: '12' });
  if (accessible) params.set('accessible', 'true');
  const res = await fetch(`${API_BASE}/api/v1/search?${params.toString()}`);
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const data = (await res.json()) as { results: SearchResultItem[] };
  return data.results;
}

export async function requestRoute(
  start: RouteStopRef,
  end: RouteStopRef,
  profile: RouteProfile
): Promise<RouteResult> {
  if (!USE_REMOTE_API) {
    const bundle = getLocalBundle();
    const router = new CampusRouter({
      graph: bundle.graph,
      closures: bundle.closures,
      occupancy: bundle.occupancy,
      rooms: bundle.rooms,
      buildings: bundle.buildings,
      origin: bundle.campus.origin,
      graphVersion: bundle.campus.graphVersion,
    });
    try {
      return router.computeRoute(start, end, profile);
    } catch (err) {
      if (err instanceof RouteBlockedError) {
        throw new RouteApiError(422, {
          code: err.code,
          message: err.message,
          details: {
            profile: err.profile,
            blockingClosures: err.blockingClosures,
            availableAlternatives: err.availableAlternatives,
          },
        });
      }
      if (err instanceof RouteStopNotFoundError) {
        throw new RouteApiError(404, { code: err.code, message: err.message });
      }
      throw err;
    }
  }

  const res = await fetch(`${API_BASE}/api/v1/route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ start, end, profile }),
  });

  if (!res.ok) {
    const body = (await res.json()) as { error?: RouteBlockedPayload };
    throw new RouteApiError(
      res.status,
      body.error ?? { code: 'ROUTE_ERROR', message: 'Unable to calculate route.' }
    );
  }

  return res.json();
}

export async function toggleClosure(
  closureId: string,
  isActive?: boolean
): Promise<{ closures: Closure[]; graphVersion: number }> {
  if (!USE_REMOTE_API) {
    const bundle = getLocalBundle();
    const target = bundle.closures.find((c) => c.id === closureId);
    if (!target) throw new Error(`Closure not found: ${closureId}`);
    target.isActive = typeof isActive === 'boolean' ? isActive : !target.isActive;
    bundle.campus.graphVersion += 1;
    return {
      closures: structuredClone(bundle.closures),
      graphVersion: bundle.campus.graphVersion,
    };
  }

  const res = await fetch(`${API_BASE}/api/v1/closures/${encodeURIComponent(closureId)}/toggle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(typeof isActive === 'boolean' ? { isActive } : {}),
  });
  if (!res.ok) throw new Error(`Failed to update closure (${res.status})`);
  return res.json();
}
