-- Smart Campus Navigation — PostgreSQL + PostGIS Initial Schema
-- Prepared for switching CampusRepository from InMemoryCampusRepository to PostgisCampusRepository.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS campuses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  origin_lat DOUBLE PRECISION NOT NULL,
  origin_lng DOUBLE PRECISION NOT NULL,
  origin_alt_m DOUBLE PRECISION NOT NULL DEFAULT 0,
  bounds_json JSONB NOT NULL,
  graph_version INTEGER NOT NULL DEFAULT 1,
  data_notice TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS buildings (
  id TEXT PRIMARY KEY,
  campus_id TEXT NOT NULL REFERENCES campuses(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  footprint_json JSONB NOT NULL,
  footprint_poly geometry(Polygon, 4326),
  height_m DOUBLE PRECISION NOT NULL,
  floors INTEGER NOT NULL,
  has_lift BOOLEAN NOT NULL DEFAULT true,
  is_accessible BOOLEAN NOT NULL DEFAULT true,
  color TEXT NOT NULL,
  hours TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_buildings_footprint_poly ON buildings USING GIST (footprint_poly);
CREATE INDEX IF NOT EXISTS idx_buildings_name_trgm ON buildings USING GIN (name gin_trgm_ops);

CREATE TABLE IF NOT EXISTS floors (
  id TEXT PRIMARY KEY,
  building_id TEXT NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  level_number INTEGER NOT NULL,
  label TEXT NOT NULL,
  elevation_m DOUBLE PRECISION NOT NULL,
  outline_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS nav_nodes (
  id TEXT PRIMARY KEY,
  building_id TEXT REFERENCES buildings(id) ON DELETE SET NULL,
  floor_id TEXT REFERENCES floors(id) ON DELETE SET NULL,
  floor_level INTEGER NOT NULL,
  node_type TEXT NOT NULL,
  geom geometry(PointZ, 4326),
  x_m DOUBLE PRECISION NOT NULL,
  y_m DOUBLE PRECISION NOT NULL,
  z_m DOUBLE PRECISION NOT NULL DEFAULT 0,
  label TEXT NOT NULL,
  is_accessible BOOLEAN NOT NULL DEFAULT true,
  is_indoor BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_nav_nodes_geom ON nav_nodes USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_nav_nodes_floor_id ON nav_nodes (floor_id);

CREATE TABLE IF NOT EXISTS nav_edges (
  id TEXT PRIMARY KEY,
  from_node_id TEXT NOT NULL REFERENCES nav_nodes(id) ON DELETE CASCADE,
  to_node_id TEXT NOT NULL REFERENCES nav_nodes(id) ON DELETE CASCADE,
  edge_type TEXT NOT NULL,
  length_m DOUBLE PRECISION NOT NULL,
  is_bidirectional BOOLEAN NOT NULL DEFAULT true,
  is_step_free BOOLEAN NOT NULL DEFAULT true,
  is_covered BOOLEAN NOT NULL DEFAULT false,
  is_indoor BOOLEAN NOT NULL DEFAULT false,
  speed_factor DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  width_m DOUBLE PRECISION NOT NULL DEFAULT 2.0,
  label TEXT
);

CREATE INDEX IF NOT EXISTS idx_nav_edges_from ON nav_edges (from_node_id);
CREATE INDEX IF NOT EXISTS idx_nav_edges_to ON nav_edges (to_node_id);

CREATE TABLE IF NOT EXISTS rooms_poi (
  id TEXT PRIMARY KEY,
  building_id TEXT REFERENCES buildings(id) ON DELETE SET NULL,
  floor_id TEXT REFERENCES floors(id) ON DELETE SET NULL,
  floor_level INTEGER NOT NULL,
  nav_node_id TEXT NOT NULL REFERENCES nav_nodes(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  department TEXT,
  aliases TEXT[] NOT NULL DEFAULT '{}',
  center_json JSONB NOT NULL,
  polygon_json JSONB NOT NULL,
  centroid geometry(Point, 4326),
  is_accessible BOOLEAN NOT NULL DEFAULT true,
  capacity INTEGER,
  hours TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_rooms_centroid ON rooms_poi USING GIST (centroid);
CREATE INDEX IF NOT EXISTS idx_rooms_name_trgm ON rooms_poi USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_rooms_code_trgm ON rooms_poi USING GIN (code gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_rooms_aliases ON rooms_poi USING GIN (aliases);

CREATE TABLE IF NOT EXISTS closures (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  title TEXT NOT NULL,
  reason TEXT NOT NULL,
  severity TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_closures_active ON closures (is_active, starts_at, ends_at);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  building_id TEXT REFERENCES buildings(id) ON DELETE CASCADE,
  room_id TEXT REFERENCES rooms_poi(id) ON DELETE CASCADE,
  organizer TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  category TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS people_directory (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  title TEXT NOT NULL,
  department TEXT NOT NULL,
  email TEXT NOT NULL,
  room_id TEXT NOT NULL REFERENCES rooms_poi(id) ON DELETE CASCADE,
  aliases TEXT[] NOT NULL DEFAULT '{}'
);
