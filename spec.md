# Smart Campus Navigation Web App — Software Specification

**Status:** Draft (awaiting approval before implementation)  
**Version:** 1.0  
**Target Platforms:** Responsive Web (Android Chrome, iOS Safari, Desktop Browsers)  

---

## 1. Overview & Objectives

Students, newly admitted students, faculty, and visitors frequently struggle to locate classrooms, labs, offices, and campus facilities across large, multi-building campuses. Static maps and physical signboards are non-interactive, fail indoors where GPS is weak, do not support accessibility constraints, and cannot reflect temporary closures or live events.

This specification defines a responsive, accessible, consent-first web application that guides users outdoors and indoors to any campus destination using:
1. Multi-criteria, multi-floor 2D navigation with live closure alerts and rerouting.
2. An interactive 3D digital campus with floor-by-floor inspection.
3. AI-powered voice intent understanding and spoken turn-by-turn guidance.
4. Mobile AR navigation anchored indoors by QR codes, with graceful 3D/2D fallback.
5. An Admin Panel to manage buildings, rooms, navigation paths, events, and closures.

---

## 2. User Stories

### 2.1 Students & Returning Users
- **US-01:** As a student, I can search by room code, building name, department, faculty name, or facility (e.g., canteen, restroom, library) and receive ranked results immediately.
- **US-02:** As a student, I can choose between **Shortest**, **Step-Free**, and **Covered** routes so I can pick the best path for my needs (e.g., carrying heavy gear or avoiding rain).
- **US-03:** As a student, I can see step-by-step directions with clear floor transitions (stairs, lifts, ramps) and an accurate ETA.
- **US-04:** As a student, if a corridor, lift, or walkway is closed while I am navigating, I am alerted immediately and offered or automatically switched to a valid rerouted path.

### 2.2 New Admissions & Visitors
- **US-05:** As a visitor, I can explore an interactive 3D campus map, rotate/zoom, click buildings to inspect details (departments, timings, facilities, active events), and view my highlighted route across floors.
- **US-06:** As a first-time visitor indoors with poor GPS, I can scan a wall-mounted QR anchor to pin my exact building, floor, and heading and continue navigating seamlessly.
- **US-07:** As a visitor on a mobile device, I can switch to AR mode to see directional arrows and destination labels overlaid on my camera feed; if my device does not support AR or camera access is denied, I am smoothly returned to the 3D/2D map.

### 2.3 Faculty & Staff
- **US-08:** As a faculty member, I can ask via voice (e.g., *"Take me to Room B-204"* or *"Where is the nearest canteen?"*) and hear spoken turn-by-turn instructions without looking down at my phone continuously.
- **US-09:** As a faculty member, I can view campus events hosted in specific buildings/rooms and navigate directly to them.

### 2.4 Accessibility-Focused Users
- **US-10:** As a wheelchair or mobility-aid user, I can persist **Step-Free** mode so routes strictly exclude stairs and steep ramps and prioritize accessible lifts and entrances.
- **US-11:** As a visually impaired user, I can navigate the app with a screen reader (ARIA landmarks, live announcements, keyboard navigation) and enable a **High Contrast** visual theme.
- **US-12:** As a privacy-conscious user, camera, microphone, and location permissions are requested only when I explicitly invoke a feature that requires them, and I can still use the app fully with manual start/destination selection.

### 2.5 Campus Administrators
- **US-13:** As an admin, I can authenticate securely and create, update, or deactivate buildings, floors, rooms/POIs, faculty/person directory entries, and navigation graph nodes/edges.
- **US-14:** As an admin, I can schedule or immediately activate **closures** (path segments, rooms, entrances, lifts) with a reason and time window, and verify they immediately affect routing and notify active users.
- **US-15:** As an admin, I can manage **events** tied to campus locations and time windows, making them searchable and visible on the map.
- **US-16:** As an admin, I can generate and download printable **QR anchors** bound to exact indoor coordinates, floor, and heading orientation.

---

## 3. Functional Requirements

### 3.1 Advanced Navigation
- **FR-NAV-01:** Unified fuzzy search across rooms, buildings, departments, people, facilities/categories, and active events. Support aliases and common abbreviations (e.g., "CS Dept", "cafeteria", "toilet").
- **FR-NAV-02:** Support manual start-point selection (by search, map tap, or QR scan) as well as live GPS start point (with user consent).
- **FR-NAV-03:** Compute routes using three optimization profiles:
  - **Shortest:** Minimizes weighted travel time/distance.
  - **Step-Free:** Hard constraint excluding stairs, escalators, and non-accessible edges; prefers lifts, ramps, and accessible entrances.
  - **Covered:** Heavily penalizes uncovered outdoor edges to prefer sheltered walkways, arcades, and indoor corridors.
- **FR-NAV-04:** Multi-floor routing supporting seamless transitions across stairs, lifts, escalators, and ramps, with explicit floor-change instructions (e.g., *"Take Lift A up to Floor 3"*).
- **FR-NAV-05:** Display total distance, floor count changes, accessibility tags, active route warnings, and dynamic ETA (adjustable walking speed for Step-Free mode).
- **FR-NAV-06:** Live rerouting when:
  - A user deviates significantly from the active route corridor (GPS/QR update).
  - A closure activates on an edge or node in the current route.
- **FR-NAV-07:** Display real-time closure and event alerts as banners, map markers/overlays, and route warning chips.
- **FR-NAV-08:** Route calculation must return alternatives when a requested profile is temporarily blocked (e.g., if the only lift is closed in Step-Free mode, clearly explain why no step-free route exists rather than silently routing via stairs).

