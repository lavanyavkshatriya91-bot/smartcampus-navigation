import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Accessibility,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Box,
  Clock,
  Compass,
  Contrast,
  Footprints,
  Layers,
  Map as MapIcon,
  MicOff,
  Navigation,
  Route,
  ShieldAlert,
  Umbrella,
  Users,
  X,
} from 'lucide-react';
import type {
  Building,
  CampusBundle,
  RoomPoi,
  RouteProfile,
  RouteResult,
  RouteStep,
  RouteStopRef,
  SearchResultItem,
} from '@scn/shared-types';
import {
  fetchCampusBundle,
  getStreamUrl,
  requestRoute,
  RouteApiError,
  toggleClosure,
  USE_REMOTE_API,
  type RouteBlockedPayload,
} from './api';
import { CampusMap2D, type MapPickMode } from './components/CampusMap2D';
import { SearchBox } from './components/SearchBox';

const CampusMap3D = lazy(() => import('./components/CampusMap3D'));

interface StopSelection {
  label: string;
  stop: RouteStopRef;
  navNodeId: string;
  floorLevel: number;
}

const DEFAULT_START_ID = 'poi-main-gate';
const DEFAULT_END_ID = 'room-a-complab';

const PROFILES: Array<{ id: RouteProfile; label: string; icon: typeof Route; desc: string }> = [
  { id: 'shortest', label: 'Shortest', icon: Footprints, desc: 'Fastest walking path' },
  { id: 'step_free', label: 'Step-Free', icon: Accessibility, desc: 'Lifts & ramps only' },
  { id: 'covered', label: 'Covered', icon: Umbrella, desc: 'Prefers arcades & indoors' },
  { id: 'least_crowded', label: 'Quiet', icon: Users, desc: 'Avoids busy corridors (sim)' },
];

function formatDuration(sec: number): string {
  if (sec < 60) return `${Math.max(1, Math.round(sec))} sec`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return s >= 10 ? `${m} min ${s}s` : `${m} min`;
}

