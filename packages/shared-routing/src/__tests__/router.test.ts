import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadSeedBundle, validateSeedGraph } from '@scn/seed-data';
import { CampusRouter, RouteBlockedError } from '../index.js';

const NOW = '2026-12-30T15:00:00Z';

describe('seed graph integrity', () => {
  it('connects all rooms, QR anchors, and nodes from Main Gate', () => {
    const bundle = loadSeedBundle();
    const report = validateSeedGraph(bundle);
    assert.deepEqual(report.missingNodeRefs, []);
    assert.deepEqual(report.danglingEdgeRefs, []);
    assert.deepEqual(report.orphanNodeIds, []);
    assert.deepEqual(report.unreachableFromMainGate, []);
    assert.equal(report.valid, true);
  });
});

describe('CampusRouter', () => {
  it('detours via Building B and Floor 2 Skybridge when Block A F2 east corridor is closed', () => {
    const bundle = loadSeedBundle();
    const router = new CampusRouter({
      graph: bundle.graph,
      closures: bundle.closures,
      occupancy: bundle.occupancy,
      rooms: bundle.rooms,
      buildings: bundle.buildings,
      origin: bundle.campus.origin,
      graphVersion: bundle.campus.graphVersion,
    });

    const route = router.computeRoute(
      { type: 'room', id: 'poi-main-gate' },
      { type: 'room', id: 'room-a-complab' },
      'shortest',
      NOW
    );

    assert.ok(!route.usedEdgeIds.includes('e-a2-cor-east'), 'Must avoid closed corridor e-a2-cor-east');
    assert.ok(route.usedEdgeIds.includes('e-skybridge-ab'), 'Should detour across Floor 2 Skybridge');
    assert.ok(route.warnings.some((w) => w.type === 'closure_detour'), 'Should emit closure_detour warning');
    assert.equal(route.floorChanges, 1);
    assert.ok(route.distanceM > 0);
  });

  it('routes directly through Block A when the corridor closure is turned off', () => {
    const bundle = loadSeedBundle();
    const closuresOff = bundle.closures.map((c) => ({ ...c, isActive: false }));
    const router = new CampusRouter({
      graph: bundle.graph,
      closures: closuresOff,
      occupancy: bundle.occupancy,
      rooms: bundle.rooms,
      buildings: bundle.buildings,
      origin: bundle.campus.origin,
    });

    const route = router.computeRoute(
      { type: 'room', id: 'poi-main-gate' },
      { type: 'room', id: 'room-a-complab' },
      'shortest',
      NOW
    );

    assert.ok(route.usedEdgeIds.includes('e-a2-cor-east'), 'Should use direct Block A corridor when open');
    assert.ok(!route.usedEdgeIds.includes('e-skybridge-ab'), 'Should not detour via Skybridge when open');
    assert.equal(route.warnings.filter((w) => w.type === 'closure_detour').length, 0);
  });

  it('excludes stairs in step_free mode', () => {
    const bundle = loadSeedBundle();
    const router = new CampusRouter({
      graph: bundle.graph,
      closures: bundle.closures,
      rooms: bundle.rooms,
      buildings: bundle.buildings,
    });

    const route = router.computeRoute(
      { type: 'room', id: 'poi-main-gate' },
      { type: 'room', id: 'room-a-complab' },
      'step_free',
      NOW
    );

    assert.equal(route.isStepFree, true);
    assert.ok(route.usedEdgeIds.includes('e-b-lift'), 'Should use Lift B in step-free detour');
    assert.ok(!route.usedEdgeIds.includes('e-a-stairs-w'));
    assert.ok(!route.usedEdgeIds.includes('e-b-stairs-n'));
  });

  it('throws RouteBlockedError when both the corridor and skybridge are closed', () => {
    const bundle = loadSeedBundle();
    const bothClosed = bundle.closures.map((c) => ({ ...c, isActive: true }));
    const router = new CampusRouter({
      graph: bundle.graph,
      closures: bothClosed,
      rooms: bundle.rooms,
      buildings: bundle.buildings,
    });

    assert.throws(
      () =>
        router.computeRoute(
          { type: 'room', id: 'poi-main-gate' },
          { type: 'room', id: 'room-a-complab' },
          'shortest',
          NOW
        ),
      (err: unknown) => {
        assert.ok(err instanceof RouteBlockedError);
        assert.equal(err.code, 'ROUTE_BLOCKED');
        assert.ok(err.blockingClosures.length >= 1);
        assert.equal(err.availableAlternatives.length, 0);
        return true;
      }
    );
  });

  it('prefers covered walkways in covered profile', () => {
    const bundle = loadSeedBundle();
    const closuresOff = bundle.closures.map((c) => ({ ...c, isActive: false }));
    const router = new CampusRouter({
      graph: bundle.graph,
      closures: closuresOff,
      rooms: bundle.rooms,
      buildings: bundle.buildings,
    });

    const coveredRoute = router.computeRoute(
      { type: 'room', id: 'poi-main-gate' },
      { type: 'room', id: 'room-a-101' },
      'covered',
      NOW
    );

    assert.ok(coveredRoute.coveredPercent >= 60, `Expected high coverage, got ${coveredRoute.coveredPercent}%`);
  });

  it('returns ROUTE_BLOCKED with alternative hint when Lift A is closed in step_free mode', () => {
    const bundle = loadSeedBundle();
    const closures = [
      {
        id: 'cls-lift-a',
        targetType: 'edge' as const,
        targetId: 'e-a-lift',
        title: 'Lift A Out of Service',
        reason: 'Elevator motor servicing.',
        severity: 'blocked' as const,
        startsAt: '2026-12-30T00:00:00Z',
        endsAt: '2026-12-31T23:59:59Z',
        isActive: true,
      },
      {
        id: 'cls-skybridge',
        targetType: 'edge' as const,
        targetId: 'e-skybridge-ab',
        title: 'Skybridge Closed',
        reason: 'Inspection.',
        severity: 'blocked' as const,
        startsAt: '2026-12-30T00:00:00Z',
        endsAt: '2026-12-31T23:59:59Z',
        isActive: true,
      },
    ];
    const router = new CampusRouter({
      graph: bundle.graph,
      closures,
      rooms: bundle.rooms,
      buildings: bundle.buildings,
    });

    assert.throws(
      () =>
        router.computeRoute(
          { type: 'room', id: 'poi-main-gate' },
          { type: 'room', id: 'room-a-201' },
          'step_free',
          NOW
        ),
      (err: unknown) => {
        assert.ok(err instanceof RouteBlockedError);
        assert.ok(err.availableAlternatives.includes('shortest'));
        return true;
      }
    );
  });
});