### 3.2 3D Digital Campus
- **FR-3D-01:** Interactive 3D scene with smooth orbit, pan, zoom, reset view, and touch gestures on mobile.
- **FR-3D-02:** Floor-by-floor view for multi-floor buildings: isolate a selected floor, ghost/cutaway upper floors, or show an exploded floor stack view.
- **FR-3D-03:** Clickable/tappable buildings and rooms showing a detail card (name, code, departments, floors, accessibility info, timings, active events, closures, and "Navigate Here" CTA).
- **FR-3D-04:** Render computed routes in 3D across outdoor paths, vertical connectors (stairs/lifts), and indoor floor corridors, synchronized with the active floor selector and step list.
- **FR-3D-05:** Synchronize camera focus with active navigation mode (overview vs follow-step) and respect High Contrast and reduced-motion preferences.

### 3.3 AR Navigation
- **FR-AR-01:** Camera-overlay AR mode displaying directional chevron/arrow aligned toward the next waypoint, remaining distance, destination label, and floor-transition banners.
- **FR-AR-02:** Integrated QR code scanner to read campus QR anchors and immediately set indoor position `(building, floor, x, y)`, heading calibration, and confidence level.
- **FR-AR-03:** Detect device capability and permission status cleanly; automatically fall back to 3D or 2D map navigation with an informative message when camera, orientation sensors, or WebXR are unavailable or denied.
- **FR-AR-04:** Include a clear "Exit AR" control and mini-map/compass indicator showing alignment status and re-scan QR prompt when drift is likely.

### 3.4 AI Voice Navigation
- **FR-VOI-01:** Push-to-talk voice input accepting natural-language requests (e.g., *"Take me to the nearest canteen"*, *"Step-free route to Physics Lab 2"*, *"Where is Dr. Rao's office?"*, *"Repeat last step"*).
- **FR-VOI-02:** Structured intent extraction mapping utterances to typed actions (`navigate`, `find_nearest`, `search`, `route_preference`, `closure_query`, `event_query`, `control_repeat`, `control_mute`, `control_stop`, `clarify`).
- **FR-VOI-03:** Disambiguation flow when a request matches multiple entities (e.g., multiple canteens or rooms with similar numbers), displaying selectable cards and reading short options aloud.
- **FR-VOI-04:** Spoken turn-by-turn guidance triggered as the user advances along route steps (or taps next/previous step manually), with mute/unmute, repeat, and playback speed controls.
- **FR-VOI-05:** English (`en`) implemented first, built on an i18n abstraction (locale bundles, configurable STT/TTS BCP-47 tags, localized prompt templates, and alias dictionaries) to support additional languages (e.g., Tamil, Hindi, Spanish) without architectural changes.
- **FR-VOI-06:** Full text-command input box sharing the exact same intent pipeline, ensuring parity on browsers without Web Speech API or in noisy environments.

### 3.5 Admin Panel
- **FR-ADM-01:** Protected admin workspace with authentication and role-based access control (`admin`, `editor`).
- **FR-ADM-02:** CRUD management for Buildings (footprint polygon, height, floors, metadata), Floors (elevation, floorplan reference), Rooms/POIs (category, capacity, hours, aliases, accessibility), and People Directory.
- **FR-ADM-03:** Graph management for Navigation Nodes and Edges (type: corridor, walkway, stairs, lift, ramp, door; attributes: width, covered, step-free, bidirectional, distance/speed cost).
- **FR-ADM-04:** Closure management with start/end timestamps, reason, severity, target node/edge/building/room, and instant publish/lift actions that invalidate the routing graph and broadcast updates.
- **FR-ADM-05:** Event management with title, description, location, time window, organizer, and visibility status.
- **FR-ADM-06:** QR Anchor management: create anchors bound to a specific node/floor/heading, preview, and download printable PNG/SVG sheets with readable fallback codes.
- **FR-ADM-07:** Audit log recording who modified entities or closures and when.

### 3.6 Consent & Privacy
- **FR-PRI-01:** Never auto-request GPS, camera, or microphone on initial page load.
- **FR-PRI-02:** Show an explicit in-context permission rationale sheet before calling browser permission prompts (`geolocation`, `getUserMedia`, `DeviceOrientationEvent.requestPermission`).
- **FR-PRI-03:** Provide an in-app Privacy & Permissions panel allowing users to inspect status, clear local state, disable voice/location tracking, or switch to manual mode at any time.

---

## 4. Non-Functional Requirements

| ID | Category | Requirement | Target / Verification |
|---|---|---|---|
| **NFR-01** | Performance | Route computation & response latency | **< 2.0 s** end-to-end on mobile 4G (p95); server-side A* target **< 50 ms** for graphs up to 20,000 nodes |
| **NFR-02** | Performance | Search response latency | **< 300 ms** p95 for fuzzy query |
| **NFR-03** | Performance | Initial load (2D core view) | LCP **< 3.0 s** on mid-tier Android; lazy-load 3D/AR/Voice bundles on demand |
| **NFR-04** | Accessibility | Standards compliance | **WCAG 2.1 AA** across all core flows (2D, search, turn list, voice text input, admin forms) |
| **NFR-05** | Accessibility | Screen reader & keyboard support | Proper ARIA roles, focus management, keyboard-only navigation, `aria-live="polite"` step & alert announcements |
| **NFR-06** | Accessibility | Visual modes | High-contrast theme (≥ 7:1 text contrast), resizable text, color-blind-safe route styles (solid/dashed/dotted + icons), `prefers-reduced-motion` support |
| **NFR-07** | Privacy | Consent & data minimization | Zero background mic/camera capture; no raw audio stored server-side; client location processed ephemerally unless user opts in |
| **NFR-08** | Compatibility | Mobile & desktop browsers | Android Chrome (latest 2 versions), iOS Safari (16+), Desktop Chrome/Edge/Firefox/Safari |
| **NFR-09** | Reliability | Graceful degradation | Clear fallbacks when AR, WebXR, Web Speech API, GPS, or LLM API is unavailable or rate-limited |
| **NFR-10** | Security | Admin & input protection | Password hashing (Argon2/bcrypt), short-lived JWT/HttpOnly cookies, RBAC, strict schema validation (Zod), rate limiting, parameterized SQL, signed/validated QR payloads |
| **NFR-11** | Internationalization | Multi-language readiness | All UI strings, voice templates, and error messages externalized into locale dictionaries; UTF-8 & RTL layout readiness |
| **NFR-12** | Maintainability | Type safety & testability | End-to-end TypeScript, automated unit tests for routing engine & intent parser, API integration tests |

