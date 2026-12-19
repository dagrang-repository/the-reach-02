/** party.js - /party: the page to send to whoever is hosting. Four sites that work in a living room tonight, each with
 *  what it needs and what is free, then one tap to share and a QR for the people already in the room.
 *  A site that is closed drops off the page by itself. The QR encodes https://reach2.aplusz.app/party (segno, level M). */
import { publicBase } from "./hill.js";
import { SITE_NAME, esc, headMeta, jsonForScript } from "./seo.js";
import { PARTY_PNG } from "./party-image.js";

export const PARTY_TITLE = "Party tonight? Games, karaoke and Ludo, ready to play";
export const PARTY_META = "12 party games on one phone, karaoke with the words on screen, Ludo on the TV and a group quiz. Open one and play.";

export const PARTY_SITES = [
  { host: "socialgroupgames.aplusz.app", url: "https://socialgroupgames.aplusz.app/en/", icon: "https://socialgroupgames.aplusz.app/assets/img/icon-512.png",
    name: "Social Group Games", go: "Play now", what: "12 party games on one phone: Truth or Dare, Who's the Spy, Heads Up, Werewolf and more.", need: "One phone", free: "One game a day is free" },
  { host: "mykaraoke.aplusz.app", url: "https://mykaraoke.aplusz.app/en/", icon: "https://mykaraoke.aplusz.app/icons/icon-512.png",
    name: "My Karaoke", go: "Sing now", what: "Type a song, pick a version and sing it full screen with the words.", need: "A phone, laptop or TV browser", free: "3 songs a day free, no sign-up" },
  { host: "ludobigscreen.aplusz.app", url: "https://ludobigscreen.aplusz.app/", icon: "https://ludobigscreen.aplusz.app/icons/icon-512.png",
    name: "Ludo Big Screen", go: "Open Ludo", what: "The board is on the TV and every phone is a controller. Up to 8 players.", need: "A TV or laptop, and phones", free: "" },
  { host: "mypartytv.aplusz.app", url: "https://mypartytv.aplusz.app/", icon: "https://mypartytv.aplusz.app/assets/icons/icon-512.png",
    name: "My Party TV", go: "Start the quiz", what: "Guests join with one scan, play the quiz together and put their photos on the big screen.", need: "A TV and phones", free: "" },
];

