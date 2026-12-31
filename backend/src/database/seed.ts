import type { PoolClient } from "pg";
import { env } from "../config/env";
import { pool } from "./pool";

type EventSeed = {
  key: string;
  title: string;
  categorySlug: string;
  categoryName: string;
  city: string;
  state: string;
  timezone: string;
  venue: string;
  hall: string;
  hallType: "SCREEN" | "AUDITORIUM" | "ARENA" | "THEATRE";
  eventType: "MOVIE" | "CONCERT" | "SPORTS" | "COMEDY" | "THEATRE" | "FESTIVAL";
  language: string;
  ageRestriction: number;
  durationMinutes: number;
  description: string;
};

const events: EventSeed[] = [
  { key: "monsoon-frames", title: "EVENZA Sample: Monsoon Frames", categorySlug: "movies", categoryName: "Movies", city: "Ahmedabad", state: "Gujarat", timezone: "Asia/Kolkata", venue: "Riverfront Arts Centre", hall: "Screen One", hallType: "SCREEN", eventType: "MOVIE", language: "Gujarati", ageRestriction: 12, durationMinutes: 138, description: "A warm Gujarati family drama follows three generations rebuilding their neighbourhood after the monsoon. Includes an interval." },
  { key: "cinema-under-stars", title: "EVENZA Sample: Cinema Under the Stars", categorySlug: "movies", categoryName: "Movies", city: "Mumbai", state: "Maharashtra", timezone: "Asia/Kolkata", venue: "Harbour View Culture Hall", hall: "Screen One", hallType: "SCREEN", eventType: "MOVIE", language: "Hindi", ageRestriction: 12, durationMinutes: 126, description: "An original Hindi romance about two musicians reconnecting through a community radio station in Mumbai." },
  { key: "garba-nights", title: "EVENZA Sample: Garba Nights Live", categorySlug: "concerts", categoryName: "Concerts", city: "Ahmedabad", state: "Gujarat", timezone: "Asia/Kolkata", venue: "Sabarmati Live Pavilion", hall: "Main Stage", hallType: "AUDITORIUM", eventType: "CONCERT", language: "Gujarati", ageRestriction: 8, durationMinutes: 150, description: "A live folk ensemble brings original garba arrangements, dhol, and guest vocalists to an all-ages evening." },
  { key: "indie-pulse", title: "EVENZA Sample: Indie Pulse India Tour", categorySlug: "concerts", categoryName: "Concerts", city: "Mumbai", state: "Maharashtra", timezone: "Asia/Kolkata", venue: "Western Sound House", hall: "Live Room", hallType: "AUDITORIUM", eventType: "CONCERT", language: "Hindi and English", ageRestriction: 16, durationMinutes: 120, description: "Four independent bands share a high-energy set of original Hindi and English songs, with a short changeover between acts." },
  { key: "western-warriors", title: "EVENZA Sample: Western Warriors vs Coastal XI", categorySlug: "sports", categoryName: "Sports", city: "Ahmedabad", state: "Gujarat", timezone: "Asia/Kolkata", venue: "Gujarat Fieldhouse", hall: "Arena A", hallType: "ARENA", eventType: "SPORTS", language: "Gujarati and Hindi", ageRestriction: 5, durationMinutes: 210, description: "A fictional city-league cricket fixture featuring the Western Warriors and Coastal XI, with family seating and a half-time break." },
  { key: "city-lights-cup", title: "EVENZA Sample: City Lights Football Cup", categorySlug: "sports", categoryName: "Sports", city: "Bengaluru", state: "Karnataka", timezone: "Asia/Kolkata", venue: "Garden City Sports Centre", hall: "Indoor Arena", hallType: "ARENA", eventType: "SPORTS", language: "English and Kannada", ageRestriction: 5, durationMinutes: 120, description: "A fictional indoor football cup brings local clubs together for an evening match and family-friendly fan activities." },
  { key: "laughing-across-india", title: "EVENZA Sample: Laughing Across India", categorySlug: "comedy", categoryName: "Comedy", city: "Delhi", state: "Delhi", timezone: "Asia/Kolkata", venue: "Capital Comedy House", hall: "Studio Theatre", hallType: "THEATRE", eventType: "COMEDY", language: "Hindi and English", ageRestriction: 16, durationMinutes: 100, description: "Three original stand-up sets explore family group chats, city commutes, and the small surprises of everyday life." },
  { key: "silk-route-stories", title: "EVENZA Sample: Stories of the Silk Route", categorySlug: "theatre", categoryName: "Theatre", city: "Kolkata", state: "West Bengal", timezone: "Asia/Kolkata", venue: "Bengal Stageworks", hall: "Black Box", hallType: "THEATRE", eventType: "THEATRE", language: "Bengali and English", ageRestriction: 12, durationMinutes: 115, description: "An original ensemble play follows a family of traders across changing generations, with live music and a post-show discussion." },
  { key: "new-stage", title: "EVENZA Sample: A New Stage", categorySlug: "theatre", categoryName: "Theatre", city: "Bengaluru", state: "Karnataka", timezone: "Asia/Kolkata", venue: "Garden City Playhouse", hall: "Main Auditorium", hallType: "THEATRE", eventType: "THEATRE", language: "English", ageRestriction: 10, durationMinutes: 105, description: "A contemporary original play about neighbours, changing streets, and finding common ground in a growing city." },
  { key: "riverfront-festival", title: "EVENZA Sample: Riverfront Arts and Food Festival", categorySlug: "festivals", categoryName: "Festivals", city: "Ahmedabad", state: "Gujarat", timezone: "Asia/Kolkata", venue: "Sabarmati Community Grounds", hall: "Festival Hall", hallType: "AUDITORIUM", eventType: "FESTIVAL", language: "Gujarati, Hindi and English", ageRestriction: 5, durationMinutes: 240, description: "A locally inspired indoor festival with independent makers, regional food stalls, acoustic performances, and scheduled family workshops." },
];