---

## 5. System Architecture & Technology Stack

### 5.1 Evaluation of Suggested Stack & Recommended Refinements

| Layer | Suggested | Recommended | Justification |
|---|---|---|---|
| Frontend Framework | React | **React 18+ with TypeScript + Vite** | Fast builds, strict typing shared with API contracts, code-splitting so 3D/AR do not bloat initial 2D load. |
| Styling & A11y | — | **Tailwind CSS + Radix UI primitives** | Accessible focus traps, dialogs, comboboxes, tabs, and CSS variable theming for High Contrast mode. |
| 2D Map (Phase 1) | — | **Leaflet** (or **MapLibre GL JS** with custom GeoJSON layers) | Lightweight, reliable on mobile browsers, excellent indoor floor-layer switching via GeoJSON overlays without heavy WebGL startup. **MapLibre GL JS** is preferred if we want seamless vector rotation/tilt transitioning into 3D. |
| 3D Campus (Phase 2) | Three.js | **Three.js + React Three Fiber (R3F) + Drei** | Declarative scene graph in React, simplified raycasting/events, floor cutaway state sync, clean disposal on unmount. |
| AR Navigation (Phase 4) | WebXR or AR.js | **Hybrid: Camera + DeviceOrientation Overlay + QR (`BarcodeDetector` / `jsQR`)**, with optional **WebXR** enhancement on supported Android devices | **Critical justification:** iOS Safari does **not** natively support WebXR immersive-ar, and AR.js marker tracking struggles on modern mobile viewports without calibration. A lightweight HTML/Three.js camera-feed + compass/pitch HUD anchored by QR codes works reliably across *both* iOS Safari and Android Chrome, with zero native app install and instant 3D/2D fallback. |
| Voice STT/TTS | Web Speech API | **Web Speech API (`SpeechRecognition` / `speechSynthesis`) + Text Fallback + Provider Adapter** | Zero cost and instant startup where supported; abstracting behind a clean interface allows swapping in Whisper/cloud STT later for languages/browsers (e.g., Firefox) with weak Web Speech support. |
| Intent Understanding | An LLM | **Hybrid Pipeline: Deterministic/Fuzzy Parser → Server-side LLM (structured JSON output)** | Resolves ~60–70% of simple/control commands in <20 ms with zero API cost and no failure risk; invokes the LLM (via backend proxy so keys are never exposed) only for ambiguous or natural-language queries (e.g., *"fastest dry way to grab coffee near CS"*). |
| Backend API | Node.js | **Node.js + Fastify (or Express) + TypeScript + Zod** | Fastify gives low overhead, built-in schema validation, strong TypeScript support, and clean SSE support. |
| Database | PostgreSQL + PostGIS | **PostgreSQL 15+ with PostGIS + pg_trgm** | Spatial polygons/points/indexes for campus geometry, `pg_trgm` for fast typo-tolerant search. |
| Routing Engine | A* or Dijkstra | **In-memory Multi-Criteria A* Engine (Node.js worker/service)** synced from PostGIS | Loading the campus graph (typically 1k–20k nodes) into memory avoids hundreds of SQL joins per request, enabling **<50 ms** route queries (well under the 2 s NFR). Graph version counter + pub/sub reloads automatically whenever an admin publishes a closure or edits an edge. |
| Live Updates | — | **Server-Sent Events (SSE)** | Simpler than WebSockets for one-way server→client live closure & event broadcasts, works cleanly over standard HTTP/proxies, built-in reconnection. |

### 5.2 High-Level Architecture Diagram

```mermaid
flowchart TB
    subgraph Client["Client Web App (React + TypeScript + Vite)"]
        UI["UI Shell, Search & A11y Layer"]
        Map2D["2D Map Module (MapLibre / Leaflet)"]
        Scene3D["3D Campus Module (Three.js / R3F)"]
        ARMod["AR Overlay & QR Scanner Module"]
        VoiceMod["Voice Engine (STT / TTS / Text Fallback)"]
        State["Client Store & Local Consent Manager"]
        UI --> Map2D
        UI --> Scene3D
        UI --> ARMod
        UI --> VoiceMod
        UI --> State
    end

    subgraph Server["Backend API (Node.js + Fastify + TypeScript)"]
        REST["REST API & Auth/RBAC"]
        SSE["SSE Live Alerts Stream"]
        SearchSvc["Search & Directory Service"]
        RouteEng["In-Memory Multi-Criteria A* Router"]
        IntentSvc["Hybrid Intent Service (Rules + LLM Adapter)"]
        AdminSvc["Admin & QR Generator Service"]
        REST --> SearchSvc
        REST --> RouteEng
        REST --> IntentSvc
        REST --> AdminSvc
        AdminSvc -->|"Reload graph & publish"| RouteEng
        AdminSvc -->|"Broadcast closure/event"| SSE
    end

    subgraph Data["Data & External Services"]
        PG[("PostgreSQL + PostGIS + pg_trgm")]
        LLM["LLM API (OpenAI / Gemini / Ollama)"]
        Tiles["Base Map Tiles (OSM / Self-hosted)"]
    end

    Client -->|"HTTPS REST"| REST
    SSE -.->|"Live Closures & Reroute Events"| Client
    Map2D -->|"Optional outdoors"| Tiles
    SearchSvc --> PG
    RouteEng -->|"Boot & version sync"| PG
    AdminSvc --> PG
    IntentSvc -->|"Structured JSON extraction"| LLM
```