export function App() {
  const [bundle, setBundle] = useState<CampusBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [startSel, setStartSel] = useState<StopSelection | null>(null);
  const [endSel, setEndSel] = useState<StopSelection | null>(null);
  const [profile, setProfile] = useState<RouteProfile>('shortest');
  const [activeFloor, setActiveFloor] = useState<number>(2);
  const [mapMode, setMapMode] = useState<'2d' | '3d'>('2d');
  const [pickMode, setPickMode] = useState<MapPickMode>('inspect');
  const [highContrast, setHighContrast] = useState(false);

  const [route, setRoute] = useState<RouteResult | null>(null);
  const [routeError, setRouteError] = useState<RouteBlockedPayload | null>(null);
  const [routing, setRouting] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [togglingClosureId, setTogglingClosureId] = useState<string | null>(null);

  const [selectedRoom, setSelectedRoom] = useState<RoomPoi | null>(null);
  const [selectedBuilding, setSelectedBuilding] = useState<Building | null>(null);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  // Initial load of campus bundle
  useEffect(() => {
    let active = true;
    fetchCampusBundle()
      .then((data) => {
        if (!active) return;
        setBundle(data);
        const startRoom = data.rooms.find((r) => r.id === DEFAULT_START_ID);
        const endRoom = data.rooms.find((r) => r.id === DEFAULT_END_ID);
        if (startRoom) {
          setStartSel({
            label: startRoom.name,
            stop: { type: 'room', id: startRoom.id },
            navNodeId: startRoom.navNodeId,
            floorLevel: startRoom.floorLevel,
          });
        }
        if (endRoom) {
          setEndSel({
            label: `${endRoom.name} (${endRoom.code})`,
            stop: { type: 'room', id: endRoom.id },
            navNodeId: endRoom.navNodeId,
            floorLevel: endRoom.floorLevel,
          });
        }
        setLoading(false);
      })
      .catch((err: Error) => {
        if (!active) return;
        setLoadError(err.message);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Real-time SSE stream for closure updates (only when backed by remote API)
  useEffect(() => {
    if (!USE_REMOTE_API) {
      setSseConnected(true);
      return;
    }
    const es = new EventSource(getStreamUrl());
    es.addEventListener('connected', () => setSseConnected(true));
    es.addEventListener('closure.updated', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          closures: CampusBundle['closures'];
          graphVersion: number;
        };
        setBundle((prev) =>
          prev
            ? {
                ...prev,
                closures: data.closures,
                campus: { ...prev.campus, graphVersion: data.graphVersion },
              }
            : prev
        );
      } catch {
        // Ignore malformed SSE event
      }
    });
    es.onerror = () => setSseConnected(false);
    return () => es.close();
  }, []);

  const closureVersion = bundle?.campus.graphVersion ?? 0;

  // Recompute route whenever start, end, profile, or closures/graphVersion change
  useEffect(() => {
    if (!startSel || !endSel) {
      setRoute(null);
      setRouteError(null);
      return;
    }

    let cancelled = false;
    setRouting(true);
    setRouteError(null);

    requestRoute(startSel.stop, endSel.stop, profile)
      .then((res) => {
        if (cancelled) return;
        setRoute(res);
        setLiveAnnouncement(
          `Route ready from ${startSel.label} to ${endSel.label}. ${Math.round(res.distanceM)} meters, about ${formatDuration(res.etaSeconds)}.${
            res.warnings.length > 0 ? ` ${res.warnings[0].message}` : ''
          }`
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setRoute(null);
        if (err instanceof RouteApiError) {
          setRouteError(err.payload);
          setLiveAnnouncement(`Route blocked: ${err.payload.message}`);
        } else {
          setRouteError({ code: 'ERROR', message: 'Could not compute route. Please retry.' });
        }
      })
      .finally(() => {
        if (!cancelled) setRouting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [startSel, endSel, profile, closureVersion]);

  const activeBlockedClosures = useMemo(
    () => (bundle?.closures ?? []).filter((c) => c.isActive && c.severity === 'blocked'),
    [bundle?.closures]
  );

  const selectionFromSearch = (item: SearchResultItem): StopSelection => ({
    label: item.title,
    stop: item.roomId ? { type: 'room', id: item.roomId } : { type: 'node', id: item.navNodeId },
    navNodeId: item.navNodeId,
    floorLevel: item.floorLevel ?? 1,
  });

  const selectionFromRoom = (room: RoomPoi): StopSelection => ({
    label: room.buildingId ? `${room.name} (${room.code})` : room.name,
    stop: { type: 'room', id: room.id },
    navNodeId: room.navNodeId,
    floorLevel: room.floorLevel,
  });

  const entryNodeForBuilding = (bldg: Building): string =>
    bldg.id === 'bldg-a'
      ? 'n-a1-entrance-s'
      : bldg.id === 'bldg-b'
        ? 'n-b1-entrance-s'
        : 'n-c1-entrance-n';

  const handleRoomClick = (room: RoomPoi) => {
    const sel = selectionFromRoom(room);
    if (pickMode === 'set_start') {
      setStartSel(sel);
      setPickMode('inspect');
      setFocusNodeId(room.navNodeId);
      return;
    }
    if (pickMode === 'set_end') {
      setEndSel(sel);
      setPickMode('inspect');
      setFocusNodeId(room.navNodeId);
      return;
    }
    setSelectedBuilding(null);
    setSelectedRoom(room);
  };

  const handleBuildingClick = (bldg: Building) => {
    const entryNodeId = entryNodeForBuilding(bldg);
    const sel: StopSelection = {
      label: `Block ${bldg.code} — ${bldg.name}`,
      stop: { type: 'node', id: entryNodeId },
      navNodeId: entryNodeId,
      floorLevel: 1,
    };
    if (pickMode === 'set_start') {
      setStartSel(sel);
      setPickMode('inspect');
      return;
    }
    if (pickMode === 'set_end') {
      setEndSel(sel);
      setPickMode('inspect');
      return;
    }
    setSelectedRoom(null);
    setSelectedBuilding(bldg);
  };

  const handleSwap = () => {
    const prevStart = startSel;
    setStartSel(endSel);
    setEndSel(prevStart);
  };

  const handleToggleClosure = useCallback(async (closureId: string) => {
    setTogglingClosureId(closureId);
    try {
      const updated = await toggleClosure(closureId);
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              closures: updated.closures,
              campus: { ...prev.campus, graphVersion: updated.graphVersion },
            }
          : prev
      );
    } finally {
      setTogglingClosureId(null);
    }
  }, []);

  const handleStepClick = (step: RouteStep) => {
    const targetFloor = step.toFloor ?? step.floorLevel;
    setActiveFloor(targetFloor);
    setFocusNodeId(step.endNodeId || step.anchorNodeId);
  };

  if (loading) {
    return (
      <div className="loading-screen">
        <Compass size={32} className="spin-slow" />
        <p>Loading Horizon Campus map &amp; routing graph…</p>
      </div>
    );
  }

  if (loadError || !bundle) {
    return (
      <div className="loading-screen error">
        <AlertOctagon size={32} />
        <h2>Could not load campus data</h2>
        <p>{loadError ?? 'Make sure the API server is running on port 3001.'}</p>
      </div>
    );
  }

  const buildingById = new Map(bundle.buildings.map((b) => [b.id, b]));

  return (
    <div className={`app-shell ${highContrast ? 'high-contrast' : ''}`}>
      {/* Screen reader live region */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Left Sidebar Panel */}
      <aside className="sidebar" aria-label="Campus search and navigation panel">
        <header className="brand-header">
          <div className="brand-title-wrap">
            <span className="brand-logo" aria-hidden="true">
              <Navigation size={18} />
            </span>
            <div>
              <h1>Horizon Campus</h1>
              <p className="brand-sub">Smart 2D &amp; 3D Navigator · Phase 2</p>
            </div>
          </div>
          <div className="header-actions">
            <span
              className={`live-pill ${sseConnected ? 'online' : 'offline'}`}
              title={
                USE_REMOTE_API
                  ? sseConnected
                    ? 'Live closure stream connected'
                    : 'Reconnecting to live stream'
                  : 'Running standalone in-browser routing engine'
              }
            >
              <i /> {USE_REMOTE_API ? (sseConnected ? 'Live' : 'Sync') : 'Ready'}
            </span>
            <button
              type="button"
              className={`hc-toggle ${highContrast ? 'active' : ''}`}
              aria-pressed={highContrast}
              onClick={() => setHighContrast((v) => !v)}
              title="Toggle High Contrast mode"
            >
              <Contrast size={15} />
            </button>
          </div>
        </header>

        {/* Search From / To */}
        <section className="panel-section">
          <div className="route-inputs">
            <div className="search-stack">
              <SearchBox
                id="start-search"
                label="Start location"
                placeholder="Start (e.g., Main Gate)"
                value={startSel?.label ?? ''}
                dotColor="#16a34a"
                accessibleOnly={profile === 'step_free'}
                onSelect={(item) => {
                  const sel = selectionFromSearch(item);
                  setStartSel(sel);
                  setActiveFloor(sel.floorLevel);
                  setFocusNodeId(sel.navNodeId);
                }}
                onClear={() => setStartSel(null)}
              />
              <SearchBox
                id="end-search"
                label="Destination"
                placeholder="Destination (e.g., Computer Lab A-205)"
                value={endSel?.label ?? ''}
                dotColor="#dc2626"
                accessibleOnly={profile === 'step_free'}
                onSelect={(item) => {
                  const sel = selectionFromSearch(item);
                  setEndSel(sel);
                  setActiveFloor(sel.floorLevel);
                  setFocusNodeId(sel.navNodeId);
                }}
                onClear={() => setEndSel(null)}
              />
            </div>
            <button
              type="button"
              className="swap-btn"
              onClick={handleSwap}
              title="Swap start and destination"
              aria-label="Swap start and destination"
            >
              <ArrowUpDown size={15} />
            </button>
          </div>

          {/* Route Profiles */}
          <div className="profile-grid" role="group" aria-label="Route optimization profile">
            {PROFILES.map((p) => {
              const Icon = p.icon;
              const isActive = profile === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`profile-chip ${isActive ? 'active' : ''}`}
                  onClick={() => setProfile(p.id)}
                  aria-pressed={isActive}
                  title={p.desc}
                >
                  <Icon size={14} />
                  <span>{p.label}</span>
                </button>
              );
            })}
          </div>

          {/* Phase 3 Voice Placeholder */}
          <div className="voice-placeholder" aria-disabled="true">
            <MicOff size={15} />
            <span>Voice Navigation</span>
            <span className="phase-badge">Phase 3</span>
          </div>
        </section>

        {/* Active Route Result OR Blocked Error */}
        <section className="panel-section scroll-area">
          {routing && <div className="info-banner">Calculating route…</div>}

          {routeError && (
            <div className="blocked-card" role="alert">
              <div className="blocked-head">
                <AlertOctagon size={18} />
                <strong>No Valid Route Available</strong>
              </div>
              <p className="blocked-msg">{routeError.message}</p>
              {routeError.details?.blockingClosures && routeError.details.blockingClosures.length > 0 && (
                <ul className="blocked-list">
                  {routeError.details.blockingClosures.map((c) => (
                    <li key={c.id}>
                      <strong>{c.title}:</strong> {c.reason}
                    </li>
                  ))}
                </ul>
              )}
              {routeError.details?.availableAlternatives &&
                routeError.details.availableAlternatives.length > 0 && (
                  <button
                    type="button"
                    className="alt-profile-btn"
                    onClick={() => setProfile(routeError.details!.availableAlternatives[0])}
                  >
                    Switch to {routeError.details.availableAlternatives[0].replace('_', '-')} route
                    <ArrowRight size={14} />
                  </button>
                )}
            </div>
          )}

          {route && !routeError && (
            <>
              <div className="summary-card">
                <div className="summary-main">
                  <div className="summary-eta">
                    <Clock size={16} />
                    <strong>{formatDuration(route.etaSeconds)}</strong>
                  </div>
                  <span className="summary-dist">{Math.round(route.distanceM)} m</span>
                </div>
                <div className="summary-meta">
                  <span>
                    <Layers size={13} /> {route.floorChanges} floor change{route.floorChanges === 1 ? '' : 's'}
                  </span>
                  <span>
                    <Umbrella size={13} /> {route.coveredPercent}% covered
                  </span>
                  {route.isStepFree && (
                    <span className="tag-accessible">
                      <Accessibility size={13} /> Step-free
                    </span>
                  )}
                </div>
                {route.isSimulatedCrowd && (
                  <p className="sim-note">Daytime sample map · occupancy levels simulated</p>
                )}
              </div>

              {route.warnings.map((w, idx) => (
                <div key={idx} className="warning-banner" role="status">
                  <AlertTriangle size={15} />
                  <span>{w.message}</span>
                </div>
              ))}

              <div className="steps-header">
                <h2>Directions ({route.steps.length} steps)</h2>
                <button type="button" className="link-btn" onClick={() => setActiveFloor(activeFloor === 1 ? 2 : 1)}>
                  View Floor {activeFloor === 1 ? 2 : 1}
                </button>
              </div>
              <ol className="steps-list">
                {route.steps.map((step) => {
                  const onShownFloor = (step.toFloor ?? step.floorLevel) === activeFloor;
                  return (
                    <li key={step.index}>
                      <button
                        type="button"
                        className={`step-item ${onShownFloor ? 'current-floor' : ''}`}
                        onClick={() => handleStepClick(step)}
                      >
                        <span className="step-num">{step.index + 1}</span>
                        <div className="step-body">
                          <div className="step-text">{step.instruction}</div>
                          <div className="step-meta">
                            <span>Floor {step.toFloor ?? step.floorLevel}</span>
                            {step.distanceM > 0 && <span>{Math.round(step.distanceM)} m</span>}
                            {step.durationS > 0 && <span>{formatDuration(step.durationS)}</span>}
                            {step.isCovered && <span>Covered</span>}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </>
          )}

          {/* Maintenance Closures Toggle Section */}
          <div className="closures-box">
            <div className="closures-head">
              <h3>
                <ShieldAlert size={14} /> Active Closures ({activeBlockedClosures.length})
              </h3>
              <span className="closures-hint">Toggle to test rerouting</span>
            </div>
            {bundle.closures.map((c) => (
              <div key={c.id} className={`closure-row ${c.isActive ? 'active' : ''}`}>
                <div className="closure-info">
                  <strong>{c.title}</strong>
                  <span>{c.reason}</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={c.isActive}
                  disabled={togglingClosureId === c.id}
                  className={`switch-btn ${c.isActive ? 'on' : ''}`}
                  onClick={() => handleToggleClosure(c.id)}
                >
                  {c.isActive ? 'ON' : 'OFF'}
                </button>
              </div>
            ))}
          </div>
        </section>
      </aside>

      {/* Main 2D / 3D Campus Map Canvas */}
      <main className="map-main">
        {/* Floating 2D / 3D View Switcher */}
        <div className="view-mode-switch" role="group" aria-label="Switch between 2D and 3D map">
          <button
            type="button"
            className={`view-mode-btn ${mapMode === '2d' ? 'active' : ''}`}
            onClick={() => setMapMode('2d')}
            aria-pressed={mapMode === '2d'}
          >
            <MapIcon size={14} /> 2D Map
          </button>
          <button
            type="button"
            className={`view-mode-btn ${mapMode === '3d' ? 'active' : ''}`}
            onClick={() => setMapMode('3d')}
            aria-pressed={mapMode === '3d'}
          >
            <Box size={14} /> 3D Campus
          </button>
        </div>

        {mapMode === '2d' ? (
          <CampusMap2D
            bundle={bundle}
            activeFloor={activeFloor}
            onFloorChange={setActiveFloor}
            route={route}
            startNodeId={startSel?.navNodeId ?? null}
            endNodeId={endSel?.navNodeId ?? null}
            selectedRoomId={selectedRoom?.id ?? null}
            selectedBuildingId={selectedBuilding?.id ?? null}
            focusNodeId={focusNodeId}
            pickMode={pickMode}
            onPickModeChange={setPickMode}
            onRoomClick={handleRoomClick}
            onBuildingClick={handleBuildingClick}
            highContrast={highContrast}
          />
        ) : (
          <Suspense
            fallback={
              <div className="loading-screen">
                <Compass size={28} className="spin-slow" />
                <p>Loading interactive 3D campus scene…</p>
              </div>
            }
          >
            <CampusMap3D
              bundle={bundle}
              activeFloor={activeFloor}
              onFloorChange={setActiveFloor}
              route={route}
              startNodeId={startSel?.navNodeId ?? null}
              endNodeId={endSel?.navNodeId ?? null}
              selectedRoomId={selectedRoom?.id ?? null}
              selectedBuildingId={selectedBuilding?.id ?? null}
              focusNodeId={focusNodeId}
              pickMode={pickMode}
              onPickModeChange={setPickMode}
              onRoomClick={handleRoomClick}
              onBuildingClick={handleBuildingClick}
              highContrast={highContrast}
              onSwitchTo2D={() => setMapMode('2d')}
            />
          </Suspense>
        )}

        {/* Selected Room / Building Inspector Card */}
        {(selectedRoom || selectedBuilding) && (
          <div className="inspector-card" role="dialog" aria-label="Selected campus location">
            <button
              type="button"
              className="inspector-close"
              aria-label="Close details"
              onClick={() => {
                setSelectedRoom(null);
                setSelectedBuilding(null);
              }}
            >
              <X size={16} />
            </button>

            {selectedRoom && (
              <>
                <span className="inspector-code">{selectedRoom.code}</span>
                <h3>{selectedRoom.name}</h3>
                <p className="inspector-sub">
                  {selectedRoom.buildingId
                    ? `Block ${buildingById.get(selectedRoom.buildingId)?.code ?? ''} · Floor ${selectedRoom.floorLevel}`
                    : 'Outdoor Landmark'}{' '}
                  · {selectedRoom.hours}
                </p>
                <div className="inspector-tags">
                  <span className="itag">{selectedRoom.category.replace('_', ' ')}</span>
                  {selectedRoom.isAccessible && <span className="itag ok">Accessible</span>}
                  {selectedRoom.capacity && <span className="itag">Cap. {selectedRoom.capacity}</span>}
                </div>
                <div className="inspector-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setStartSel(selectionFromRoom(selectedRoom));
                      setSelectedRoom(null);
                    }}
                  >
                    Set as Start
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      setEndSel(selectionFromRoom(selectedRoom));
                      setSelectedRoom(null);
                    }}
                  >
                    Navigate Here
                  </button>
                </div>
              </>
            )}

            {selectedBuilding && (
              <>
                <span className="inspector-code">Block {selectedBuilding.code}</span>
                <h3>{selectedBuilding.name}</h3>
                <p className="inspector-sub">{selectedBuilding.description}</p>
                <div className="inspector-tags">
                  <span className="itag">{selectedBuilding.floors} Floors</span>
                  {selectedBuilding.hasLift && <span className="itag ok">Lift Available</span>}
                  <span className="itag">{selectedBuilding.hours}</span>
                </div>
                <div className="inspector-actions">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      const entryId = entryNodeForBuilding(selectedBuilding);
                      setStartSel({
                        label: `Block ${selectedBuilding.code} — ${selectedBuilding.name}`,
                        stop: { type: 'node', id: entryId },
                        navNodeId: entryId,
                        floorLevel: 1,
                      });
                      setSelectedBuilding(null);
                    }}
                  >
                    Set as Start
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      const entryId = entryNodeForBuilding(selectedBuilding);
                      setEndSel({
                        label: `Block ${selectedBuilding.code} — ${selectedBuilding.name}`,
                        stop: { type: 'node', id: entryId },
                        navNodeId: entryId,
                        floorLevel: 1,
                      });
                      setSelectedBuilding(null);
                    }}
                  >
                    Navigate Here
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
export default App;
