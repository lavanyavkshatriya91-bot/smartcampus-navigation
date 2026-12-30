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

export async function fetchCampusBundle(): Promise<CampusBundle> {
  const res = await fetch('/api/v1/campus/bundle');
  if (!res.ok) throw new Error(`Failed to load campus data (${res.status})`);
  return res.json();
}

export async function searchCampus(query: string, accessible = false): Promise<SearchResultItem[]> {
  const params = new URLSearchParams({ q: query, limit: '12' });
  if (accessible) params.set('accessible', 'true');
  const res = await fetch(`/api/v1/search?${params.toString()}`);
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const data = (await res.json()) as { results: SearchResultItem[] };
  return data.results;
}

export async function requestRoute(
  start: RouteStopRef,
  end: RouteStopRef,
  profile: RouteProfile
): Promise<RouteResult> {
  const res = await fetch('/api/v1/route', {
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
  const res = await fetch(`/api/v1/closures/${encodeURIComponent(closureId)}/toggle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(typeof isActive === 'boolean' ? { isActive } : {}),
  });
  if (!res.ok) throw new Error(`Failed to update closure (${res.status})`);
  return res.json();
}