---

## 6. Data Model (PostgreSQL + PostGIS)

### 6.1 Coordinate System Strategy
- **Geographic Frame (`SRID 4326` / WGS84):** Stored in PostGIS `geometry(..., 4326)` for building footprints, outdoor paths, GPS matching, and base map alignment.
- **Local Campus Metric Frame (ENU meters):** Computed relative to a single campus origin `(origin_lat, origin_lng, origin_alt)`. Used directly by the Three.js 3D scene, A* Euclidean heuristic, and AR bearing/distance vectors to avoid floating-point jitter.
- **Building Floor Elevation:** Each floor carries an explicit `elevation_m` above campus datum for 3D stacking and accurate vertical transition cost.

### 6.2 Entity-Relationship Diagram

```mermaid
erDiagram
    CAMPUS ||--o{ BUILDING : contains
    BUILDING ||--o{ FLOOR : has
    FLOOR ||--o{ ROOM_POI : contains
    ROOM_POI ||--o{ PERSON_DIRECTORY : hosts
    FLOOR ||--o{ NAV_NODE : defines
    NAV_NODE ||--o{ NAV_EDGE : connects
    NAV_NODE ||--o{ QR_ANCHOR : anchors
    BUILDING ||--o{ EVENT : hosts
    ROOM_POI ||--o{ EVENT : venue
    NAV_EDGE ||--o{ CLOSURE : affected_by
    NAV_NODE ||--o{ CLOSURE : affected_by
    BUILDING ||--o{ CLOSURE : affected_by
    ROOM_POI ||--o{ CLOSURE : affected_by
    ADMIN_USER ||--o{ AUDIT_LOG : writes

    CAMPUS {
        uuid id PK
        text name
        geometry origin_point
        geometry boundary_poly
        int graph_version
    }
    BUILDING {
        uuid id PK
        uuid campus_id FK
        text code
        text name
        text category
        geometry footprint_poly
        float height_m
        boolean has_lift
        boolean is_accessible
        jsonb metadata
    }
    FLOOR {
        uuid id PK
        uuid building_id FK
        int level_number
        text label
        float elevation_m
        text floorplan_url
        geometry outline_poly
    }
    ROOM_POI {
        uuid id PK
        uuid floor_id FK
        uuid nav_node_id FK
        text code
        text name
        text category
        text department
        text[] aliases
        geometry centroid
        geometry polygon
        boolean is_accessible
        jsonb hours
    }
    PERSON_DIRECTORY {
        uuid id PK
        uuid room_id FK
        text full_name
        text title
        text department
        text email
        text[] aliases
    }
    NAV_NODE {
        uuid id PK
        uuid floor_id FK
        text node_type
        geometry geom
        float x_m
        float y_m
        float z_m
        text label
        boolean is_accessible
        boolean is_indoor
    }
    NAV_EDGE {
        uuid id PK
        uuid from_node_id FK
        uuid to_node_id FK
        text edge_type
        float length_m
        boolean is_bidirectional
        boolean is_step_free
        boolean is_covered
        boolean is_indoor
        float speed_factor
        float width_m
    }
    QR_ANCHOR {
        uuid id PK
        text short_code UK
        uuid nav_node_id FK
        float heading_deg
        text mount_description
        boolean is_active
        text signature
    }
    CLOSURE {
        uuid id PK
        text target_type
        uuid target_id
        text reason
        text severity
        timestamptz starts_at
        timestamptz ends_at
        boolean is_active
    }
    EVENT {
        uuid id PK
        text title
        text description
        uuid building_id FK
        uuid room_id FK
        timestamptz starts_at
        timestamptz ends_at
        text organizer
        boolean is_active
    }
    ADMIN_USER {
        uuid id PK
        text email UK
        text password_hash
        text role
        boolean is_active
    }
    AUDIT_LOG {
        uuid id PK
        uuid actor_id FK
        text action
        text entity_type
        uuid entity_id
        jsonb diff
        timestamptz created_at
    }
```

### 6.3 Enum Values & Routing Cost Model
- **`nav_node.node_type`:** `corridor`, `junction`, `entrance`, `room_door`, `stair_landing`, `lift_landing`, `ramp_landing`, `outdoor_waypoint`, `facility`
- **`nav_edge.edge_type`:** `walkway`, `corridor`, `doorway`, `stairs`, `lift`, `ramp`, `escalator`, `crosswalk`
- **`room_poi.category`:** `classroom`, `lab`, `office`, `canteen`, `restroom`, `library`, `auditorium`, `parking`, `help_desk`, `medical`, `sports`, `atm`, `other`
- **`closure.target_type`:** `node`, `edge`, `room`, `building`, `floor`
- **`closure.severity`:** `blocked` (excluded from routing), `advisory` (warning only, still traversable)

#### A* Edge Cost Formula
Base travel time (seconds):

$$t(e) = \frac{\text{length\_m}(e)}{v_{\text{base}} \cdot \text{speed\_factor}(e)} + t_{\text{transition}}(e)$$

Where:
- `v_base`: `1.35 m/s` (standard walking), `1.0 m/s` (step-free mode).
- `t_transition`: fixed wait/transition penalty (e.g., `25 s` for lift, `12 s` per floor for stairs, `0 s` for level corridors).

Profile rules:
- **Shortest:** Use `t(e)` for all non-blocked edges.
- **Step-Free:** **Hard reject** edges where `is_step_free = false` or `edge_type IN ('stairs', 'escalator')`. Apply small preference bonus to lifts/ramps and wide edges.
- **Covered:** Multiply uncovered outdoor edge cost by `3.0` (`is_covered = false AND is_indoor = false`) so the router detours through arcades/corridors unless far longer.

