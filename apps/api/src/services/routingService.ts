import { CampusRouter } from '@scn/shared-routing';
import type { RouteProfile, RouteResult, RouteStopRef } from '@scn/shared-types';
import type { CampusRepository } from '../repositories/campusRepository.js';

export class RoutingService {
  constructor(private readonly repo: CampusRepository) {}

  async computeRoute(
    start: RouteStopRef,
    end: RouteStopRef,
    profile: RouteProfile = 'shortest'
  ): Promise<RouteResult> {
    const [graph, closures, occupancy, rooms, buildings, origin, graphVersion] = await Promise.all([
      this.repo.getGraph(),
      this.repo.getClosures(),
      this.repo.getOccupancy(),
      this.repo.getRooms(),
      this.repo.getBuildings(),
      this.repo.getCampusOrigin(),
      this.repo.getGraphVersion(),
    ]);

    const router = new CampusRouter({
      graph,
      closures,
      occupancy,
      rooms,
      buildings,
      origin,
      graphVersion,
    });

    return router.computeRoute(start, end, profile);
  }
}