const QR_SIZE = 35;
const QR_PATH = "M3 3h7v1h-7zM13 3h2v1h-2zM16 3h1v1h-1zM18 3h2v1h-2zM21 3h3v1h-3zM25 3h7v1h-7zM3 4h1v1h-1zM9 4h1v1h-1zM11 4h3v1h-3zM20 4h1v1h-1zM23 4h1v1h-1zM25 4h1v1h-1zM31 4h1v1h-1zM3 5h1v1h-1zM5 5h3v1h-3zM9 5h1v1h-1zM11 5h4v1h-4zM18 5h1v1h-1zM21 5h2v1h-2zM25 5h1v1h-1zM27 5h3v1h-3zM31 5h1v1h-1zM3 6h1v1h-1zM5 6h3v1h-3zM9 6h1v1h-1zM12 6h4v1h-4zM17 6h1v1h-1zM20 6h1v1h-1zM25 6h1v1h-1zM27 6h3v1h-3zM31 6h1v1h-1zM3 7h1v1h-1zM5 7h3v1h-3zM9 7h1v1h-1zM16 7h1v1h-1zM19 7h2v1h-2zM22 7h1v1h-1zM25 7h1v1h-1zM27 7h3v1h-3zM31 7h1v1h-1zM3 8h1v1h-1zM9 8h1v1h-1zM13 8h5v1h-5zM19 8h1v1h-1zM22 8h2v1h-2zM25 8h1v1h-1zM31 8h1v1h-1zM3 9h7v1h-7zM11 9h1v1h-1zM13 9h1v1h-1zM15 9h1v1h-1zM17 9h1v1h-1zM19 9h1v1h-1zM21 9h1v1h-1zM23 9h1v1h-1zM25 9h7v1h-7zM12 10h1v1h-1zM18 10h1v1h-1zM20 10h2v1h-2zM4 11h3v1h-3zM8 11h2v1h-2zM15 11h2v1h-2zM19 11h5v1h-5zM29 11h2v1h-2zM3 12h1v1h-1zM8 12h1v1h-1zM10 12h1v1h-1zM12 12h3v1h-3zM16 12h1v1h-1zM18 12h2v1h-2zM22 12h8v1h-8zM31 12h1v1h-1zM3 13h1v1h-1zM5 13h2v1h-2zM8 13h2v1h-2zM12 13h2v1h-2zM16 13h2v1h-2zM25 13h3v1h-3zM29 13h2v1h-2zM3 14h2v1h-2zM7 14h1v1h-1zM13 14h3v1h-3zM17 14h1v1h-1zM21 14h1v1h-1zM23 14h1v1h-1zM26 14h2v1h-2zM31 14h1v1h-1zM3 15h3v1h-3zM7 15h3v1h-3zM17 15h1v1h-1zM19 15h2v1h-2zM22 15h1v1h-1zM24 15h1v1h-1zM26 15h1v1h-1zM28 15h4v1h-4zM6 16h2v1h-2zM11 16h1v1h-1zM13 16h8v1h-8zM22 16h1v1h-1zM25 16h2v1h-2zM28 16h2v1h-2zM31 16h1v1h-1zM4 17h2v1h-2zM8 17h3v1h-3zM12 17h1v1h-1zM20 17h1v1h-1zM22 17h1v1h-1zM25 17h4v1h-4zM30 17h2v1h-2zM6 18h1v1h-1zM14 18h1v1h-1zM19 18h1v1h-1zM21 18h2v1h-2zM27 18h2v1h-2zM30 18h1v1h-1zM5 19h1v1h-1zM9 19h2v1h-2zM12 19h1v1h-1zM14 19h1v1h-1zM16 19h2v1h-2zM21 19h1v1h-1zM23 19h2v1h-2zM26 19h3v1h-3zM5 20h1v1h-1zM7 20h2v1h-2zM10 20h5v1h-5zM19 20h3v1h-3zM24 20h1v1h-1zM3 21h1v1h-1zM5 21h1v1h-1zM7 21h3v1h-3zM15 21h1v1h-1zM18 21h1v1h-1zM21 21h1v1h-1zM25 21h1v1h-1zM28 21h1v1h-1zM5 22h4v1h-4zM10 22h1v1h-1zM12 22h1v1h-1zM14 22h1v1h-1zM16 22h1v1h-1zM20 22h1v1h-1zM23 22h9v1h-9zM4 23h4v1h-4zM9 23h3v1h-3zM13 23h1v1h-1zM15 23h1v1h-1zM19 23h2v1h-2zM22 23h6v1h-6zM29 23h2v1h-2zM11 24h1v1h-1zM13 24h4v1h-4zM19 24h1v1h-1zM22 24h2v1h-2zM27 24h2v1h-2zM31 24h1v1h-1zM3 25h7v1h-7zM14 25h1v1h-1zM16 25h2v1h-2zM20 25h4v1h-4zM25 25h1v1h-1zM27 25h1v1h-1zM29 25h2v1h-2zM3 26h1v1h-1zM9 26h1v1h-1zM11 26h1v1h-1zM16 26h3v1h-3zM23 26h1v1h-1zM27 26h1v1h-1zM30 26h2v1h-2zM3 27h1v1h-1zM5 27h3v1h-3zM9 27h1v1h-1zM12 27h5v1h-5zM20 27h1v1h-1zM23 27h8v1h-8zM3 28h1v1h-1zM5 28h3v1h-3zM9 28h1v1h-1zM11 28h3v1h-3zM16 28h2v1h-2zM20 28h3v1h-3zM27 28h1v1h-1zM29 28h2v1h-2zM3 29h1v1h-1zM5 29h3v1h-3zM9 29h1v1h-1zM11 29h2v1h-2zM15 29h3v1h-3zM20 29h1v1h-1zM23 29h1v1h-1zM26 29h1v1h-1zM29 29h1v1h-1zM31 29h1v1h-1zM3 30h1v1h-1zM9 30h1v1h-1zM11 30h1v1h-1zM13 30h1v1h-1zM18 30h1v1h-1zM21 30h4v1h-4zM27 30h2v1h-2zM30 30h1v1h-1zM3 31h7v1h-7zM12 31h2v1h-2zM18 31h1v1h-1zM22 31h2v1h-2zM26 31h1v1h-1zM28 31h1v1h-1zM30 31h1v1h-1z";