Heuristic `h(n, goal)`: 3D Euclidean distance in meters divided by max walking speed (`1.5 m/s`), ensuring admissibility and fast convergence.

### 6.4 Key Indexes
- GiST spatial indexes on `building.footprint_poly`, `nav_node.geom`, `room_poi.centroid`.
- GIN trigram (`pg_trgm`) indexes on `room_poi.name`, `room_poi.code`, `building.name`, `person_directory.full_name`, and GIN array index on `aliases`.
- B-tree indexes on `nav_node.floor_id`, `nav_edge.from_node_id`, `nav_edge.to_node_id`, `closure(is_active, starts_at, ends_at)`, `qr_anchor.short_code`.

---

## 7. API Design

Base path: `/api/v1` (JSON over HTTPS). Errors follow RFC 7807-style `{ error: { code, message, details } }`.

### 7.1 Public Navigation & Campus Endpoints

| Method | Endpoint | Purpose | Key Params / Body |
|---|---|---|---|
| `GET` | `/campus` | Campus origin, boundary, graph version, active summary | — |
| `GET` | `/buildings` | List buildings with footprints, heights, floor counts | `?category=&accessible=` |
| `GET` | `/buildings/:id` | Building detail, floors, POIs, active events & closures | — |
| `GET` | `/floors/:id/geometry` | GeoJSON / 3D geometry bundle for one floor | `?includeGraph=false` |
| `GET` | `/search` | Fuzzy unified search (rooms, buildings, depts, people, facilities, events) | `?q=&type=&category=&accessible=&limit=15` |
| `POST` | `/route` | Compute optimal route | `{ start, end, profile, avoidEdgeIds? }` |
| `POST` | `/route/nearest` | Find & route to nearest facility matching category | `{ start, category, profile }` |
| `POST` | `/anchors/resolve` | Validate and resolve scanned QR payload to node/floor/heading | `{ payload }` |
| `POST` | `/voice/intent` | Parse natural-language command into structured intent + entities | `{ text, locale, context? }` |
| `GET` | `/alerts/closures` | Active and upcoming closures | `?includeUpcoming=true` |
| `GET` | `/events` | Active and upcoming campus events | `?buildingId=&from=&to=` |
| `GET` | `/stream/alerts` | **SSE** stream pushing `closure.updated`, `event.updated`, `graph.updated` | `Last-Event-ID` |

#### Example `POST /api/v1/route` Request & Response
```json
// Request
{
  "start": { "type": "gps", "lat": 12.9716, "lng": 77.5946 },
  "end": { "type": "room", "id": "uuid-room-cs-204" },
  "profile": "step_free"
}

// Response (200 OK)
{
  "graphVersion": 42,
  "profile": "step_free",
  "distanceM": 218.4,
  "etaSeconds": 243,
  "floorChanges": 1,
  "warnings": [
    { "type": "closure_detour", "message": "Main Courtyard ramp closed; routed via Library Arcade." }
  ],
  "startNode": { "id": "uuid-n1", "snappedDistanceM": 4.2, "floorId": "uuid-outdoor" },
  "endNode": { "id": "uuid-n89", "floorId": "uuid-cs-f2" },
  "polyline": [
    { "nodeId": "uuid-n1", "lat": 12.97161, "lng": 77.59463, "x": 12.1, "y": 4.0, "z": 0.0, "floorId": "uuid-outdoor", "floorLevel": 0 }
  ],
  "steps": [
    {
      "index": 0,
      "instructionKey": "step.walk_toward",
      "instruction": "Walk 85 m along the Library Arcade toward Academic Block A.",
      "distanceM": 85.0,
      "durationS": 85,
      "edgeType": "walkway",
      "isCovered": true,
      "floorLevel": 0,
      "anchorNodeId": "uuid-n1"
    },
    {
      "index": 1,
      "instructionKey": "step.take_lift",
      "instruction": "Take Lift A up to Floor 2.",
      "distanceM": 0,
      "durationS": 37,
      "edgeType": "lift",
      "fromFloor": 0,
      "toFloor": 2,
      "anchorNodeId": "uuid-n45"
    }
  ]
}
```
Error when no route exists (e.g., all lifts closed in `step_free` mode): `422 Unprocessable Entity` with `code: "ROUTE_BLOCKED"` and details naming the blocking closure plus optional alternative profile availability (`"shortest"` available).

### 7.2 Admin Endpoints (Bearer JWT / HttpOnly Session, RBAC Required)

| Method | Endpoint | Purpose | Role |
|---|---|---|---|
| `POST` | `/admin/auth/login` | Authenticate admin user | Public |
| `POST` | `/admin/auth/logout` | Invalidate session | Any |
| `GET` | `/admin/me` | Current user & role | Any |
| `CRUD` | `/admin/buildings` | Create/list/update/delete buildings | `admin`, `editor` |
| `CRUD` | `/admin/floors` | Manage building floors & floorplans | `admin`, `editor` |
| `CRUD` | `/admin/rooms` | Manage rooms & POIs | `admin`, `editor` |
| `CRUD` | `/admin/people` | Manage faculty/staff directory | `admin`, `editor` |
| `CRUD` | `/admin/graph/nodes` | Manage navigation nodes | `admin`, `editor` |
| `CRUD` | `/admin/graph/edges` | Manage navigation edges | `admin`, `editor` |
| `POST` | `/admin/graph/validate` | Run connectivity, orphan-node & step-free integrity check | `admin`, `editor` |
| `CRUD` | `/admin/closures` | Manage closures (auto-increments `graph_version` & pushes SSE) | `admin`, `editor` |
| `CRUD` | `/admin/events` | Manage campus events | `admin`, `editor` |
| `CRUD` | `/admin/qr-anchors` | Manage QR anchors & export SVG/PNG printable sheet | `admin`, `editor` |
| `GET` | `/admin/audit-logs` | Paginated audit history | `admin` |

---

## 8. AR & Voice Design