const seatCategorySeeds = [
  { code: "EVZ_STANDARD", name: "Standard", displayOrder: 1 },
  { code: "EVZ_PREMIUM", name: "Premium", displayOrder: 2 },
  { code: "EVZ_VIP", name: "VIP", displayOrder: 3 },
] as const;

const counts: Record<string, { inserted: number; reused: number; updated: number }> = {};
function record(table: string, action: "inserted" | "reused" | "updated"): void {
  counts[table] ??= { inserted: 0, reused: 0, updated: 0 };
  counts[table][action] += 1;
}

function assertLocalDevelopmentDatabase(databaseUrl: string): void {
  const database = new URL(databaseUrl);
  const hostname = database.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const databaseName = decodeURIComponent(database.pathname.slice(1));
  if (env.nodeEnv !== "development") throw new Error("Seeding is allowed only when NODE_ENV=development");
  if (!["localhost", "127.0.0.1", "::1"].includes(hostname)) throw new Error("Seeding is allowed only for a loopback PostgreSQL host");
  if (databaseName !== "evenza" || /(?:^|[_-])(?:test|prod|production)(?:$|[_-])/i.test(databaseName)) {
    throw new Error("Seeding is restricted to the local development database named evenza");
  }
}

async function findId(client: PoolClient, sql: string, values: unknown[]): Promise<string | undefined> {
  const result = await client.query<{ id: string }>(sql, values);
  return result.rows[0]?.id;
}

async function ensureCategory(client: PoolClient, seed: EventSeed): Promise<string> {
  const existing = await findId(client, "SELECT id FROM event_categories WHERE slug=$1 OR lower(name)=lower($2) ORDER BY (slug=$1) DESC LIMIT 1", [seed.categorySlug, seed.categoryName]);
  if (existing) { record("event_categories", "reused"); return existing; }
  const result = await client.query<{ id: string }>("INSERT INTO event_categories(name,slug,description) VALUES($1,$2,$3) RETURNING id", [seed.categoryName, seed.categorySlug, `Local development category: ${seed.categoryName}.`]);
  record("event_categories", "inserted");
  return result.rows[0]!.id;
}

