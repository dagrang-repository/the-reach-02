/** posts.js - /posts: one ready-to-paste post a day (Facebook, TikTok), each with one link. A working page for the
 *  owner: noindex, never in a sitemap, linked from nowhere. The day is Manila's. POSTS runs in order from START and
 *  then starts over; SPECIAL replaces the post of one date. A post whose site is closed that day is skipped. */
import { publicBase } from "./hill.js";
import { esc, jsonForScript } from "./seo.js";

const START = "2026-12-20";
const PARTY = "/party";

export const POSTS = [
  { site: "https://socialgroupgames.aplusz.app/en/", name: "Social Group Games", text: "One phone in the middle of the table, everybody plays. I made 12 party games that need just one phone: Truth or Dare, Who's the Spy, Heads Up, Werewolf and more. One game a day is free.", film: "One round of Heads Up with friends shouting the clues." },
  { site: "https://mykaraoke.aplusz.app/en/", name: "My Karaoke", text: "No karaoke machine? Type a song, pick a version, sing it full screen. 3 songs a day are free, no sign-up. What are you singing first?", film: "Type a song title, press Sing, then turn the camera to the singer." },
  { site: "https://ludobigscreen.aplusz.app/", name: "Ludo Big Screen", text: "Ludo night, but the board is on the TV and every phone is a controller. Up to 8 players. Who is in?", film: "The board on the TV with the players' phones around it." },
  { site: "https://poolgame.aplusz.app/en/", name: "Ultra Pool Billiards", text: "A full-size pool table in your browser. Real eight-ball, free, nothing to install, no waiting for an opponent.", film: "One good pot, filmed close to the screen." },
  { site: "https://socialgroupgames.aplusz.app/en/", name: "Social Group Games", text: "One of you is the spy. Can the others find out who? Open Who's the Spy, pass the phone around and start accusing your friends.", film: "Each player looking at the phone in secret, then the accusations." },
  { site: PARTY, name: "Party page", text: "Party at your place? Party games, karaoke, Ludo on the TV and a group quiz, all behind one link. Send it to whoever is hosting.", film: "Scroll the party page, then cut to people playing." },
  { site: "https://mykaraoke.aplusz.app/en/", name: "My Karaoke", text: "Duet challenge: pick a song, sing it together, and tag the friend who always takes the high notes.", film: "Two people sharing one phone, first verse only." },
  { site: "https://mypartytv.aplusz.app/", name: "My Party TV", text: "Turn your TV into the party. Guests join with one scan, everyone plays the quiz, and their photos go up on the big screen.", film: "A guest's photo appearing on the TV." },
  { site: "https://thewheel.aplusz.app/en/", name: "The Wheel", text: "Who goes first? Who pays? Who does the dishes? Put the names in and spin. Free, no account.", film: "The wheel spinning, then the loser's face." },
  { site: "https://timepasspuzzlehub.aplusz.app/en/", name: "Time Pass Puzzle Hub", text: "14 puzzle games in one place: Sudoku, 2048, Solitaire, Word Search and more. Free, nothing to install. Which one are you best at?", film: "The last three moves of a puzzle." },
  { site: "https://aplusz.app/", name: "Cheap Flights", text: "Type two cities. See the cheapest fare, the lowest price of the last six months and the cheapest day to book. Free, no sign-up.", film: "Search your own next trip on screen." },
  { site: "https://socialgroupgames.aplusz.app/en/", name: "Social Group Games", text: "Truth or Dare, with a rule: chicken out of a truth and you get a dare. Chicken out of a dare and you get a penalty. Who is brave enough?", film: "Someone picking Dare and regretting it." },
  { site: "https://relaxmyclock.aplusz.app/", name: "Relax My Clock", text: "A calm clock for your bedside, with the sound of waves. The digital clock and the waves are free.", film: "The phone on the bedside table, lights off, waves on." },
  { site: "https://urgentvisa.org/", name: "Urgent Visa", text: "Do you need a visa for your next trip? Pick your passport and where you are going: see if you need one, what it costs, how long it takes and which documents to bring.", film: "Pick your passport and a dream destination." },
  { site: "https://dumaguete.uk/", name: "Dumaguete.uk", text: "Dumaguete people: local places on one map, plus a community board for the marketplace, housing, events and lost-and-found. Which place is missing?", film: "A walk on the Boulevard, then the map on screen." },
  { site: "https://myphotomagazine.aplusz.app/en/", name: "My Photo Magazine", text: "Your holiday photos as a page-turning magazine, right in the browser. The photos stay on your device.", film: "Pages turning through your own photos." },
  { site: "https://teachmeanything.aplusz.app/en/", name: "Teach Me Anything", text: "Type anything you want to learn. You get a plan, you choose your level, then lessons that check you understood before moving on. What would you learn first?", film: "Type something surprising and show the first lesson." },
  { site: "https://nudgelater.aplusz.app/", name: "Nudge Later", text: "Email yourself a reminder for later, then forget about it until it lands.", film: "Write the reminder, then the email arriving." },
  { site: "https://bicyclerental-dumaguete.aplusz.app/", name: "Bicycle Rental, Dumaguete", text: "Rent a mountain bike in Bagacay, Dumaguete, by the hour, the day or the week. Book by WhatsApp.", film: "The bike, then ten seconds of the ride." },
  { site: "https://mynewsreader.aplusz.app/en/", name: "My News Reader", text: "Today's top stories in your own language, each with a link to its publisher.", film: "Switch the language and watch the front page change." },
];