### 8.1 AR Navigation Architecture

#### Device Capability & Fallback Flow
```mermaid
flowchart TD
    Start["User taps 'Start AR'"] --> Consent["Show Camera & Orientation Consent Sheet"]
    Consent -->|Declined| MapFallback["Return to 3D/2D Map with Message"]
    Consent -->|Accepted| Detect{"Camera API available?"}
    Detect -->|No| MapFallback
    Detect -->|Yes| Sensors{"Orientation Sensor available?"}
    Sensors -->|iOS 13+| ReqPerm["Trigger DeviceOrientationEvent.requestPermission()"]
    ReqPerm -->|Denied| QRCompassFallback["Static QR Step Guidance / 2D Map"]
    ReqPerm -->|Granted| PoseMode["Sensor-Fused AR Overlay Mode"]
    Sensors -->|Android/Supported| PoseMode
    Sensors -->|No| QRCompassFallback
    PoseMode --> CheckIndoor{"User Indoors / Weak GPS?"}
    CheckIndoor -->|Yes| PromptQR["Prompt: Scan Nearby QR Anchor"]
    CheckIndoor -->|No| GPSInit["Use Smoothed GPS + Heading"]
    PromptQR --> Lock["Pin Exact (Floor, x, y, Heading) & Show Live Arrows"]
    GPSInit --> Lock
```

#### Positioning & Calibration
1. **Outdoors (GPS > accuracy threshold ≤ 15 m):**
   - Fuse browser `watchPosition` (`enableHighAccuracy: true`) with an exponential moving average / simple Kalman filter to suppress jitter.
   - Use compass heading (`webkitCompassHeading` on iOS, `alpha` calibrated on Android `deviceorientationabsolute`).
2. **Indoors (GPS poor or user inside a building):**
   - Prompt user to scan a campus **QR Anchor** placed at entrances, lift lobbies, stair landings, and major corridor junctions.
   - **QR Payload Format:** Compact URL allowing native phone camera opening too:  
     `https://<domain>/qr/<shortCode>?sig=<hmac8>`  
     Resolves via `POST /anchors/resolve` to `{ nodeId, floorId, buildingId, x_m, y_m, z_m, headingDeg, mountDescription }`.
   - When scanned while facing the wall-mounted sign, `userFacingHeading = (anchor.headingDeg + 180) % 360` calibrates the compass offset automatically, mitigating steel/concrete magnetic distortion!
3. **Overlay Rendering:**
   - Rear camera stream via `<video playsInline muted>` (required for iOS Safari inline playback).
   - Lightweight Canvas/Three.js transparent HUD layer rendering:
     - World-projected directional 3D arrow pointing toward the next waypoint (bearing delta = `bearingToNextWaypoint - smoothedHeading`).
     - Distance readout pill (e.g., `18 m straight`) and upcoming turn preview.
     - Floor-change full-width card when reaching stairs/lift (e.g., *"Take Lift A → Floor 2, then scan Floor 2 QR"*).
     - Off-screen left/right chevron indicator when waypoint is behind the user's FOV.
   - Subtle "Drift warning" after 60–90 s indoors without a QR scan, prompting an optional re-anchor.

### 8.2 AI Voice Navigation Architecture

#### Hybrid Intent Pipeline
```mermaid
sequenceDiagram
    participant U as User
    participant Mic as Browser STT / Text Box
    participant API as /api/v1/voice/intent
    participant Rules as Fast Rule & Fuzzy Matcher
    participant LLM as LLM Adapter (Structured JSON)
    participant DB as Campus Entities & Router

    U->>Mic: "Take me to the nearest canteen step-free"
    Mic->>API: { text, locale: "en", context }
    API->>Rules: Check control cmds & exact patterns
    alt Confident Deterministic Match
        Rules-->>API: { intent: "find_nearest", category: "canteen", profile: "step_free" }
    else Complex / Ambiguous Utterance
        API->>LLM: Prompt + strict JSON schema + locale
        LLM-->>API: Structured intent JSON (never raw SQL/IDs)
    end
    API->>DB: Resolve entities & ground IDs
    DB-->>API: Grounded result / disambiguation list
    API-->>U: Route action + localized TTS reply
```

#### Structured Intent Schema (Zod-validated)
```json
{
  "intent": "navigate | find_nearest | search | set_profile | query_closures | query_events | control_repeat | control_mute | control_stop | clarify",
  "targetQuery": "string | null",
  "category": "canteen | restroom | library | lab | classroom | office | parking | help_desk | medical | null",
  "profile": "shortest | step_free | covered | null",
  "confidence": 0.0,
  "clarificationQuestion": "string | null"
}
```
- **Grounding rule:** The LLM *never* fabricates coordinates, room numbers, or opening hours. It only extracts intent slots; entity resolution and facts always come from PostgreSQL/PostGIS and the A* router.
- **Spoken Turn-by-Turn Engine:**
  - Uses `window.speechSynthesis` with a single-queue manager (cancels stale utterances when rerouting).
  - Step trigger thresholds: speak upcoming turn at ~15 m before waypoint, confirmation on arrival, immediate interruption for critical closure alerts.
  - Rate/pitch controls, mute toggle, and "Repeat" button visible in both 2D/3D/AR views.
- **Multilingual Design (English First):**
  - All templates live under `locales/<bcp47>/voice.json` (e.g., `step.turn_left: "In {{distance}} meters, turn left toward {{landmark}}."`).
  - Entity `aliases` support transliterated/local-language names (e.g., *"bhojanalaya"*, *"mess"*, *"cafeteria"*).
  - STT/TTS language tag driven by user's selected locale (`en-IN` / `en-US` default, extensible to `ta-IN`, `hi-IN`, etc.).

---

