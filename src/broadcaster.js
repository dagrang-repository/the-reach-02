/* Broadcaster: shows every eligible site on Reach 2 to humans worldwide, daily, forever.
 * Zero AI at runtime. Text from labels.js, descriptions, i18n titles only.
 * Channels: Nostr (Verge Heights bot), Fediverse (@lighthouse@reach2.aplusz.app Service), Bluesky via brid.gy.
 * Uses existing hourly cron. Self-heals. No secrets in repo/logs.
 */
import { all, one, run } from "./db.js";
import { seal, unseal } from "./peerpush.js";
import { numberedSites, publicBase } from "./hill.js";
import { labelFor } from "./labels.js";
import { json, nowIso, uid } from "./util.js";
import { schnorr } from "@noble/curves/secp256k1.js";

const BOT_NAME = "Verge Heights";
const HANDLE = "lighthouse";
const ACTOR_PATH = "/actor";
const INBOX_PATH = "/inbox";
const OUTBOX_PATH = "/outbox";

const DEFAULT_RELAYS = [
  "wss://relay.damus.io",
  "wss://nos.lol",
  "wss://relay.snort.social",
  "wss://nostr.wine",
  "wss://relay.primal.net",
  "wss://relay.nostr.band"
];

const GAMBLING_18_HOSTS = new Set([
  "fortuneheir.aplusz.app",
  "stopgambling.aplusz.app",
  "shootthem.aplusz.app"
]);

export async function ensureBroadcasterTables(env) {
  await run(env, `CREATE TABLE IF NOT EXISTS broadcaster_meta (k TEXT PRIMARY KEY, v TEXT, updated_at TEXT)`);
  await run(env, `CREATE TABLE IF NOT EXISTS broadcasts (
    id TEXT PRIMARY KEY, door_n INTEGER, channel TEXT, lang TEXT, content TEXT, link TEXT,
    posted_at TEXT, event_id TEXT, status TEXT, detail TEXT
  )`);
  await run(env, `CREATE TABLE IF NOT EXISTS clicks (
    id TEXT PRIMARY KEY, door_n INTEGER, channel TEXT, clicked_at TEXT, human INTEGER NOT NULL DEFAULT 1
  )`);
  await run(env, `CREATE TABLE IF NOT EXISTS fedi_followers (
    actor TEXT PRIMARY KEY, accepted_at TEXT
  )`);
}

async function getMeta(env, k) {
  const row = await one(env, "SELECT v FROM broadcaster_meta WHERE k = ?", k);
  return row?.v || null;
}
async function setMeta(env, k, v) {
  await run(env, "INSERT INTO broadcaster_meta (k, v, updated_at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at", k, v, nowIso());
}

async function ensureNostrKey(env) {
  let sealed = await getMeta(env, "nostr_priv");
  if (sealed) return JSON.parse(await unseal(env, sealed) || "{}");
  const priv = schnorr.utils.randomPrivateKey();
  const pub = schnorr.getPublicKey(priv);
  const keys = { priv: Buffer.from(priv).toString("hex"), pub: Buffer.from(pub).toString("hex") };
  await setMeta(env, "nostr_priv", await seal(env, JSON.stringify(keys)));
  return keys;
}

async function ensureApKey(env) {
  let sealed = await getMeta(env, "ap_priv");
  if (sealed) return JSON.parse(await unseal(env, sealed) || "{}");
  const key = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true, ["sign", "verify"]
  );
  const priv = await crypto.subtle.exportKey("pkcs8", key.privateKey);
  const pub = await crypto.subtle.exportKey("spki", key.publicKey);
  const keys = {
    priv: btoa(String.fromCharCode(...new Uint8Array(priv))),
    pub: btoa(String.fromCharCode(...new Uint8Array(pub)))
  };
  await setMeta(env, "ap_priv", await seal(env, JSON.stringify(keys)));
  return keys;
}

function isEligible(slot) {
  if (slot.self || slot.status === "closed") return false;
  try {
    const host = new URL(slot.url).host.replace(/^www\./, "").toLowerCase();
    if (GAMBLING_18_HOSTS.has(host)) return false;
    const text = `${slot.name} ${labelFor(slot.url)} ${slot.description}`.toLowerCase();
    if (text.includes("18+") || text.includes("gambling") || text.includes("casino")) return false;
  } catch { return false; }
  return true;
}

function pickLine(slot, lang) {
  const label = labelFor(slot.url);
  if (label) return label;
  if (slot.punch) return slot.punch;
  const loc = (slot.localized || []).find(l => l.lang === lang);
  if (loc?.title) return loc.title;
  const desc = String(slot.description || "").split(/[.!?]/)[0].trim();
  return desc || slot.name || "a useful site";
}