async function ensureCity(client: PoolClient, seed: EventSeed): Promise<string> {
  const existing = await findId(client, "SELECT id FROM cities WHERE lower(name)=lower($1) AND lower(state)=lower($2) AND country_code='IN'", [seed.city, seed.state]);
  if (existing) { record("cities", "reused"); return existing; }
  const result = await client.query<{ id: string }>("INSERT INTO cities(name,state,country_code,timezone) VALUES($1,$2,'IN',$3) RETURNING id", [seed.city, seed.state, seed.timezone]);
  record("cities", "inserted");
  return result.rows[0]!.id;
}

async function ensureVenue(client: PoolClient, cityId: string, name: string, city: string): Promise<string> {
  const existing = await findId(client, "SELECT id FROM venues WHERE city_id=$1 AND lower(name)=lower($2)", [cityId, name]);
  if (existing) { record("venues", "reused"); return existing; }
  const postalCode = ({ Ahmedabad: "380001", Mumbai: "400001", Bengaluru: "560001", Delhi: "110001", Kolkata: "700001" } as const)[city as "Ahmedabad" | "Mumbai" | "Bengaluru" | "Delhi" | "Kolkata"];
  const result = await client.query<{ id: string }>("INSERT INTO venues(city_id,name,address_line_1,locality,postal_code,description) VALUES($1,$2,$3,$4,$5,$6) RETURNING id", [cityId, name, "1 Community Arts Road", "City Centre", postalCode, "Sample venue for local EVENZA development data."]);
  record("venues", "inserted");
  return result.rows[0]!.id;
}

async function ensureHall(client: PoolClient, venueId: string, name: string, hallType: EventSeed["hallType"]): Promise<string> {
  const existing = await findId(client, "SELECT id FROM halls WHERE venue_id=$1 AND lower(name)=lower($2)", [venueId, name]);
  if (existing) { record("halls", "reused"); return existing; }
  const result = await client.query<{ id: string }>("INSERT INTO halls(venue_id,name,hall_type,description) VALUES($1,$2,$3,$4) RETURNING id", [venueId, name, hallType, "Development sample hall with generated seating layout."]);
  record("halls", "inserted");
  return result.rows[0]!.id;
}

async function ensureSeatCategory(client: PoolClient, seed: typeof seatCategorySeeds[number]): Promise<string> {
  const existing = await findId(client, "SELECT id FROM seat_categories WHERE code=$1 OR lower(name)=lower($2) ORDER BY (code=$1) DESC LIMIT 1", [seed.code, seed.name]);
  if (existing) { record("seat_categories", "reused"); return existing; }
  const result = await client.query<{ id: string }>("INSERT INTO seat_categories(code,name,display_order,description) VALUES($1,$2,$3,$4) RETURNING id", [seed.code, seed.name, seed.displayOrder, `Sample ${seed.name.toLowerCase()} seating.`]);
  record("seat_categories", "inserted");
  return result.rows[0]!.id;
}

async function ensureLayout(client: PoolClient, hallId: string, categories: string[]): Promise<void> {
  for (let rowNumber = 0; rowNumber < 6; rowNumber += 1) {
    const label = String.fromCharCode(65 + rowNumber);
    let rowId = await findId(client, "SELECT id FROM hall_rows WHERE hall_id=$1 AND lower(label)=lower($2)", [hallId, label]);
    if (rowId) record("hall_rows", "reused");
    else {
      const row = await client.query<{ id: string }>("INSERT INTO hall_rows(hall_id,label,display_order) VALUES($1,$2,$3) RETURNING id", [hallId, label, rowNumber + 1]);
      rowId = row.rows[0]!.id;
      record("hall_rows", "inserted");
    }
    const categoryId = rowNumber < 4 ? categories[0]! : rowNumber === 4 ? categories[1]! : categories[2]!;
    for (let seatNumber = 1; seatNumber <= 8; seatNumber += 1) {
      const seatLabel = `${label}${String(seatNumber).padStart(2, "0")}`;
      const existing = await findId(client, "SELECT id FROM seats WHERE hall_id=$1 AND lower(seat_label)=lower($2)", [hallId, seatLabel]);
      if (existing) { record("seats", "reused"); continue; }
      await client.query("INSERT INTO seats(hall_id,hall_row_id,seat_category_id,seat_number,seat_label,column_order) VALUES($1,$2,$3,$4,$5,$6)", [hallId, rowId, categoryId, seatNumber, seatLabel, seatNumber - 1]);
      record("seats", "inserted");
    }
  }
}

