CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TYPE venue_status AS ENUM ('ACTIVE', 'INACTIVE');
CREATE TYPE hall_status AS ENUM ('ACTIVE', 'INACTIVE');
CREATE TYPE show_status AS ENUM ('SCHEDULED', 'CANCELLED', 'COMPLETED');
CREATE TYPE show_seat_status AS ENUM ('AVAILABLE', 'BLOCKED');

CREATE TABLE cities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  state text NOT NULL CHECK (length(trim(state)) BETWEEN 1 AND 120),
  country_code char(2) NOT NULL DEFAULT 'IN' CHECK (country_code ~ '^[A-Z]{2}$'),
  timezone text NOT NULL CHECK (length(trim(timezone)) BETWEEN 1 AND 100),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX cities_normalized_name_unique_idx
  ON cities (lower(name), lower(state), country_code);
CREATE INDEX cities_active_name_idx ON cities (is_active, name);

CREATE TABLE venues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_id uuid NOT NULL REFERENCES cities(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 160),
  address_line_1 text NOT NULL CHECK (length(trim(address_line_1)) BETWEEN 1 AND 240),
  address_line_2 text,
  locality text,
  postal_code text NOT NULL CHECK (length(trim(postal_code)) BETWEEN 1 AND 20),
  description text NOT NULL DEFAULT '',
  image_ref text,
  status venue_status NOT NULL DEFAULT 'ACTIVE',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, city_id)
);

CREATE UNIQUE INDEX venues_city_name_lower_unique_idx ON venues (city_id, lower(name));
CREATE INDEX venues_city_status_name_idx ON venues (city_id, status, name);

CREATE TABLE halls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id uuid NOT NULL REFERENCES venues(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  hall_type text NOT NULL DEFAULT 'OTHER'
    CHECK (hall_type IN ('SCREEN', 'AUDITORIUM', 'ARENA', 'THEATRE', 'OTHER')),
  description text NOT NULL DEFAULT '',
  status hall_status NOT NULL DEFAULT 'ACTIVE',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, venue_id)
);

CREATE UNIQUE INDEX halls_venue_name_lower_unique_idx ON halls (venue_id, lower(name));
CREATE INDEX halls_venue_status_name_idx ON halls (venue_id, status, name);

CREATE TABLE seat_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z][A-Z0-9_]{1,39}$'),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '',
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX seat_categories_name_lower_unique_idx ON seat_categories (lower(name));
CREATE INDEX seat_categories_active_order_idx ON seat_categories (is_active, display_order, name);

CREATE TABLE hall_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hall_id uuid NOT NULL REFERENCES halls(id) ON DELETE RESTRICT,
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 20),
  display_order integer NOT NULL CHECK (display_order >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, hall_id),
  UNIQUE (hall_id, display_order)
);

CREATE UNIQUE INDEX hall_rows_hall_label_lower_unique_idx ON hall_rows (hall_id, lower(label));
CREATE INDEX hall_rows_hall_active_order_idx ON hall_rows (hall_id, is_active, display_order);

CREATE TABLE seats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hall_id uuid NOT NULL,
  hall_row_id uuid NOT NULL,
  seat_category_id uuid NOT NULL REFERENCES seat_categories(id) ON DELETE RESTRICT,
  seat_number integer NOT NULL CHECK (seat_number > 0),
  seat_label text NOT NULL CHECK (length(trim(seat_label)) BETWEEN 1 AND 30),
  column_order integer NOT NULL CHECK (column_order >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (hall_row_id, hall_id) REFERENCES hall_rows(id, hall_id) ON DELETE RESTRICT,
  UNIQUE (id, hall_id),
  UNIQUE (hall_row_id, seat_number),
  UNIQUE (hall_row_id, column_order)
);

CREATE UNIQUE INDEX seats_hall_label_lower_unique_idx ON seats (hall_id, lower(seat_label));
CREATE INDEX seats_hall_row_active_order_idx ON seats (hall_id, hall_row_id, is_active, column_order);
CREATE INDEX seats_category_active_idx ON seats (seat_category_id, is_active);

CREATE TABLE shows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  hall_id uuid NOT NULL REFERENCES halls(id) ON DELETE RESTRICT,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status show_status NOT NULL DEFAULT 'SCHEDULED',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  UNIQUE (id, hall_id)
);

ALTER TABLE shows
  ADD CONSTRAINT shows_hall_no_overlapping_times
  EXCLUDE USING gist (
    hall_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (status <> 'CANCELLED');

CREATE INDEX shows_event_status_start_idx ON shows (event_id, status, starts_at);
CREATE INDEX shows_hall_status_start_idx ON shows (hall_id, status, starts_at);

CREATE TABLE show_seat_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  show_id uuid NOT NULL,
  hall_id uuid NOT NULL,
  seat_id uuid NOT NULL,
  seat_category_id uuid NOT NULL REFERENCES seat_categories(id) ON DELETE RESTRICT,
  row_label_snapshot text NOT NULL,
  seat_label_snapshot text NOT NULL,
  seat_category_code_snapshot text NOT NULL,
  seat_category_name_snapshot text NOT NULL,
  price_amount numeric(10, 2) NOT NULL CHECK (price_amount >= 0),
  status show_seat_status NOT NULL DEFAULT 'AVAILABLE',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (show_id, hall_id) REFERENCES shows(id, hall_id) ON DELETE RESTRICT,
  FOREIGN KEY (seat_id, hall_id) REFERENCES seats(id, hall_id) ON DELETE RESTRICT,
  UNIQUE (show_id, seat_id),
  UNIQUE (id, show_id)
);

CREATE INDEX show_seat_inventory_show_status_idx ON show_seat_inventory (show_id, status);
CREATE INDEX show_seat_inventory_show_category_idx ON show_seat_inventory (show_id, seat_category_id);

CREATE TRIGGER cities_set_updated_at
BEFORE UPDATE ON cities
FOR EACH ROW EXECUTE FUNCTION evenza_set_updated_at();
CREATE TRIGGER venues_set_updated_at
BEFORE UPDATE ON venues
FOR EACH ROW EXECUTE FUNCTION evenza_set_updated_at();
CREATE TRIGGER halls_set_updated_at
BEFORE UPDATE ON halls
FOR EACH ROW EXECUTE FUNCTION evenza_set_updated_at();
CREATE TRIGGER seat_categories_set_updated_at
BEFORE UPDATE ON seat_categories
FOR EACH ROW EXECUTE FUNCTION evenza_set_updated_at();
CREATE TRIGGER hall_rows_set_updated_at
BEFORE UPDATE ON hall_rows
FOR EACH ROW EXECUTE FUNCTION evenza_set_updated_at();
CREATE TRIGGER seats_set_updated_at
BEFORE UPDATE ON seats
FOR EACH ROW EXECUTE FUNCTION evenza_set_updated_at();
CREATE TRIGGER shows_set_updated_at
BEFORE UPDATE ON shows
FOR EACH ROW EXECUTE FUNCTION evenza_set_updated_at();
CREATE TRIGGER show_seat_inventory_set_updated_at
BEFORE UPDATE ON show_seat_inventory
FOR EACH ROW EXECUTE FUNCTION evenza_set_updated_at();
