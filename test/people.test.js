/* What a visitor sees: the party page, the post of the day, the labels, the short sitemap, and the PeerPush order. */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { openDb } from "./d1-shim.js";
import { LABELS, labelFor } from "../src/labels.js";
import { PARTY_SITES } from "../src/party.js";
import { POSTS, manilaDate, postsFrom } from "../src/posts.js";
import { PRIORITY, queueFor } from "../src/peerpush.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BASE = "https://hub.test";
let worker = null, env = null;
before(async () => {
  const DB = await openDb(`${ROOT}schema.sql`);
  worker = (await import("../src/index.js")).default;
  env = { DB, REACH_PUBLIC_URL: BASE, INDEXNOW_KEY: "0123456789abcdef0123456789abcdef", ADMIN_TOKEN: "t" };
  const now = "2026-12-01T10:00:00.000Z";
  const add = (n, name, url) => DB.prepare("INSERT INTO sites (id, name, url, languages_wanted, indexnow_key, created_at, updated_at, active, description, door_n) VALUES (?, ?, ?, '[]', 'k', ?, ?, 1, ?, ?)").bind(`s${n}`, name, url, now, now, "Is it medical advice? A description long enough to be used as the copy of a listing for this site.", n).run();
  await add(24, "Stop Smoking for Good", "https://stopsmoking.aplusz.app/");
  await add(53, "Social Group Games", "https://socialgroupgames.aplusz.app/en/");
  await add(60, "Unknown Site", "https://unknown.test/");
});
const get = async (p) => { const r = await worker.fetch(new Request(BASE + p), env, { waitUntil() {} }); return { r, text: await r.text() }; };

test("labels: short, unique to their host, no question", () => {
  for (const [h, l] of Object.entries(LABELS)) { assert.ok(l.length >= 12 && l.length <= 60, `${h}: ${l.length}`); assert.ok(!l.includes("?"), h); }
  assert.equal(labelFor("https://www.manila.uk/x"), LABELS["manila.uk"]);
  assert.equal(labelFor("https://elsewhere.test/"), "");
});
test("home: names link to the live site, say what it does, and never a disclaimer", async () => {
  const { text } = await get("/");
  assert.ok(text.includes('<a class="nm" href="https://stopsmoking.aplusz.app/">Stop Smoking for Good</a>'));
  assert.ok(text.includes("Daily help to quit smoking"));
  assert.ok(text.includes('href="/24"') && text.includes('href="/party"'));
  assert.ok(!text.includes('<span class="lb">Is it medical advice?'), "a labelled door never shows the disclaimer");
  assert.match((await get("/24")).text, /<h1>Stop Smoking for Good - daily help to quit smoking<\/h1>/);
});
test("party: page, share card, and a closed site drops off", async () => {
  const { r, text } = await get("/party");
  assert.equal(r.status, 200);
  assert.ok(!/noindex/.test(r.headers.get("x-robots-tag") || ""));
  for (const s of PARTY_SITES) assert.ok(text.includes(`href="${s.url}"`), s.name);
  assert.ok(text.includes(`${BASE}/party.png`) && text.includes("wa.me") && text.includes("<svg"));
  const img = await worker.fetch(new Request(`${BASE}/party.png`), env, { waitUntil() {} });
  assert.deepEqual([...new Uint8Array(await img.arrayBuffer()).slice(1, 4)], [80, 78, 71]);
  const { partyHtml } = await import("../src/party.js");
  assert.ok(!partyHtml([{ url: "https://mypartytv.aplusz.app/", status: "closed" }], env).includes("My Party TV"));
});
test("posts: noindex, seven days, the right day in Manila, New Year's Eve, no closed site", async () => {
  const { r, text } = await get("/posts");
  assert.equal(r.headers.get("x-robots-tag"), "noindex");
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal((text.match(/class="card/g) || []).length, 7);
  assert.equal(manilaDate(Date.parse("2026-12-19T17:00:00Z")), "2026-12-20");
  const at = (d) => postsFrom([], BASE, { now: Date.parse(d), days: 1 })[0];
  assert.equal(at("2026-12-20T03:00:00Z").name, POSTS[0].name);
  assert.match(at("2026-12-31T03:00:00Z").text, /New Year's Eve/);
  const shut = postsFrom([{ url: "https://mykaraoke.aplusz.app/en/", status: "closed" }], BASE, { days: 40, now: Date.parse("2026-12-20T03:00:00Z") });
  assert.ok(shut.every((p) => p.name !== "My Karaoke"));
});
test("sitemap-sites: one front page per live site, nothing of the hub", async () => {
  const locs = [...(await get("/sitemap-sites.xml")).text.matchAll(/<loc>([^<]+)/g)].map((m) => m[1]);
  assert.deepEqual(locs.sort(), ["https://socialgroupgames.aplusz.app/en/", "https://stopsmoking.aplusz.app/", "https://unknown.test/"]);
});
test("liveness: slow is not closed, a workers.dev 404 proves nothing, a real failure still closes", async () => {
  const { recordDoorStatus, SILENT_FAILS } = await import("../src/liveness.js");
  const ts = new Date().toISOString();
  const add = (id, url, n) => env.DB.prepare("INSERT INTO sites (id, name, url, languages_wanted, created_at, updated_at, active, door_n) VALUES (?, ?, ?, '[]', ?, ?, 0, ?)").bind(id, id, url, ts, ts, n).run();
  await add("slow", "https://slow.test/", 201); await add("wk", "https://j.x.workers.dev/", 202); await add("dead", "https://dead.test/", 203);
  const see = async (id, http_status, ok = false) => recordDoorStatus(env, id, { http_status, ok });
  await see("slow", 200, true);
  for (let i = 0; i < 5; i++) assert.equal((await see("slow", 0)).status, "live");
  let r; for (let i = 5; i < SILENT_FAILS; i++) r = await see("slow", 0);
  assert.equal(r.status, "closed");
  await env.DB.prepare("INSERT INTO door_status (site_id, status, http_status, last_ok_at, first_fail_at, closed_since, fails) VALUES ('wk', 'closed', 404, '2026-12-17T11:01:35Z', '2026-12-17T12:01:34Z', '2026-12-17T12:01:34Z', 59)").run();
  r = await see("wk", 404); assert.equal(r.status, "live"); assert.equal(r.closed_since, null);
  await see("dead", 500); assert.equal((await see("dead", 500)).status, "closed");
});
test("PeerPush: scarce places go to the priority doors, and nothing else is created while others wait", async () => {
  const first = await queueFor(env, { limit: 3 });
  assert.equal(first.items[0]?.n, 53, "priority first");
  const now = new Date().toISOString();
  for (const n of [101, 102, 103, 104, 105, 106]) {
    await env.DB.prepare("INSERT INTO sites (id, name, url, languages_wanted, created_at, updated_at, active, description, door_n) VALUES (?, ?, ?, '[]', ?, ?, 1, 'x', ?)").bind(`p${n}`, `P${n}`, `https://p${n}.test/`, now, now, n).run();
    await env.DB.prepare("INSERT INTO peerpush (n, status, product_id, created_at) VALUES (?, 'claimed', 'x', '2026-11-05T00:00:00Z')").bind(n).run();
  }
  const q = await queueFor(env, { limit: 3 });
  assert.equal(q.items.filter((i) => i.phase === "claim").length, 5, "five tries a run");
  assert.deepEqual(q.items.filter((i) => i.phase === "create").map((i) => i.n), [53].filter((n) => PRIORITY.includes(n)));
});