function indiaShowTime(daysAhead: number, time: string): Date {
  const day = new Date();
  day.setUTCHours(0, 0, 0, 0);
  day.setUTCDate(day.getUTCDate() + daysAhead);
  return new Date(`${day.toISOString().slice(0, 10)}T${time}+05:30`);
}

async function ensureShowsAndInventory(client: PoolClient, eventId: string, hallId: string, durationMinutes: number, categoryIds: string[]): Promise<void> {
  const existing = await client.query<{ id: string; starts_at: Date; ends_at: Date }>("SELECT id,starts_at,ends_at FROM shows WHERE event_id=$1 AND hall_id=$2 AND status='SCHEDULED' ORDER BY starts_at", [eventId, hallId]);
  const targets = [indiaShowTime(14, "18:30:00"), indiaShowTime(21, "11:00:00")];
  for (let index = 0; index < targets.length; index += 1) {
    const start = targets[index]!;
    const end = new Date(start.getTime() + durationMinutes * 60_000);
    let showId = existing.rows[index]?.id;
    if (showId) {
      if (new Date(existing.rows[index]!.starts_at).getTime() <= Date.now()) {
        await client.query("UPDATE shows SET starts_at=$2,ends_at=$3 WHERE id=$1", [showId, start, end]);
        record("shows", "updated");
      } else record("shows", "reused");
    } else {
      const inserted = await client.query<{ id: string }>("INSERT INTO shows(event_id,hall_id,starts_at,ends_at,status) VALUES($1,$2,$3,$4,'SCHEDULED') RETURNING id", [eventId, hallId, start, end]);
      showId = inserted.rows[0]!.id;
      record("shows", "inserted");
    }
    const inventory = await client.query(`
      INSERT INTO show_seat_inventory(show_id,hall_id,seat_id,seat_category_id,row_label_snapshot,seat_label_snapshot,
        seat_category_code_snapshot,seat_category_name_snapshot,price_amount)
      SELECT $1,s.hall_id,s.id,c.id,r.label,s.seat_label,c.code,c.name,
        CASE WHEN c.id=$2 THEN 250.00 WHEN c.id=$3 THEN 450.00 WHEN c.id=$4 THEN 800.00 ELSE 250.00 END
      FROM seats s JOIN hall_rows r ON r.id=s.hall_row_id JOIN seat_categories c ON c.id=s.seat_category_id
      WHERE s.hall_id=$5 AND s.is_active=true AND r.is_active=true AND c.is_active=true
      ON CONFLICT (show_id,seat_id) DO NOTHING`, [showId, categoryIds[0], categoryIds[1], categoryIds[2], hallId]);
    counts.show_seat_inventory ??= { inserted: 0, reused: 0, updated: 0 };
    counts.show_seat_inventory.inserted += inventory.rowCount ?? 0;
    const inventoryCheck = await client.query<{ seats: string; inventory: string }>(`SELECT
      (SELECT count(*)::text FROM seats s JOIN hall_rows r ON r.id=s.hall_row_id JOIN seat_categories c ON c.id=s.seat_category_id
       WHERE s.hall_id=$1 AND s.is_active=true AND r.is_active=true AND c.is_active=true) AS seats,
      (SELECT count(*)::text FROM show_seat_inventory WHERE show_id=$2) AS inventory`, [hallId, showId]);
    if (inventoryCheck.rows[0]?.seats !== inventoryCheck.rows[0]?.inventory) {
      throw new Error(`Show ${showId} inventory count does not match its active hall seats`);
    }
    counts.show_seat_inventory.reused += Number(inventoryCheck.rows[0]!.inventory) - (inventory.rowCount ?? 0);
  }
}

