CREATE TABLE seat_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  show_id uuid NOT NULL REFERENCES shows(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CONVERTED', 'RELEASED', 'EXPIRED')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, show_id),
  UNIQUE (id, show_id, user_id),
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX seat_holds_expiry_active_idx ON seat_holds (expires_at, id) WHERE status = 'ACTIVE';
CREATE INDEX seat_holds_user_created_idx ON seat_holds (user_id, created_at DESC);
ALTER TABLE show_seat_inventory ADD CONSTRAINT show_inventory_id_show_seat_unique UNIQUE (id, show_id, seat_id);

CREATE TABLE seat_hold_items (
  hold_id uuid NOT NULL,
  show_id uuid NOT NULL,
  inventory_id uuid NOT NULL,
  seat_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (hold_id, show_id) REFERENCES seat_holds(id, show_id) ON DELETE RESTRICT,
  FOREIGN KEY (inventory_id, show_id, seat_id) REFERENCES show_seat_inventory(id, show_id, seat_id) ON DELETE RESTRICT,
  PRIMARY KEY (hold_id, inventory_id)
);
CREATE INDEX seat_hold_items_hold_idx ON seat_hold_items (hold_id, inventory_id);

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  show_id uuid NOT NULL REFERENCES shows(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  hold_id uuid NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'PENDING_PAYMENT' CHECK (status IN ('PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED', 'EXPIRED')),
  total_amount numeric(12, 2) NOT NULL CHECK (total_amount >= 0),
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (hold_id, show_id, user_id) REFERENCES seat_holds(id, show_id, user_id) ON DELETE RESTRICT,
  UNIQUE (id, show_id),
  UNIQUE (id, user_id),
  UNIQUE (id, show_id, user_id),
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX bookings_user_created_idx ON bookings (user_id, created_at DESC);
CREATE INDEX bookings_created_idx ON bookings (created_at DESC);
CREATE INDEX bookings_status_expiry_idx ON bookings (expires_at, id) WHERE status = 'PENDING_PAYMENT';
CREATE INDEX bookings_show_status_idx ON bookings (show_id, status);

CREATE TABLE booking_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL,
  show_id uuid NOT NULL,
  inventory_id uuid NOT NULL,
  seat_id uuid NOT NULL,
  row_label_snapshot text NOT NULL,
  seat_label_snapshot text NOT NULL,
  seat_category_code_snapshot text NOT NULL,
  seat_category_name_snapshot text NOT NULL,
  price_amount numeric(10, 2) NOT NULL CHECK (price_amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (booking_id, show_id) REFERENCES bookings(id, show_id) ON DELETE RESTRICT,
  FOREIGN KEY (inventory_id, show_id, seat_id) REFERENCES show_seat_inventory(id, show_id, seat_id) ON DELETE RESTRICT,
  UNIQUE (booking_id, seat_id),
  UNIQUE (id, booking_id, show_id)
);
CREATE INDEX booking_items_show_seat_idx ON booking_items (show_id, seat_id);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL,
  user_id uuid NOT NULL,
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  status text NOT NULL CHECK (status IN ('SUCCEEDED', 'FAILED', 'REFUNDED')),
  amount numeric(12, 2) NOT NULL CHECK (amount >= 0),
  simulated_reference text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (booking_id, user_id) REFERENCES bookings(id, user_id) ON DELETE RESTRICT,
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX payments_booking_created_idx ON payments (booking_id, created_at DESC);
CREATE INDEX payments_created_idx ON payments (created_at DESC);
CREATE UNIQUE INDEX payments_one_success_per_booking_idx ON payments (booking_id) WHERE status IN ('SUCCEEDED', 'REFUNDED');
CREATE INDEX users_admin_name_trgm_idx ON users USING gin (full_name gin_trgm_ops);
CREATE INDEX users_admin_email_trgm_idx ON users USING gin (email gin_trgm_ops);

CREATE TABLE tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL,
  booking_item_id uuid NOT NULL UNIQUE,
  show_id uuid NOT NULL,
  user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'VALID' CHECK (status IN ('VALID', 'USED', 'CANCELLED')),
  issued_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (booking_item_id, booking_id, show_id) REFERENCES booking_items(id, booking_id, show_id) ON DELETE RESTRICT,
  FOREIGN KEY (booking_id, user_id) REFERENCES bookings(id, user_id) ON DELETE RESTRICT,
  UNIQUE (id, show_id)
);
CREATE INDEX tickets_user_issued_idx ON tickets (user_id, issued_at DESC);
CREATE INDEX tickets_show_status_idx ON tickets (show_id, status);

ALTER TABLE show_seat_inventory
  ALTER COLUMN status DROP DEFAULT,
  ALTER COLUMN status TYPE text USING status::text,
  ALTER COLUMN status SET DEFAULT 'AVAILABLE';
ALTER TABLE show_seat_inventory
  ADD COLUMN hold_id uuid,
  ADD COLUMN booking_id uuid,
  ADD COLUMN held_by_user_id uuid,
  ADD COLUMN hold_expires_at timestamptz,
  ADD CONSTRAINT show_inventory_status_check CHECK (status IN ('AVAILABLE', 'HELD', 'BOOKED', 'BLOCKED')),
  ADD CONSTRAINT show_inventory_hold_fk FOREIGN KEY (hold_id, show_id, held_by_user_id) REFERENCES seat_holds(id, show_id, user_id) ON DELETE RESTRICT,
  ADD CONSTRAINT show_inventory_booking_fk FOREIGN KEY (booking_id, show_id, held_by_user_id) REFERENCES bookings(id, show_id, user_id) ON DELETE RESTRICT,
  ADD CONSTRAINT show_inventory_holder_fk FOREIGN KEY (held_by_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  ADD CONSTRAINT show_inventory_ownership_check CHECK (
    (status = 'AVAILABLE' AND hold_id IS NULL AND booking_id IS NULL AND held_by_user_id IS NULL AND hold_expires_at IS NULL) OR
    (status = 'BLOCKED' AND hold_id IS NULL AND booking_id IS NULL AND held_by_user_id IS NULL AND hold_expires_at IS NULL) OR
    (status = 'HELD' AND hold_expires_at IS NOT NULL AND held_by_user_id IS NOT NULL AND ((hold_id IS NOT NULL AND booking_id IS NULL) OR (hold_id IS NULL AND booking_id IS NOT NULL))) OR
    (status = 'BOOKED' AND hold_id IS NULL AND booking_id IS NOT NULL AND held_by_user_id IS NOT NULL AND hold_expires_at IS NULL)
  );
CREATE INDEX show_inventory_hold_expiry_idx ON show_seat_inventory (hold_expires_at, id) WHERE status = 'HELD';
CREATE INDEX show_inventory_booking_idx ON show_seat_inventory (booking_id) WHERE booking_id IS NOT NULL;

CREATE TRIGGER seat_holds_set_updated_at BEFORE UPDATE ON seat_holds FOR EACH ROW EXECUTE FUNCTION evenza_set_updated_at();
CREATE TRIGGER bookings_set_updated_at BEFORE UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION evenza_set_updated_at();
CREATE TRIGGER tickets_set_updated_at BEFORE UPDATE ON tickets FOR EACH ROW EXECUTE FUNCTION evenza_set_updated_at();