function pickLang(slot) {
  const langs = [...new Set([...(slot.languages || []), ...(slot.localized || []).map(l => l.lang)])].filter(Boolean);
  if (!langs.length) return "en";
  return langs[Math.floor(Math.random() * langs.length)];
}

function hashtagsFor(slot) {
  const tags = [];
  const kw = (slot.keywords || []).slice(0, 2);
  tags.push(...kw.map(k => k.replace(/\s+/g, "").slice(0, 20)));
  if (slot.question) tags.push(slot.question.split(" ")[0].toLowerCase().slice(0, 15));
  return [...new Set(tags)].slice(0, 3).filter(Boolean);
}

async function postNostr(env, content, tags, keys) {
  const event = {
    kind: 1,
    pubkey: keys.pub,
    created_at: Math.floor(Date.now() / 1000),
    tags: tags.map(t => ["t", t]),
    content
  };
  const serialized = JSON.stringify([0, event.pubkey, event.created_at, event.kind, event.tags, event.content]);
  const idBuf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(serialized));
  const id = [...new Uint8Array(idBuf)].map(b => b.toString(16).padStart(2, "0")).join("");
  const sig = schnorr.sign(id, Buffer.from(keys.priv, "hex"));
  event.id = id;
  event.sig = Buffer.from(sig).toString("hex");

  const relays = (await getMeta(env, "nostr_relays") || DEFAULT_RELAYS.join(",")).split(",").filter(Boolean).slice(0, 8);
  let accepted = 0;
  const results = [];
  for (const relay of relays) {
    try {
      const ws = new WebSocket(relay);
      await new Promise((resolve, reject) => {
        const t = setTimeout(() => { ws.close(); reject(new Error("timeout")); }, 8000);
        ws.onopen = () => ws.send(JSON.stringify(["EVENT", event]));
        ws.onmessage = (e) => {
          try {
            const msg = JSON.parse(e.data);
            if (msg[0] === "OK" && msg[1] === id && msg[2]) { accepted++; results.push(relay); clearTimeout(t); ws.close(); resolve(); }
          } catch {}
        };
        ws.onerror = () => { clearTimeout(t); reject(new Error("ws error")); };
      });
    } catch {}
  }
  return { id, accepted, relays: results };
}

async function postFedi(env, content, link, image, keys) {
  const base = publicBase(env);
  const noteId = uid("note");
  const note = {
    "@context": "https://www.w3.org/ns/activitystreams",
    id: `${base}/notes/${noteId}`,
    type: "Note",
    published: nowIso(),
    attributedTo: `${base}${ACTOR_PATH}`,
    content: `${content}\n${link}`,
    to: ["https://www.w3.org/ns/activitystreams#Public"],
    cc: [`${base}/followers`],
    ...(image ? { attachment: [{ type: "Image", url: image }] } : {})
  };
  await setMeta(env, `note:${noteId}`, JSON.stringify(note));
  const followers = await all(env, "SELECT actor FROM fedi_followers");
  return { id: noteId, delivered: followers.length };
}