async function seed(): Promise<void> {
  assertLocalDevelopmentDatabase(env.databaseUrl);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('evenza:development-seed:v1',0))");
    const target = await client.query<{ database: string; role: string }>("SELECT current_database() AS database,current_user AS role");
    if (target.rows[0]?.database !== "evenza") throw new Error("Connected database did not match the local development allowlist");

    const categoriesBySlug = new Map<string, string>();
    for (const event of events) {
      if (!categoriesBySlug.has(event.categorySlug)) categoriesBySlug.set(event.categorySlug, await ensureCategory(client, event));
    }
    const seatCategoryIds: string[] = [];
    for (const seatCategory of seatCategorySeeds) seatCategoryIds.push(await ensureSeatCategory(client, seatCategory));

    for (const seedEvent of events) {
      const cityId = await ensureCity(client, seedEvent);
      const venueId = await ensureVenue(client, cityId, `EVENZA Dev ${seedEvent.venue}`, seedEvent.city);
      const hallId = await ensureHall(client, venueId, `EVENZA Dev ${seedEvent.hall}`, seedEvent.hallType);
      await ensureLayout(client, hallId, seatCategoryIds);

      const categoryId = categoriesBySlug.get(seedEvent.categorySlug)!;
      const eventTitle = seedEvent.title;
      const existingEvent = await client.query<{ id: string; category_id: string; description: string; language: string; event_type: string; age_restriction: number; duration_minutes: number; status: string }>(
        "SELECT id,category_id,description,language,event_type,age_restriction,duration_minutes,status FROM events WHERE title=$1", [eventTitle]);
      let eventId = existingEvent.rows[0]?.id;
      if (eventId && existingEvent.rows[0]) {
        const current = existingEvent.rows[0];
        const changed = current.category_id !== categoryId || current.description !== seedEvent.description || current.language !== seedEvent.language || current.event_type !== seedEvent.eventType || Number(current.age_restriction) !== seedEvent.ageRestriction || Number(current.duration_minutes) !== seedEvent.durationMinutes || current.status !== "PUBLISHED";
        if (changed) {
          await client.query(`UPDATE events SET category_id=$2,description=$3,language=$4,event_type=$5,age_restriction=$6,
            duration_minutes=$7,status='PUBLISHED',published_at=COALESCE(published_at,now()) WHERE id=$1`, [eventId, categoryId, seedEvent.description, seedEvent.language, seedEvent.eventType, seedEvent.ageRestriction, seedEvent.durationMinutes]);
          record("events", "updated");
        } else record("events", "reused");
      } else {
        const inserted = await client.query<{ id: string }>(`INSERT INTO events(category_id,title,description,language,event_type,age_restriction,duration_minutes,status,published_at)
          VALUES($1,$2,$3,$4,$5,$6,$7,'PUBLISHED',now()) RETURNING id`, [categoryId, eventTitle, seedEvent.description, seedEvent.language, seedEvent.eventType, seedEvent.ageRestriction, seedEvent.durationMinutes]);
        eventId = inserted.rows[0]!.id;
        record("events", "inserted");
      }
      await ensureShowsAndInventory(client, eventId, hallId, seedEvent.durationMinutes, seatCategoryIds);
    }
    for (const seedEvent of events) {
      const futureShows = await client.query<{ count: string }>(`SELECT count(*)::text AS count FROM shows sh
        JOIN events e ON e.id=sh.event_id WHERE e.title=$1 AND sh.status='SCHEDULED' AND sh.starts_at>now()`, [seedEvent.title]);
      if (Number(futureShows.rows[0]?.count ?? 0) < 2) throw new Error(`Seed event ${seedEvent.key} must have two upcoming shows`);
    }
    await client.query("COMMIT");
    console.info(JSON.stringify({ level: "info", message: "Local development seed complete", database: target.rows[0]!.database, role: target.rows[0]!.role, counts }));
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* preserve the original seed error */ }
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

void seed().catch((error: unknown) => {
  console.error(JSON.stringify({ level: "error", message: "Development seed failed", detail: error instanceof Error ? error.message : "Unknown error" }));
  process.exitCode = 1;
});