const hostOfU = (u) => { try { return new URL(u).host.replace(/^www\./i, "").toLowerCase(); } catch { return ""; } };
const openSites = (slots) => {
  const closed = new Set((slots || []).filter((s) => s.status === "closed").map((s) => hostOfU(s.url)));
  return PARTY_SITES.filter((p) => !closed.has(p.host));
};

export function partyImage() {
  const bin = atob(PARTY_PNG);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return new Response(out, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
}

export function partyHtml(slots, env) {
  const base = publicBase(env);
  const page = `${base}/party`;
  const sites = openSites(slots);
  const message = `Party tonight? Games on one phone, karaoke, Ludo on the TV: ${page}`;
  const graph = {
    "@context": "https://schema.org",
    "@graph": [{
      "@type": "CollectionPage", "@id": `${page}#page`, url: page, name: PARTY_TITLE, description: PARTY_META, inLanguage: "en",
      mainEntity: { "@type": "ItemList", itemListElement: sites.map((s, i) => ({ "@type": "ListItem", position: i + 1, name: s.name, url: s.url })) },
    }],
  };
  const card = (s, i) => `    <li class="card c${i + 1}">
      <img src="${esc(s.icon)}" alt="" width="84" height="84" referrerpolicy="no-referrer" onerror="this.remove()">
      <div class="body">
        <h2>${esc(s.name)}</h2>
        <p>${esc(s.what)}</p>
        <p class="need">${esc(s.need)}${s.free ? `<span>${esc(s.free)}</span>` : ""}</p>
      </div>
      <a class="go" href="${esc(s.url)}">${esc(s.go)}</a>
    </li>`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${headMeta({ title: PARTY_TITLE, description: PARTY_META, canonical: page, base, type: "website", oembed: false,
    image: { url: `${base}/party.png`, width: 1200, height: 630, alt: "Party tonight? Games on one phone, karaoke, Ludo on the TV and a group quiz" } })}
  <meta name="theme-color" content="#1a1038">
  <link rel="icon" href="/icon-192.png">
  <script type="application/ld+json">${jsonForScript(graph)}</script>
  <style>
    *{box-sizing:border-box}
    body{margin:0;font:17px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#1a1038;color:#fff6ea}
    main{max-width:60rem;margin:0 auto;padding:2.2rem 1rem 3rem}
    h1{font-size:clamp(2.4rem,9vw,4.2rem);line-height:1.02;margin:0;letter-spacing:-.03em;color:#ffc94d}
    .lead{font-size:1.2rem;margin:.7rem 0 1.6rem;max-width:34rem;text-wrap:balance}
    ul{list-style:none;margin:0;padding:0;display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,26rem),1fr))}
    .card{display:grid;grid-template-columns:84px 1fr;gap:.4rem 1rem;align-content:space-between;background:#2a1b55;border-radius:22px;padding:1.1rem}
    .card img{width:84px;height:84px;border-radius:20px;display:block;background:#1a1038}
    .body{min-width:0}
    h2{font-size:1.35rem;line-height:1.2;margin:0 0 .25rem}
    .card p{margin:0}
    .card .need{margin-top:.5rem;color:#cdbff2;font-size:.95rem}
    .need span{display:block;color:#8ff0c0;font-weight:600}
    .go{grid-column:1/-1;margin-top:.8rem;display:block;text-align:center;font-weight:800;font-size:1.1rem;text-decoration:none;color:#1a1038;background:#ffc94d;border-radius:14px;padding:.85rem 1rem}
    .go:hover,.share button:hover,.share a:hover{filter:brightness(1.08)}
    a:focus-visible,button:focus-visible{outline:3px solid #fff;outline-offset:3px}
    .send{margin-top:1.6rem;background:#fff6ea;color:#1a1038;border-radius:22px;padding:1.3rem;display:grid;grid-template-columns:1fr auto;gap:1.2rem;align-items:center}
    .send h2{font-size:1.5rem}
    .send p{margin:0 0 .9rem}
    .share{display:flex;flex-wrap:wrap;gap:.6rem}
    .share button,.share a{font:inherit;font-weight:700;min-height:46px;display:inline-flex;align-items:center;border-radius:12px;border:0;padding:.6rem 1rem;cursor:pointer;text-decoration:none;color:#fff;background:#1a1038}
    .share .wa{background:#0b6b4f}.share .fb{background:#1455c0}.share .ms{background:#6b2bd9}
    .qr{width:156px;text-align:center;font-size:.85rem;line-height:1.3}
    .qr svg{display:block;width:156px;height:156px;background:#fff;border-radius:12px}
    footer{margin-top:1.8rem;font-size:.95rem}
    footer a{color:#cdbff2}
    @media (max-width:560px){.send{grid-template-columns:1fr}.qr{width:100%}.qr svg{width:min(70vw,260px);height:auto;margin:0 auto .4rem}}
  </style>
</head>
<body>
<main>
  <h1>Party tonight?</h1>
  <p class="lead">Pick one and start. Everything opens in the browser, on the phones already in the room.</p>
  <ul>
${sites.map(card).join("\n")}
  </ul>
  <section class="send" aria-labelledby="send">
    <div>
      <h2 id="send">Send it to the host</h2>
      <p>One link with everything on it.</p>
      <div class="share">
        <button type="button" id="sh" hidden>Share</button>
        <a class="ms" id="ms" hidden href="fb-messenger://share/?link=${encodeURIComponent(page)}">Messenger</a>
        <a class="wa" href="https://wa.me/?text=${encodeURIComponent(message)}" target="_blank" rel="noopener">WhatsApp</a>
        <a class="fb" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(page)}" target="_blank" rel="noopener">Facebook</a>
        <button type="button" id="cp">Copy link</button>
      </div>
    </div>
    <div class="qr"><svg viewBox="0 0 ${QR_SIZE} ${QR_SIZE}" role="img" aria-label="QR code that opens this page" shape-rendering="crispEdges"><path fill="#1a1038" d="${QR_PATH}"/></svg>Scan to open on your phone</div>
  </section>
  <footer><a href="/">More from ${esc(SITE_NAME)}</a></footer>
</main>
<script>
const page = ${jsonForScript(page)}, text = "Party tonight? Games on one phone, karaoke, Ludo on the TV:";
if (navigator.share) { const s = document.getElementById("sh"); s.hidden = false; s.onclick = () => navigator.share({ title: "Party tonight?", text, url: page }).catch(() => {}); }
if (/android|iphone|ipad/i.test(navigator.userAgent)) document.getElementById("ms").hidden = false;
document.getElementById("cp").onclick = async (e) => {
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText(page); b.textContent = "Copied"; } catch { prompt("Copy this link", page); }
  setTimeout(() => { b.textContent = "Copy link"; }, 2000);
};
</script>
</body>
</html>`;
}