## 9. Risks & Mitigations

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| **R1** | iOS Safari lacks WebXR and imposes strict camera/motion permissions | High | High | Use camera + `DeviceOrientationEvent` HUD + QR anchors rather than WebXR-only; trigger permissions strictly from tap gestures; test on real iOS Safari early. |
| **R2** | Indoor compass drift from rebar/electronics/Wi-Fi | High | Medium | Anchor heading directly when scanning wall-mounted QR codes; smooth sensor readings; show off-axis indicators and re-scan nudges indoors. |
| **R3** | Poor indoor GPS causes wrong floor/building snapping | High | High | Require explicit floor awareness indoors; never snap GPS silently to indoor upper floors without user/QR confirmation; make manual start + QR scan one tap away. |
| **R4** | Web Speech API inconsistent across browsers (iOS Safari caveats, Firefox gaps) | High | Medium | Always pair voice button with a first-class text command bar sharing the exact same `/voice/intent` pipeline; keep STT behind a replaceable adapter interface. |
| **R5** | LLM latency, API outage, cost, or hallucinated campus destinations | Medium | High | Handle simple/control commands with a fast deterministic parser; enforce strict Zod JSON schema; ground every entity against PostgreSQL; gracefully fall back to fuzzy search if LLM times out (>1.5 s). |
| **R6** | Graph data inaccuracies (disconnected rooms, missing lift links, stale closures) | Medium | High | Build `/admin/graph/validate` connectivity & step-free reachability checks; display closure timestamps; keep audit logs; allow user "Report issue" hook later. |
| **R7** | Heavy 3D/AR bundles slow down low-end Android devices | Medium | Medium | Code-split Three.js/R3F and AR scanner; keep 2D core ultra-light; use instanced/low-poly campus geometry and cap pixel ratio on mobile; respect `prefers-reduced-motion`. |
| **R8** | QR anchor tampering / spoofing or worn labels | Low | Medium | Include truncated HMAC signature on QR URLs; validate active status server-side; print high-contrast durable labels with human-readable fallback short codes. |
| **R9** | High battery drain during AR + GPS + 3D sessions | Medium | Medium | Stop camera stream, orientation listeners, and `watchPosition` immediately on route exit or tab blur (`visibilitychange`); default to 2D view when screen-locked. |
| **R10** | Accessibility gaps in visual-only 3D/AR views | Medium | High | Treat the synchronized text turn list, High Contrast theme, screen reader live announcements, and voice output as first-class peers to 3D and AR. |

---

## 10. Phased Implementation Plan & Acceptance Criteria

No application code will be written until this specification is approved. Implementation proceeds strictly phase by phase.

### Phase 1: Foundation, 2D Campus Map & Multi-Floor Routing
**Scope:** Monorepo/project scaffold, PostgreSQL + PostGIS schema & migrations, realistic seeded sample campus (multiple multi-floor buildings, outdoor walkways, covered arcades, stairs, lifts, ramps, rooms, people, facilities, sample closures & events), in-memory A* routing engine, core REST + SSE APIs, unified fuzzy search, responsive 2D map with floor switcher, closure alerts, live rerouting, ETA, consent manager, High Contrast mode, and full keyboard/screen-reader accessibility.

**Acceptance Criteria:**
- [ ] Database schema migrates cleanly with PostGIS spatial indexes and `pg_trgm` search indexes, populated via repeatable seed script.
- [ ] Unified search finds rooms, buildings, departments, people, and facilities in **< 300 ms** p95.
- [ ] Routing supports **Shortest**, **Step-Free** (strictly excludes stairs), and **Covered** (prefers sheltered edges) across multiple floors in **< 2 s** end-to-end (**< 50 ms** engine compute).
- [ ] Blocked closure triggers a visible alert and either reroutes automatically or explains clearly (`ROUTE_BLOCKED`) when no valid route exists for the chosen profile.
- [ ] Floor switcher updates indoor GeoJSON rooms and route segments cleanly.
- [ ] Location permission is never requested automatically on load; manual start/destination works seamlessly.
- [ ] Core flows pass keyboard navigation and basic screen-reader audit, and High Contrast theme toggles cleanly.
- [ ] Unit tests cover A* shortest/step-free/covered, multi-floor lifts/stairs, and closure exclusions.

### Phase 2: Interactive 3D Digital Campus
**Scope:** Lazy-loaded Three.js / React Three Fiber 3D scene built from the same campus coordinates/PostGIS data, orbit/pan/zoom/touch controls, clickable buildings & rooms with detail drawer, floor-by-floor isolation/cutaway/exploded view, 3D route ribbon spanning outdoor paths, vertical connectors, and indoor floors.

**Acceptance Criteria:**
- [ ] 3D bundle loads lazily without degrading Phase 1 2D load time.
- [ ] Smooth orbit, zoom, pan, and reset work on desktop mouse and mobile touch.
- [ ] Clicking/tapping any building opens details (floors, departments, timings, active events, closures) and offers "Navigate Here".
- [ ] Selecting a floor cleanly isolates or ghosts upper floors and highlights rooms/corridors on that floor.
- [ ] Active route renders accurately in 3D across floors and stays synchronized with the 2D view and step list.
- [ ] Respects High Contrast mode and `prefers-reduced-motion`.

### Phase 3: AI Voice Navigation
**Scope:** `/api/v1/voice/intent` hybrid parser (deterministic rules + LLM adapter with strict JSON schema & grounding), Web Speech API STT + TTS wrapper, text command input parity, disambiguation cards, spoken turn-by-turn controller (mute, repeat, speed), and English-first i18n locale bundle structure.

