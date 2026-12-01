/**
 * The required concurrency test: many shoppers race for the last few units at the same moment,
 * through the real bag_set_line function, each in its own database session as its own user.
 *
 * Runs against the development database. Needs SUPABASE_DB_URL in packages/db/.env.local (the
 * pooler connection string from the Supabase dashboard; never committed). Skipped without it.
 * It creates throwaway test users and a hidden fixture product, and removes the users afterwards.
 */
import { existsSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bagSnapshotSchema, type BagSnapshot } from "../../src/bag";

const envFile = new URL("../../.env.local", import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);
const url = process.env.SUPABASE_DB_URL;

const SHOPPERS = 40;
const UNITS = 3;
const FIXTURE_SLUG = "zz-test-race-fixture";
const FIXTURE_SKU = "ZZ-TEST-RACE-1";
const shopperIds = Array.from({ length: SHOPPERS }, (_, i) => `7e570000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`);

describe.skipIf(!url)("bag holds under contention (development database)", () => {
  const sql = postgres(url ?? "", { max: SHOPPERS, prepare: false, idle_timeout: 5, onnotice: () => {} });
  let variantId = "";

  async function heldNow(): Promise<number> {
    const [row] = await sql<{ held: number }[]>`
      select coalesce(sum(qty), 0)::int as held from public.stock_holds
      where variant_id = ${variantId} and expires_at > clock_timestamp()`;
    return row?.held ?? 0;
  }

  /** Runs one bag call as shopper i, in that shopper's own transaction and session. */
  async function asShopper(i: number, qty: number, mode: "set" | "add"): Promise<BagSnapshot> {
    const claims = JSON.stringify({ sub: shopperIds[i], role: "authenticated", is_anonymous: true, aal: "aal1" });
    const rows = await sql.begin(async (tx) => {
      await tx.unsafe("set local role authenticated");
      await tx`select set_config('request.jwt.claims', ${claims}, true)`;
      return tx<{ bag: unknown }[]>`select public.bag_set_line(${variantId}, ${qty}, ${mode}) as bag`;
    });
    return bagSnapshotSchema.parse(rows[0]?.bag);
  }

  beforeAll(async () => {
    await sql.begin(async (tx) => {
      // Leftovers from an interrupted run: deleting the users cascades to their carts and holds.
      await tx`delete from auth.users where id = any(${shopperIds}::uuid[])`;

      const [sub] = await tx<{ category_slug: string; slug: string }[]>`
        select category_slug, slug from public.subcategories order by category_slug, slug limit 1`;
      if (!sub) throw new Error("Seed the database first (pnpm db:seed).");
      const [product] = await tx<{ id: string }[]>`
        insert into public.products (slug, name, brand, category_slug, subcategory_slug, price_cents, status, is_demo)
        values (${FIXTURE_SLUG}, 'Concurrency test fixture', 'Test', ${sub.category_slug}, ${sub.slug}, 1000, 'active', true)
        on conflict (slug) do update set status = 'active', online_buffer = 0, max_per_bag = null
        returning id`;
      const [variant] = await tx<{ id: string }[]>`
        insert into public.variants (product_id, sku) values (${product!.id}, ${FIXTURE_SKU})
        on conflict (sku) do update set active = true
        returning id`;
      variantId = variant!.id;

      // Exactly UNITS on hand, set the only way stock ever changes: a movement.
      const [loc] = await tx<{ id: string }[]>`select id from public.locations where fulfils_online and active`;
      if (!loc) throw new Error("No location fulfils online orders.");
      const [level] = await tx<{ on_hand: number }[]>`
        select on_hand from public.stock_levels where variant_id = ${variantId} and location_id = ${loc.id}`;
      const delta = UNITS - (level?.on_hand ?? 0);
      if (delta !== 0) {
        await tx`
          insert into public.stock_movements (variant_id, location_id, kind, qty, reference, actor)
          values (${variantId}, ${loc.id}, ${level ? "adjust" : "opening"}, ${delta}, 'Concurrency test setup', null)`;
      }

      await tx`
        insert into auth.users (instance_id, id, aud, role, email, is_anonymous)
        select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
               'race-' || u.n || '@example.test', true
        from unnest(${shopperIds}::uuid[]) with ordinality as u(id, n)`;
    });
  }, 60_000);

  afterAll(async () => {
    await sql`delete from auth.users where id = any(${shopperIds}::uuid[])`;
    await sql`update public.products set status = 'draft' where slug = ${FIXTURE_SLUG}`;
    await sql.end();
  }, 60_000);

  it(`exactly ${UNITS} of ${SHOPPERS} simultaneous shoppers get the last ${UNITS} units`, async () => {
    const bags = await Promise.all(shopperIds.map((_, i) => asShopper(i, 1, "add")));

    const winners = bags.filter((b) => b.lines.some((l) => l.variantId === variantId && l.qty === 1 && l.held));
    const losers = bags.filter((b) => !b.lines.some((l) => l.variantId === variantId));
    expect(winners).toHaveLength(UNITS);
    expect(losers).toHaveLength(SHOPPERS - UNITS);
    for (const bag of losers) {
      expect(bag.notices).toEqual([expect.objectContaining({ variantId, qty: 0, reason: "out_of_stock" })]);
    }
    expect(await heldNow()).toBe(UNITS);
  }, 120_000);

  it("random simultaneous adds, changes and removals never hold more than exist", async () => {
    // Deterministic pseudo-random sequence, so a failure can be replayed.
    let seed = 20261201;
    const next = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    for (let round = 0; round < 4; round++) {
      const ops = Array.from({ length: SHOPPERS }, () => ({ shopper: next(SHOPPERS), qty: next(4) }));
      // One operation per shopper per round: a shopper's own calls are serialised by their bag lock anyway.
      const unique = [...new Map(ops.map((o) => [o.shopper, o])).values()];
      await Promise.all(unique.map((o) => asShopper(o.shopper, o.qty, "set")));
      expect(await heldNow()).toBeLessThanOrEqual(UNITS);
    }

    // Every bag line for the fixture is backed by a hold of the same size.
    const mismatched = await sql`
      select l.cart_id from public.cart_lines l
      left join public.stock_holds h on h.cart_id = l.cart_id and h.variant_id = l.variant_id and h.kind = 'bag'
      where l.variant_id = ${variantId} and (h.qty is distinct from l.qty)`;
    expect(mismatched).toHaveLength(0);
  }, 180_000);
});