const SPECIAL = {
  "2026-12-31": { site: PARTY, name: "Party page", text: "New Year's Eve at home? Games on one phone, karaoke, Ludo on the TV and a group quiz, all behind one link. Send it to whoever is hosting tonight.", film: "The table, the TV and the people, one hour before midnight." },
};

const DAY = 86400000;
export const manilaDate = (now = Date.now()) => new Date(now + 8 * 3600000).toISOString().slice(0, 10);

/** The next `days` posts from today, newest first day first. `slots` drops posts of sites that are closed. */
export function postsFrom(slots, base, { days = 7, now = Date.now() } = {}) {
  const host = (u) => { try { return new URL(u).host.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
  const closed = new Set((slots || []).filter((s) => s.status === "closed").map((s) => host(s.url)));
  const open = POSTS.filter((p) => p.site === PARTY || !closed.has(host(p.site)));
  const first = Date.parse(`${manilaDate(now)}T00:00:00Z`);
  const offset = Math.round((first - Date.parse(`${START}T00:00:00Z`)) / DAY);
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(first + i * DAY).toISOString().slice(0, 10);
    const k = (((offset + i) % open.length) + open.length) % open.length;
    const p = SPECIAL[date] || open[k];
    const link = p.site.startsWith("/") ? base + p.site : p.site;
    return { date, ...p, link, post: `${p.text}\n\n${link}` };
  });
}

export function postsHtml(slots, env, now = Date.now()) {
  const base = publicBase(env);
  const list = postsFrom(slots, base, { now });
  const day = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const card = (p, i) => `  <section class="card${i ? "" : " now"}">
    <h2>${i ? esc(day(p.date)) : `Today, ${esc(day(p.date))}`}</h2>
    <p class="site">${esc(p.name)}</p>
    <p class="text" id="t${i}">${esc(p.post)}</p>
    <div class="row"><button type="button" data-copy="${i}">Copy post</button><a class="b" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(p.link)}" target="_blank" rel="noopener">Open Facebook</a><a class="b" href="https://www.tiktok.com/upload" target="_blank" rel="noopener">Open TikTok</a></div>
    <p class="film"><b>TikTok, film this:</b> ${esc(p.film)}</p>
  </section>`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Today's post</title>
  <meta name="robots" content="noindex">
  <link rel="icon" href="/icon-192.png">
  <style>
    *{box-sizing:border-box}
    body{margin:0;font:17px/1.5 system-ui,sans-serif;background:#0f1a12;color:#e8f6e4}
    main{max-width:40rem;margin:0 auto;padding:1.5rem 1rem 3rem}
    h1{font-size:1.6rem;margin:0 0 1rem}
    h2{font-size:1rem;margin:0;color:#9bb89a;font-weight:600}
    .card{background:#15241a;border:1px solid #2d5a34;border-radius:16px;padding:1.1rem;margin:0 0 1rem}
    .now{border-color:#8dff9a}
    .site{margin:.2rem 0 .6rem;font-weight:700;font-size:1.15rem}
    .text{white-space:pre-line;margin:0 0 1rem;overflow-wrap:anywhere}
    .row{display:flex;gap:.6rem;flex-wrap:wrap}
    button,.b{font:inherit;font-weight:700;border-radius:12px;padding:.7rem 1rem;min-height:44px;text-decoration:none;border:1px solid #8dff9a;cursor:pointer}
    button{background:#8dff9a;color:#0f1a12}
    .b{color:#8dff9a}
    .film{margin:.9rem 0 0;color:#c4d9c2;font-size:.95rem}
  </style>
</head>
<body>
<main>
  <h1>Your post for today</h1>
${list.map(card).join("\n")}
</main>
<script>
const P = ${jsonForScript(list.map((p) => p.post))};
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-copy]");
  if (!b) return;
  const i = Number(b.dataset.copy);
  try { await navigator.clipboard.writeText(P[i]); b.textContent = "Copied"; }
  catch { const r = document.createRange(); r.selectNodeContents(document.getElementById("t" + i)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = "Selected"; }
  setTimeout(() => { b.textContent = "Copy post"; }, 2000);
});
</script>
</body>
</html>`;
}