**Acceptance Criteria:**
- [ ] Natural requests such as *"Take me to the nearest canteen"* and *"Step-free route to Lab 201"* resolve to grounded campus entities and trigger routing.
- [ ] Ambiguous queries return disambiguation options instead of guessing blindly.
- [ ] LLM unavailability/timeout gracefully falls back to rule-based + fuzzy search without crashing.
- [ ] Spoken turn-by-turn directions play cleanly via TTS with working mute, repeat, and speed controls, and cancel cleanly on reroute/stop.
- [ ] Text command input offers 100% functional parity on browsers without Web Speech API.
- [ ] All voice templates and UI copy live in externalized `en` locale files ready for additional languages.
- [ ] Microphone is requested only on explicit push-to-talk tap; no raw audio is persisted.

### Phase 4: AR Navigation & Indoor QR Anchors
**Scope:** Rear-camera AR overlay with directional arrow, distance pill, off-axis indicators, and floor-change banners; integrated QR scanner supporting HMAC-signed campus anchors; heading calibration & drift warning; automatic capability detection & 3D/2D fallback; iOS Safari permission flow.

**Acceptance Criteria:**
- [ ] Camera and orientation prompts appear only after explicit user tap and rationale confirmation.
- [ ] Scanning a valid QR anchor immediately pins user location `(building, floor, x, y)` and calibrates heading.
- [ ] Invalid/tampered/inactive QR codes show a clear error and never corrupt navigation state.
- [ ] Directional arrow rotates responsively relative to device heading and updates distance/floor instructions along route steps.
- [ ] Devices without camera/sensors (or where permissions are denied) cleanly fall back to 3D/2D map navigation with a clear message.
- [ ] Exiting AR or backgrounding the tab immediately stops camera tracks and sensor listeners.

### Phase 5: Full Admin Panel & Production Hardening
**Scope:** Authenticated Admin UI with RBAC (`admin`, `editor`), CRUD forms & map-assisted editors for buildings, floors, rooms/POIs, people, nav nodes/edges, closures, events, QR anchor generator (printable PNG/SVG sheets), graph connectivity validator, audit log viewer, SSE live broadcast verification, end-to-end tests, security/rate-limit hardening, and deployment docs (Docker Compose).

**Acceptance Criteria:**
- [ ] Unauthenticated requests to `/admin/*` are rejected; RBAC enforces `admin`-only audit logs.
- [ ] Creating or editing a closure via Admin UI immediately invalidates the routing graph, affects subsequent routes in < 2 s, and pushes a live alert to connected clients via SSE.
- [ ] Graph validator detects orphaned nodes, disconnected rooms, and missing step-free paths.
- [ ] Admins can export printable QR anchor sheets containing valid signed URLs and human-readable fallback codes.
- [ ] Every admin mutation writes an entry to `audit_logs`.
- [ ] Full smoke verification passes on Android Chrome, iOS Safari, and Desktop browsers with zero critical WCAG 2.1 AA violations on core flows.

---

## 11. Assumptions

1. **Sample Campus Data for Development:** Until real floorplans/survey coordinates are supplied, we will seed a realistic synthetic multi-building campus (e.g., 5 buildings, 2–4 floors each, outdoor plaza, covered walkways, stairs, lifts, ramps, canteen, library, labs, offices, restrooms, and sample faculty) so every feature works end-to-end from Phase 1.
2. **LLM Provider Abstraction:** Voice intent extraction will support a configurable LLM provider via environment variables (e.g., Gemini API or OpenAI-compatible endpoint) plus a fully functional deterministic local parser fallback so development/demo works even without an API key.
3. **Authentication Scope:** End users (students, visitors, faculty) do **not** require accounts or login to search, route, use 3D, voice, or AR. Only Campus Administrators authenticate for the Admin Panel.
4. **No Native App Install Required:** Everything runs as a responsive mobile-first web app (PWA-ready manifest/icons can be added during hardening, without full offline map-tile caching in Phase 1).
5. **Single Campus Initially:** The data model includes `campus_id` for future multi-campus support, while Phase 1–5 UI targets a single active campus.
6. **English First:** Initial UI copy, search aliases, and STT/TTS templates ship in English (`en`), with i18n keys wired from day one so additional languages only require adding locale files.
7. **Deployment Baseline:** PostgreSQL + PostGIS will be provided via Docker Compose or a hosted Postgres instance; if unavailable in a local sandbox during initial development, we should agree whether to run Docker or include a dev-only fallback store.

---

## 12. Open Questions for Approval

Please review and confirm your preferences before I begin Phase 1:

1. **Campus Data:** Do you have a specific campus (real building names, coordinates, or floorplans/GeoJSON/CAD/PDF images) you want modeled, or should I build a rich synthetic demo campus first that can be replaced via the Admin Panel?
2. **Local Database Setup:** Do you have Docker / PostgreSQL + PostGIS available locally on this machine, or should I confirm/include a lightweight local fallback for quick dev previews alongside the production PostgreSQL + PostGIS schema?
3. **LLM Provider for Phase 3:** Which LLM provider/API would you like wired in (e.g., Gemini API, OpenAI, or local Ollama), with the rule-based parser always acting as fallback?
4. **Base Map Provider:** For outdoor 2D tiles, is OpenStreetMap (or Carto/MapTiler free tier) acceptable, or do you want a completely self-contained campus vector map with zero external tile requests?
5. **Additional Languages:** Beyond English, which target languages should we prioritize in the i18n alias/voice design (e.g., Tamil, Hindi, Spanish)?
6. **QR Anchor Format & Printing:** Should QR codes embed a configurable domain URL (for scanning from the native phone camera app directly into the web app) plus a short manual fallback code (e.g., `B1-F2-LIFT-A`)?
7. **Admin Editing UX:** For Phase 5, is form + coordinate/interactive 2D map-click editing sufficient, or do you expect CAD/GeoJSON bulk upload support as part of Phase 5?
8. **Offline / PWA Support:** Should basic PWA installation and last-route caching be included in Phase 5, or kept strictly out of scope for v1?

---

*Next step: Once you approve `spec.md` (and share answers to any open questions), I will begin **Phase 1: Foundation, 2D Campus Map & Multi-Floor Routing**.*
