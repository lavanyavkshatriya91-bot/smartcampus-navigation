import type { CampusRepository } from './campusRepository.js';
import { InMemoryCampusRepository } from './inMemoryCampusRepository.js';

/**
 * Factory selecting the active data access implementation.
 * Phase 1 uses the in-memory seed store by default.
 * When PostgreSQL + PostGIS is wired in (via DATABASE_URL), swap in a PostgisCampusRepository
 * implementing CampusRepository without changing RoutingService or CampusRouter.
 */
export function createCampusRepository(): CampusRepository {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    console.warn(
      '[scn-api] DATABASE_URL is set, but PostGIS repository adapter is scheduled for deployment wiring. Falling back to in-memory seed store for Phase 1.'
    );
  }
  return new InMemoryCampusRepository();
}