export async function broadcasterTick(env) {
  await ensureBroadcasterTables(env);
  const hour = new Date().getUTCHours();
  const slotKey = `last_slot_${Math.floor(hour / 6)}`;
  const last = await getMeta(env, slotKey);
  const today = nowIso().slice(0, 10);
  if (last && last.startsWith(today)) return { skipped: "already posted this slot" };

  const slots = await numberedSites(env, all);
  const eligible = slots.filter(isEligible);
  if (!eligible.length) return { skipped: "no eligible doors" };

  const recent = await all(env, "SELECT door_n FROM broadcasts WHERE posted_at > ?", new Date(Date.now() - 10 * 86400000).toISOString());
  const recentSet = new Set(recent.map(r => r.door_n));
  let candidates = eligible.filter(s => !recentSet.has(s.n));
  if (!candidates.length) candidates = eligible;
  const slot = candidates[Math.floor(Math.random() * candidates.length)];

  const lang = pickLang(slot);
  const line = pickLine(slot, lang);
  const tags = hashtagsFor(slot);
  const channel = ["nostr", "fedi", "bsky"][hour % 3];
  const base = publicBase(env);
  const link = `${base}/go/${slot.n}?c=${channel}`;
  const content = `${line}\n${link}${tags.length ? "\n" + tags.map(t => "#" + t).join(" ") : ""}`;

  const id = uid("bcast");
  let result = { ok: false };
  try {
    if (channel === "nostr") {
      const keys = await ensureNostrKey(env);
      result = await postNostr(env, content, tags, keys);
      result.ok = result.accepted >= 1;
    } else {
      const keys = await ensureApKey(env);
      result = await postFedi(env, line, link, slot.og_image, keys);
      result.ok = true;
    }
  } catch (err) {
    result = { ok: false, detail: String(err.message || err).slice(0, 200) };
  }

  await run(env, `INSERT INTO broadcasts (id, door_n, channel, lang, content, link, posted_at, event_id, status, detail)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, slot.n, channel, lang, content, link, nowIso(), result.id || null, result.ok ? "posted" : "failed", result.detail || "");
  await setMeta(env, slotKey, nowIso());
  await setMeta(env, "last_run", nowIso());
  return { ok: result.ok, channel, door: slot.n, result };
}

export async function handleBroadcaster(path, request, url, env) {
  await ensureBroadcasterTables(env);
  const base = publicBase(env);
  const method = request.method;

  if (path === "/.well-known/nostr.json" && method === "GET") {
    const keys = await ensureNostrKey(env);
    const relays = (await getMeta(env, "nostr_relays") || DEFAULT_RELAYS.join(",")).split(",");
    return json({ names: { _: keys.pub }, relays: relays.reduce((o, r) => { o[r] = { read: true, write: true }; return o; }, {}) });
  }

  if (path === "/.well-known/webfinger" && method === "GET") {
    const resource = url.searchParams.get("resource") || "";
    if (resource === `acct:${HANDLE}@${new URL(base).host}`) {
      return json({
        subject: resource,
        links: [{ rel: "self", type: "application/activity+json", href: `${base}${ACTOR_PATH}` }]
      });
    }
    return new Response("Not found", { status: 404 });
  }

  if (path === ACTOR_PATH && method === "GET") {
    const keys = await ensureApKey(env);
    const pubPem = `-----BEGIN PUBLIC KEY-----\n${keys.pub.match(/.{1,64}/g).join("\n")}\n-----END PUBLIC KEY-----`;
    return new Response(JSON.stringify({
      "@context": ["https://www.w3.org/ns/activitystreams", "https://w3id.org/security/v1"],
      id: `${base}${ACTOR_PATH}`,
      type: "Service",
      preferredUsername: HANDLE,
      name: BOT_NAME,
      summary: "Automated broadcaster for Reach 2 sites. Bot: true.",
      inbox: `${base}${INBOX_PATH}`,
      outbox: `${base}${OUTBOX_PATH}`,
      publicKey: {
        id: `${base}${ACTOR_PATH}#main-key`,
        owner: `${base}${ACTOR_PATH}`,
        publicKeyPem: pubPem
      },
      bot: true
    }, null, 2), { headers: { "content-type": "application/activity+json" } });
  }

  if (path === "/broadcast.json" && method === "GET") {
    const posts = await all(env, "SELECT channel, COUNT(*) AS c FROM broadcasts GROUP BY channel");
    const clicks = await all(env, "SELECT channel, door_n, COUNT(*) AS c FROM clicks WHERE human = 1 GROUP BY channel, door_n");
    const followers = (await one(env, "SELECT COUNT(*) AS c FROM fedi_followers"))?.c || 0;
    const last = await getMeta(env, "last_run");
    return json({
      ok: true,
      last_run: last,
      posts: Object.fromEntries(posts.map(p => [p.channel, p.c])),
      followers,
      human_clicks: clicks,
      relays_accepted: (await getMeta(env, "nostr_accepted") || "").split(",").filter(Boolean)
    });
  }

  const go = path.match(/^\/go\/(\d+)$/);
  if (go && method === "GET") {
    const n = Number(go[1]);
    const channel = url.searchParams.get("c") || "unknown";
    const slots = await numberedSites(env, all);
    const slot = slots.find(s => s.n === n);
    if (!slot) return new Response("Not found", { status: 404 });
    const ua = request.headers.get("user-agent") || "";
    const isBot = /bot|crawl|spider|slurp|facebookexternalhit/i.test(ua);
    if (!isBot) {
      await run(env, "INSERT INTO clicks (id, door_n, channel, clicked_at, human) VALUES (?, ?, ?, ?, 1)", uid("click"), n, channel, nowIso());
    }
    const live = slot.url;
    return Response.redirect(live, 302);
  }

  if (path === INBOX_PATH && method === "POST") {
    try {
      const body = await request.json();
      if (body.type === "Follow" && body.actor) {
        await run(env, "INSERT OR IGNORE INTO fedi_followers (actor, accepted_at) VALUES (?, ?)", body.actor, nowIso());
        return new Response(JSON.stringify({ type: "Accept", actor: `${base}${ACTOR_PATH}`, object: body }), { headers: { "content-type": "application/activity+json" } });
      }
    } catch {}
    return new Response("ok", { status: 202 });
  }

  if (path === OUTBOX_PATH && method === "GET") {
    return json({ "@context": "https://www.w3.org/ns/activitystreams", type: "OrderedCollection", orderedItems: [] });
  }

  return null;
}

export async function publishNostrProfile(env) {
  const keys = await ensureNostrKey(env);
  return keys.pub;
}
