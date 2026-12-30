import type { SITE_FRAMES, SITE_LAYOUTS, SITE_LETTERING, SITE_PATTERNS, SiteLook } from './character-site'

export interface Look {
  paper: string; sheet: string; ink: string; accent: string; patternColor: string
  pattern: typeof SITE_PATTERNS[number]; frame: typeof SITE_FRAMES[number]; lettering: typeof SITE_LETTERING[number]
}

const look = (paper: string, sheet: string, ink: string, accent: string, patternColor: string, pattern: Look['pattern'], frame: Look['frame'], lettering: Look['lettering']): Look =>
  ({ paper, sheet, ink, accent, patternColor, pattern, frame, lettering })

// Data, not app styling: these colours belong to the characters and stay out of the app's tokens (DESIGN.md, "Character mini sites").
export const LOOKS: Record<SiteLook, Look> = {
  plain: look('#EDEAE4', '#FFFFFF', '#1D1A16', '#5B5F8A', '#D5D0C6', 'none', 'plain', 'plain'),
  sugar: look('#FFE3EC', '#FFF9FB', '#5A1F3A', '#C22A60', '#FFC2D4', 'gingham', 'scallop', 'cherry-bomb-one'),
  scrapbook: look('#D9C3A0', '#FFFDF6', '#3B2F25', '#A63F27', '#5D7F8C', 'doodles', 'taped', 'caveat'),
  computer: look('#4FA3A3', '#ECECEC', '#141414', '#1B2A8A', '#3D9090', 'checks', 'window', 'pixelify-sans'),
  starlight: look('#14152B', '#20223F', '#F1EEFF', '#F3D27A', '#9C8CF0', 'stars', 'goldline', 'macondo'),
  cottage: look('#E4EBD3', '#FFFEF6', '#2F3B25', '#A6403A', '#C3D0A8', 'dots', 'stitch', 'emilys-candy'),
  velvet: look('#2A0A12', '#3B111C', '#F7E6DC', '#D9A441', '#4A1522', 'diamonds', 'gilt', 'almendra'),
  spellbook: look('#4A3B28', '#F3E6C4', '#33241A', '#7A2E1D', '#403423', 'knotwork', 'parchment', 'uncial-antiqua'),
  starship: look('#0A1420', '#122336', '#DDF3FF', '#5FD4E8', '#1B3A52', 'circuits', 'panel', 'orbitron'),
  parlour: look('#B9C7C0', '#FBF6EA', '#2B2A33', '#7B3B54', '#A6B7AF', 'stripes', 'callingcard', 'im-fell-english'),
  casefile: look('#3A3D3B', '#F2EBDA', '#23211E', '#8C2A22', '#4A4E4B', 'wood', 'folder', 'cutive-mono'),
}

const SANS = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif", SERIF = "Georgia,'Iowan Old Style','Times New Roman',serif"
const OLD = "'Palatino Linotype',Palatino,'Book Antiqua','URW Palladio L',Georgia,serif", ROUND = "ui-rounded,'Trebuchet MS','Segoe UI',system-ui,sans-serif"
const TYPED = "'Courier New',Courier,'Liberation Mono',monospace"
/** `display` stands in while the lettering loads and for the accented letters some of these files lack. `scale` evens out their very different widths. */
export const LETTERING: Record<Look['lettering'], { display: string; body: string; scale: number }> = {
  plain: { display: SANS, body: SANS, scale: 0.9 },
  'cherry-bomb-one': { display: "'Arial Rounded MT Bold',ui-rounded,'Trebuchet MS',sans-serif", body: ROUND, scale: 1 },
  caveat: { display: "'Segoe Print','Bradley Hand','Comic Sans MS',cursive", body: ROUND, scale: 1.3 },
  'pixelify-sans': { display: "'Lucida Console',Monaco,'DejaVu Sans Mono',monospace", body: "Tahoma,Verdana,'DejaVu Sans',sans-serif", scale: 0.95 },
  macondo: { display: "Papyrus,'Palatino Linotype',Palatino,serif", body: OLD, scale: 1.1 },
  'emilys-candy': { display: "'Bookman Old Style','URW Bookman',Georgia,serif", body: SERIF, scale: 0.98 },
  almendra: { display: "'Palatino Linotype',Palatino,Georgia,serif", body: OLD, scale: 1.2 },
  'uncial-antiqua': { display: "'Palatino Linotype',Palatino,'Book Antiqua',serif", body: OLD, scale: 0.92 },
  orbitron: { display: "'Eurostile','Bahnschrift','DejaVu Sans',Verdana,sans-serif", body: "'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif", scale: 0.76 },
  'im-fell-english': { display: "'Hoefler Text',Baskerville,Garamond,Georgia,serif", body: "Baskerville,Garamond,Georgia,'Times New Roman',serif", scale: 1.1 },
  'cutive-mono': { display: TYPED, body: TYPED, scale: 0.92 },
}

/** How each ready-made look lays out its box, by its frame: a wide picture on top, a tall portrait down one side, or an old computer or browser window. */
export const LAYOUTS: Record<Look['frame'], typeof SITE_LAYOUTS[number]> = {
  plain: 'side', taped: 'side', stitch: 'side', callingcard: 'side', folder: 'side',
  scallop: 'window', window: 'window', goldline: 'banner', gilt: 'banner', parchment: 'banner', panel: 'banner',
}

/** Openly licensed, human-made art. Who drew each piece is in public/site-art/CREDITS.txt. */
const art = (name: string) => `url(/site-art/${name}.svg)`
/** One mask layer in each corner, from a piece saved four ways round. */
const corners = (name: string, size: number) => ['0 0', '100% 0', '0 100%', '100% 100%'].map((at, n) => `${art(`${name}-${n + 1}`)} ${at}/${size}px no-repeat`).join()
/** Small pictures: they fill the space a short piece leaves under it, and stand in the drawn banner. */
const bits = (...names: string[]) => names.map((name, n) => `--b${n + 1}:${art(name)}`).join(';')
/** Torn or worn edges: a polygon that wanders a few pixels in from each side, so it holds at any size. */
function worn(depth: number, steps: number): string {
  const wander = (n: number) => (Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1 * depth).toFixed(1)
  const along = Array.from({ length: steps }, (_, n) => n / steps * 100)
  return `polygon(${[
    ...along.map((p, n) => `${p}% ${wander(n)}px`), ...along.map((p, n) => `calc(100% - ${wander(n + 50)}px) ${p}%`),
    ...along.map((p, n) => `${100 - p}% calc(100% - ${wander(n + 90)}px)`), ...along.map((p, n) => `${wander(n + 140)}px ${100 - p}%`),
  ].join(',')})`
}
const CUT = 'polygon(16px 0,100% 0,100% calc(100% - 16px),calc(100% - 16px) 100%,0 100%,0 16px)'

/** The one stylesheet. Looks reach it only as custom properties plus attributes on the body.
 * A frame draws only the box and the portrait's edge; whatever else comes with it is behind `data-trim`, which a home-made site has to ask for. */
export const SITE_CSS = String.raw`
*{box-sizing:border-box;margin:0}
body{--hi:color-mix(in srgb,var(--accent),#fff 55%);--lo:color-mix(in srgb,var(--accent),#000 40%);--line:color-mix(in srgb,var(--ink) 28%,transparent);--hair:color-mix(in srgb,var(--ink) 26%,var(--sheet));--rule:1px solid var(--line);--under:1px solid var(--line);--gap:1px;--pad:24px;--rim:10px;--art:96px;--mark:radial-gradient(closest-side,#000 40%,#0000 44%);--caps:700 15px/1.35 var(--body);--back:linear-gradient(color-mix(in srgb,var(--accent) 12%,var(--sheet)),color-mix(in srgb,var(--accent) 45%,var(--sheet)));--mat:0 0 0 5px var(--sheet),0 0 0 6px var(--hair);
min-height:100vh;position:relative;isolation:isolate;display:grid;grid-template-columns:minmax(0,860px);place-content:center;padding:96px calc(var(--rim) + 12px) 60px;background:var(--fill);background-color:var(--paper);color:var(--ink);font:16px/1.55 var(--body);overflow-wrap:anywhere;-webkit-text-size-adjust:100%}
ul,ol{list-style:none;padding:0}a{color:var(--word)}img{display:block;max-width:100%}h1,h2,h3{font-weight:400;line-height:1.1;text-wrap:balance}
:focus-visible{outline:3px solid currentColor;outline-offset:2px}:is(.menu>a,.more>summary):focus-visible,.letter summary:focus-visible{outline-offset:-6px}button:focus-visible{outline-color:var(--ink)}
.hide{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

body::before{content:"";position:absolute;inset:0;z-index:-2;pointer-events:none}
[data-pattern]::before{background:var(--pc);mask:var(--tile)}[data-pattern=none]::before{content:none}
[data-pattern=gingham]{--tile:${art('gingham')} 0 0/64px}
[data-pattern=dots]{--tile:${art('polka-dots')} 0 0/34px}
[data-pattern=stars]{--tile:${art('stars')} 0 0/260px}
[data-pattern=hearts]{--tile:${art('hearts')} 0 0/72px}
[data-pattern=checks]{--tile:${art('checkers')} 0 0/48px}
[data-pattern=stripes]{--tile:${art('wallpaper')} 0 0/126px 24px}
[data-pattern=diamonds]{--tile:${art('diamonds')} 0 0/72px}
[data-pattern=grid]{--tile:${art('graph-paper')} 0 0/150px}
[data-pattern=doodles]{--tile:${art('doodles')} 0 0/340px}[data-trim][data-frame=taped][data-pattern=doodles]::before{background:color-mix(in srgb,var(--pc),#fff 70%);opacity:.5}
[data-pattern=knotwork]{--tile:${art('knotwork')} 0 0/200px}
[data-pattern=circuits]{--tile:${art('circuit-board')} 0 0/456px,${art('graph-paper')} 0 0/150px}
[data-pattern=wood]::before{background:linear-gradient(color-mix(in srgb,var(--pc) 82%,transparent) 0 0),${art('wood')} 0 0/620px;mask:none}

/* One box. Header, menu, pieces and footer are all cells of its six-column grid, so main and the side header step out of the way. */
.wrap{position:relative;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:var(--gap);background:var(--hair)}main{display:contents}
.wrap::before{content:"";--lines:linear-gradient(var(--hair) 0 0) 50%/calc(100% - 2*var(--rim)) calc(100% - 2*var(--rim)) no-repeat;position:absolute;inset:calc(var(--rim)*-1);z-index:-1;pointer-events:none}.wrap::after,.deco{position:absolute;pointer-events:none}.deco span{display:none}
:is(.banner,.top,.portrait,.who,.menu,.family,.piece,.enter,.foot){grid-column:1/-1;min-width:0;position:relative}:is(.top,.piece){background:var(--sheet)}
.piece{display:flex;flex-direction:column;padding:var(--pad)}
.piece::after{content:"";flex:1 1 0;background:var(--bit) 50% 100%/auto clamp(0px,(100% - 95px)*999,80px) no-repeat}.piece .in{container-type:inline-size}.piece .letter,.piece .messages{width:100%}
.piece{--bit:var(--b1)}.piece:nth-child(5n+2){--bit:var(--b2)}.piece:nth-child(5n+3){--bit:var(--b3)}.piece:nth-child(5n+4){--bit:var(--b4)}.piece:nth-child(5n){--bit:var(--b5)}

h1{font-family:var(--display);font-size:calc(clamp(2.4rem,7vw,3.6rem)*var(--ds));color:var(--word)}
.tagline{font-style:italic;font-size:17px;margin-top:10px}
:is(.piece,.fold>summary)>h2{font:var(--caps);letter-spacing:.14em;text-transform:uppercase;color:var(--word);border-bottom:var(--under);padding-bottom:8px;margin-bottom:14px}
.moments li::before,.profile-list li::before,.track i::before,.badges [data-style=spark]::before,.badges [data-style=spark]::after{content:"";background:var(--word);mask:var(--mark) 50%/contain no-repeat}
h3,.in h2{font:700 16px/1.3 var(--body);letter-spacing:.04em}.in>h2{font-size:20px}

.banner{height:clamp(170px,36vw,310px)}.banner img{width:100%;height:100%;object-fit:cover}
.drawn{overflow:hidden;background:var(--set,none),var(--b2) var(--at,4%) 100%/auto var(--art) no-repeat,var(--b4) 96% 100%/auto var(--art) no-repeat,var(--back)}
.top{display:flex;flex-direction:column;align-items:center;gap:18px;padding:28px var(--pad) 26px;text-align:center}.who{max-width:100%}
.portrait img{width:100%;height:100%;object-fit:cover;object-position:50% 25%}
[data-layout=banner] .portrait{flex:none;width:156px;height:190px;z-index:1}[data-layout=banner] .banner+.top .portrait{margin-top:-138px}[data-layout=banner]:is([data-frame=taped],[data-frame=callingcard],[data-frame=folder]) .portrait{padding:0}[data-layout=banner] .drawn+.top .portrait{margin-top:-190px}[data-layout=door] .drawn+.top .portrait{flex:none;width:156px;height:190px;z-index:1}

.menu{display:flex;flex-wrap:wrap;gap:var(--gap)}
.menu>*{flex:1 1 40%;min-width:0}.more{display:flex;flex-direction:column}.more>summary{flex:1 0 auto}
:is(.menu>a,.more>summary){display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:8px 10px;font:var(--caps);letter-spacing:.08em;text-transform:uppercase;text-align:center;text-decoration:none;cursor:pointer;list-style:none;background:var(--sheet);color:var(--word)}summary::-webkit-details-marker{display:none}
.menu>a[aria-current],.here>summary,:is(.menu>a,.more>summary):hover{background:var(--accent);color:var(--on-accent)}
.more>summary::after{content:"";flex:none;width:8px;height:8px;margin-top:-4px;border:solid;border-width:0 2px 2px 0;rotate:45deg}.more[open]>summary::after{margin-top:4px;rotate:225deg}
.menu ul{position:absolute;inset-inline:0;z-index:5;padding:3px;background:var(--sheet);border:2px solid var(--word);box-shadow:0 8px 20px rgb(0 0 0/.35)}
.menu ul a,.family a{display:flex;align-items:center;min-height:44px;padding:6px 10px;font-weight:600;text-decoration:none}.menu ul a:hover,.family a:hover{text-decoration:underline}.menu ul a[aria-current]{background:var(--accent);color:var(--on-accent)}
.family{display:flex;flex-wrap:wrap;justify-content:center;padding:0 var(--pad);background:var(--sheet)}.family a[aria-current]{box-shadow:inset 0 -3px var(--word)}
.fold>summary{display:block;cursor:pointer;list-style:none}.fold>summary>h2{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:44px}.fold:not([open])>summary>h2{margin-bottom:0}
.fold>summary>h2::after{content:"+"/"";flex:none;font:700 24px/1 var(--body)}.fold[open]>summary>h2::after{content:"\2212"/""}
.buttons{display:flex;flex-wrap:wrap;justify-content:center;gap:12px}.buttons li{flex:1 1 150px;max-width:340px}
.button{position:relative;display:grid;place-items:center;height:100%;min-height:48px;padding:10px 18px;font-weight:700;text-align:center;text-decoration:none;background:var(--accent);color:var(--on-accent);border-radius:var(--round,3px)}.button:hover{text-decoration:underline}.button[target]::after{content:"opens in a new tab";position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media print{details::details-content{content-visibility:visible;height:auto}}
.foot{padding:4px 36px;background:var(--accent);color:var(--on-accent)}.foot a{color:inherit}

.stickers{position:absolute;inset:0;pointer-events:none;z-index:2}
.stickers i{position:absolute;font:normal 34px/1 "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif;filter:drop-shadow(1.5px 0 0 #fff) drop-shadow(-1.5px 0 0 #fff) drop-shadow(0 1.5px 0 #fff) drop-shadow(0 -1.5px 0 #fff) drop-shadow(0 2px 1px rgb(0 0 0/.35));rotate:-12deg;top:-24px;left:-9px}
.stickers i:nth-child(2){left:auto;right:-9px;rotate:14deg}.stickers i:nth-child(3){top:auto;bottom:-26px;left:auto;right:-9px;rotate:-8deg}.stickers i:nth-child(4){top:auto;bottom:-26px;left:-9px;rotate:10deg}
.stickers i:nth-child(n+5){display:none}

.profile-prose+.profile-prose{margin-top:12px}
.facts,.detail-grid{display:grid;gap:0 22px}.facts>div,.detail-item{display:grid;grid-template-columns:minmax(min-content,11fr) minmax(0,14fr);gap:2px 12px;align-items:baseline;padding:7px 0;border-bottom:var(--rule)}
:is(.facts,.detail-grid)>:last-child{border:0}
dt,.detail-label{color:var(--word);font:var(--caps);letter-spacing:.06em;text-transform:uppercase;overflow-wrap:break-word;max-width:min(40vw,14em)}dd{margin:0}
@container (min-width:480px){.facts,.detail-grid{grid-template-columns:repeat(2,minmax(0,1fr))}:is(.facts,.detail-grid)>:nth-last-child(2):nth-child(odd){border:0}:is(.facts,.detail-grid)>:last-child:nth-child(odd){grid-column:1/-1}.facts>div,.detail-item{grid-template-columns:minmax(0,1fr);align-content:start}}
.moments{display:grid;gap:16px;margin-left:9px;border-left:var(--rule);border-left-width:2px;padding-left:24px}
.moments li{position:relative}.moments li::before{position:absolute;left:-35px;top:1px;width:20px;height:20px}
.moments .when{display:block;font-weight:700;color:var(--word)}

.badges{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.badges li{display:grid;place-items:center;min-width:88px;min-height:34px;padding:4px 12px;font:700 16px/1.2 var(--body);text-align:center;position:relative}
.badges [data-style=candy]{--b:#FFD3E4;background:var(--b);color:#4A1530;border:3px dotted #fff;outline:2px solid color-mix(in srgb,var(--b),#7a0a45 35%);border-radius:3px;box-shadow:0 3px 0 2px color-mix(in srgb,var(--b),#7a0a45 45%)}
.badges [data-style=candy]:nth-child(4n+2){--b:#CDEFDC}.badges [data-style=candy]:nth-child(4n+3){--b:#FFF0B3}.badges [data-style=candy]:nth-child(4n+4){--b:#DCD3FF}
.badges [data-style=ink]{border:3px double var(--word);color:var(--word);border-radius:6px;rotate:-1.6deg;letter-spacing:.04em}.badges [data-style=ink]:nth-child(even){rotate:1.2deg;border-style:solid;border-width:2px;outline:1px solid var(--word);outline-offset:2px;border-radius:0}
.badges [data-style=spark]{background:#231942;color:#FFF6D6;border:1px solid #FFE08A;border-radius:99px;padding-inline:26px;overflow:hidden;box-shadow:0 0 0 3px #231942}
.badges [data-style=spark]::before,.badges [data-style=spark]::after{position:absolute;left:8px;width:12px;height:12px;background:#FFE08A;--mark:${art('star')};animation:spark 2.8s ease-in-out infinite}.badges [data-style=spark]::after{left:auto;right:8px;animation-delay:1.4s}
@keyframes spark{50%{opacity:.25;scale:.6}}
.badges [data-style=crest]{background:var(--accent);color:var(--on-accent);padding:7px 26px;clip-path:polygon(0 0,100% 0,calc(100% - 13px) 50%,100% 100%,0 100%,13px 50%)}
.badges [data-style=plate]{background:radial-gradient(circle,#6d757c 2.5px,#0000 3px) 0 50%/14px 14px no-repeat,radial-gradient(circle,#6d757c 2.5px,#0000 3px) 100% 50%/14px 14px no-repeat,linear-gradient(#F1F4F6,#C3CAD0 48%,#DDE2E6 52%,#B9C1C8);color:#1A1F24;border:1px solid #7d868d;border-radius:4px;padding-inline:20px;box-shadow:inset 0 1px 0 #fff,0 2px 3px rgb(0 0 0/.3)}

.sliders{display:grid;gap:20px}.ends{display:flex;justify-content:space-between;gap:16px;font-weight:700}.ends span+span{text-align:right}
.track{display:block;position:relative;height:28px;margin:2px 14px 0}.track::before{content:"";position:absolute;inset:10px -14px;border-radius:9px;background:repeating-linear-gradient(90deg,var(--line) 0 2px,#0000 0 calc((100% - 2px)/10)),color-mix(in srgb,var(--accent) 22%,var(--sheet));border:1px solid var(--line)}
.track i{position:absolute;left:calc(var(--v)*10% - 15px);top:-2px;width:30px;height:30px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 3px var(--sheet),0 0 0 4px var(--line)}.track i::before{position:absolute;inset:6px;background:var(--on-accent)}

.people,.pockets{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(250px,100%),1fr));gap:18px 22px}
.people li{display:grid;grid-template-columns:82px minmax(0,1fr);gap:18px;align-items:start}.people img,.initial{width:72px;height:84px;margin:6px;object-fit:cover;box-shadow:var(--mat)}
.initial{display:grid;place-items:center;background:var(--accent);color:var(--on-accent);font:400 36px/1 var(--display)}
.people a{display:inline-flex;align-items:center;min-height:44px}.people :has(>a){margin-top:-8px}.role{display:block;font-style:italic;margin-bottom:4px}
.snapshots{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:18px}
.snapshots figure{padding:6px}[data-trim][data-frame=taped] .snapshots figure{padding:10px 10px 12px;background:#fff;color:#2B2420;box-shadow:0 1px 2px rgb(0 0 0/.3),0 5px 12px rgb(0 0 0/.22);rotate:-1.4deg}[data-trim][data-frame=taped] .snapshots li:nth-child(even) figure{rotate:1.2deg}
.snapshots img{width:100%;aspect-ratio:1;max-height:340px;object-fit:cover;box-shadow:var(--mat)}[data-trim][data-frame=taped] .snapshots img{box-shadow:none}figcaption{font-style:italic;text-align:center;margin-top:12px}
.pockets li{display:grid;grid-template-columns:68px minmax(0,1fr);gap:14px;align-items:start}
.pocket{position:relative;display:block;height:78px;isolation:isolate}.pocket i{position:absolute;inset:0 0 auto;text-align:center;font:normal 38px/1.1 "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif;rotate:-7deg}
.pocket::before{content:"";position:absolute;inset:30px 0 0;z-index:1;background:var(--accent);border-radius:3px 3px 26px 26px;box-shadow:inset 0 8px 0 var(--lo)}.pocket::after{content:"";position:absolute;inset:42px 5px 5px;z-index:1;border:2px dashed var(--on-accent);opacity:.65;border-top:0;border-radius:0 0 21px 21px}

.lines{display:grid;gap:14px}.lines li{min-width:0;position:relative}.lines .from{font-weight:700}.lines .when{font-size:16px;font-style:italic}.lines .from+.when::before{content:", "}.with{display:none}
[data-carrier=phone]{max-width:350px;margin:auto;border:10px solid #20202A;border-top-width:26px;border-bottom-width:30px;border-radius:34px;background:var(--sheet);position:relative;box-shadow:0 0 0 2px #6b6b7a,0 8px 18px rgb(0 0 0/.3)}
[data-carrier=phone]::before{content:"";position:absolute;top:-16px;left:calc(50% - 28px);width:56px;height:6px;border-radius:9px;background:#5b5b6b}[data-carrier=phone]::after{content:"";position:absolute;bottom:-24px;left:calc(50% - 9px);width:18px;height:18px;border-radius:50%;border:2px solid #77778a}
[data-carrier=phone] .with:not(:empty){display:block;padding:10px 16px;text-align:center;font-weight:700;border-bottom:1px solid var(--line)}[data-carrier=phone] .lines{padding:18px 14px}
[data-carrier=phone] li{display:grid;justify-items:start}[data-carrier=phone] .from{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}[data-carrier=phone] .when{justify-self:center;margin-bottom:6px;font-style:normal}[data-carrier=phone] .from+.when::before{content:none}
[data-carrier=phone] p:not(.with){max-width:84%;padding:9px 15px;border:2px solid var(--accent);border-radius:20px 20px 20px 5px}[data-carrier=phone] [data-from=me]{justify-items:end}[data-carrier=phone] [data-from=me] p{background:var(--accent);color:var(--on-accent);border-radius:20px 20px 5px 20px}
[data-carrier=notes] .lines{gap:22px}[data-carrier=notes] li{width:min(420px,92%);padding:18px 20px 16px 52px;color:#27304A;background:linear-gradient(90deg,#0000 38px,#E58A93 38px 40px,#0000 0),repeating-linear-gradient(#E6F0F8 0 26px,#A9C6DE 26px 27px);clip-path:${worn(5, 16)};rotate:-1deg;font-style:italic;line-height:27px}[data-carrier=notes] [data-from=me]{justify-self:end;rotate:1.1deg;color:#6B1D3F;background:linear-gradient(90deg,#0000 38px,#E58A93 38px 40px,#0000 0),repeating-linear-gradient(#FFEFA6 0 26px,#E0C766 26px 27px)}
[data-carrier=notes] .from{font-style:normal}
[data-carrier=letters] .lines{gap:20px}[data-carrier=letters] li{display:grid;padding:26px 28px 20px;background:linear-gradient(#0000 49.7%,rgb(90 60 20/.13) 50%,#0000 50.6%),#FBF3DF;color:#33261C;font:italic 18px/1.65 ${SERIF};box-shadow:0 1px 2px rgb(0 0 0/.35),0 5px 12px rgb(0 0 0/.18);border-radius:2px;margin-right:6%}[data-carrier=letters] [data-from=me]{margin:0 0 0 6%;background:linear-gradient(#0000 49.7%,rgb(40 40 80/.13) 50%,#0000 50.6%),#EFEFF6}
[data-carrier=letters] .from{order:3;justify-self:end;margin-top:12px;font-size:20px;border-bottom:1px solid;padding:0 6px 2px 20px;border-radius:0 0 50% 0}[data-carrier=letters] .when{justify-self:end;margin-bottom:10px}[data-carrier=letters] .from+.when::before{content:none}
[data-carrier=telegram]{background:#E9D49A;color:#2A2113;padding:0 18px 20px;border:1px solid #B79D58;font-family:${TYPED};box-shadow:0 2px 5px rgb(0 0 0/.3)}[data-carrier=telegram]::before{content:"";display:block;height:30px;margin:0 -18px 16px;background:repeating-linear-gradient(90deg,#8C2F22 0 22px,#0000 0 34px,#2F4670 0 56px,#0000 0 68px) 0 100%/100% 8px no-repeat,linear-gradient(#2A2113,#2A2113) 50% 8px/42% 3px no-repeat,linear-gradient(#2A2113,#2A2113) 50% 14px/28% 2px no-repeat}
[data-carrier=telegram] .lines{gap:18px}[data-carrier=telegram] li+li{border-top:1px solid #8d7638;padding-top:14px}[data-carrier=telegram] p:not(.with){margin-top:6px;text-transform:uppercase;font-weight:700;line-height:1.95}[data-carrier=telegram] p:not(.with)::first-line{letter-spacing:.02em}
[data-carrier=mirror]{padding:44px 34px;border-radius:120px/90px;color:#F3EEFF;background:radial-gradient(ellipse at 30% 12%,#554B86,#2B2552 46%,#1C1838) padding-box,conic-gradient(#F6E3A8,#B08434 12%,#F0D58C 25%,#8F6724 40%,#E9CB7C 55%,#A67A2D 70%,#F6E3A8 82%,#B08434 92%,#F6E3A8) border-box;border:14px solid #0000;box-shadow:0 0 0 3px #6E5320,0 0 26px #9E8CFF99,inset 0 0 34px #A998FF66;text-align:center}[data-carrier=mirror]::before{content:"";display:block;height:42px;margin-bottom:14px;background:#F0D58C;mask:${art('scrolls')} 50%/contain no-repeat}[data-carrier=mirror] .lines{gap:20px}[data-carrier=mirror] .from{color:#FFE3A3}[data-carrier=mirror] p{font:italic 19px/1.55 ${OLD};text-shadow:0 0 10px #B9A8FF}
[data-carrier=comms]{padding:20px 18px;color:#C9FFE9;background:repeating-linear-gradient(#0000 0 3px,#0002 3px 4px),#06211F;border:2px solid #2C8F7E;border-radius:6px;box-shadow:inset 0 0 26px #1BC5A444,0 0 0 5px #101A1C,0 0 0 6px #3b5257;font-family:ui-monospace,Menlo,Consolas,"DejaVu Sans Mono",monospace;font-size:16px}[data-carrier=comms] .from{color:#FFD479}[data-carrier=comms] .from::before{content:"\25B8 "/""}[data-carrier=comms] [data-from=me] .from{color:#7FE8FF}[data-carrier=comms] li+li{border-top:1px dashed #2C8F7E;padding-top:14px}
[data-carrier=radio]{padding:18px 16px;border-radius:44px 44px 10px 10px;color:#33210F;background:linear-gradient(#5B2F10D9,#4A240ACC),${art('wood')} 0 0/520px;box-shadow:inset 0 2px 0 #C08A55,inset 0 0 0 5px #7A4A24,0 5px 10px rgb(0 0 0/.35)}[data-carrier=radio]::before{content:"";display:block;height:96px;margin-bottom:16px;background:#E2BC78;mask:${art('microphone')} 50%/contain no-repeat}
[data-carrier=radio] .lines{background:#FFF4D6;border-radius:6px;padding:18px;box-shadow:inset 0 2px 6px rgb(0 0 0/.3)}[data-carrier=radio] li+li{border-top:1px solid #C9A56B;padding-top:14px}[data-carrier=radio] .from{color:#8A2A12}

.letter{max-width:520px;margin:auto}.letter>summary{position:relative;display:grid;gap:6px;align-content:end;justify-items:center;text-align:center;cursor:pointer;list-style:none;min-height:180px;padding:18px 20px}
.label{font-weight:700;font-size:17px}.cue{font-size:16px;text-decoration:underline;text-underline-offset:3px}.cue::before{content:"Open"/""}[open] .cue::before{content:"Close"/""}
.paper{padding:26px 24px;margin:0 14px}
[data-dress=envelope] summary{padding:118px 20px 54px;background:linear-gradient(to top right,#EAD7AE 49.6%,#D2B77F 50%,#0000 50.6%) 0 100%/50% 46px no-repeat,linear-gradient(to top left,#EAD7AE 49.6%,#D2B77F 50%,#0000 50.6%) 100% 100%/50% 46px no-repeat,#F8ECD2;color:#3B2A1C;border-radius:4px;box-shadow:0 3px 8px rgb(0 0 0/.32)}
[data-dress=envelope] summary::before{content:"";position:absolute;inset:0 0 auto;height:92px;background:#DFC793;clip-path:polygon(0 0,100% 0,50% 100%)}[data-dress=envelope] summary::after{content:"";position:absolute;top:58px;left:calc(50% - 27px);width:54px;height:54px;background:var(--accent);mask:${art('wax-seal')} 50%/contain no-repeat}
[data-dress=envelope][open] summary::before{clip-path:polygon(50% 0,100% 100%,0 100%);background:#EAD7AE;top:-92px}[data-dress=envelope][open]{padding-top:92px}[data-dress=envelope][open] summary{padding-top:28px}[data-dress=envelope][open] summary::after{top:-64px}
[data-dress=envelope] .paper{background:repeating-linear-gradient(#0000 0 27px,#C9D6E2 27px 28px) 0 24px,#FFFDF5;color:#2D2A33;line-height:28px;box-shadow:0 3px 8px rgb(0 0 0/.25)}
[data-dress=sealed]{filter:drop-shadow(0 2px 3px rgb(0 0 0/.4))}[data-dress=sealed] summary{min-height:230px;align-content:start;padding:32px 24px 96px;color:#33261C;background:linear-gradient(#0000 calc(100% - 71px),rgb(70 40 10/.3) calc(100% - 70px),#0000 calc(100% - 58px)),#FFFAEC;clip-path:${worn(4, 18)}}[data-dress=sealed] .label{font:italic 700 21px/1.3 ${SERIF}}
[data-dress=sealed] summary::after{content:"";position:absolute;bottom:18px;left:calc(50% - 38px);width:76px;height:76px;background:#8E1F24;mask:${art('wax-seal')} 50%/contain no-repeat}
[data-dress=sealed] .paper{margin-top:-14px;padding:34px 30px;background:#FBF3DF;color:#33261C;font:italic 18px/1.7 ${SERIF};clip-path:${worn(4, 18)}}
[data-dress=scroll]{--roll:linear-gradient(#A98550,#F2DFB2 22%,#EBD39C 62%,#B08B52)}[data-dress=scroll] summary{min-height:92px;align-content:center;margin:0 16px;padding:18px 30px;color:#35240F;background:var(--roll);box-shadow:0 5px 8px rgb(0 0 0/.3)}[data-dress=scroll] summary::before,[data-dress=scroll] summary::after{content:"";position:absolute;top:8px;bottom:8px;left:-16px;width:16px;background:linear-gradient(#5A351A,#B0743C 35%,#4B2A12);border-radius:7px 0 0 7px}[data-dress=scroll] summary::after{left:auto;right:-16px;border-radius:0 7px 7px 0}
[data-dress=scroll] .label{font-family:${OLD}}[data-dress=scroll]:not([open]) summary{background:linear-gradient(90deg,#0000 24px,#0003 24px 26px,var(--accent) 26px 40px,#0003 40px 42px,#0000 42px),var(--roll);padding-left:56px}
[data-dress=scroll] .paper{position:relative;margin:0 28px;padding:28px 24px 52px;background:linear-gradient(90deg,#D9BF84,#F4E6BF 12% 88%,#D9BF84);color:#35240F;font:18px/1.7 ${OLD}}[data-dress=scroll] .paper::after{content:"";position:absolute;bottom:0;inset-inline:-12px;height:30px;background:var(--roll);border-radius:3px;box-shadow:0 4px 7px rgb(0 0 0/.3)}
[data-dress=telegram]{background:#E9D49A;color:#2A2113;border:1px solid #B79D58;font-family:${TYPED};box-shadow:0 3px 8px rgb(0 0 0/.3)}[data-dress=telegram] summary{min-height:120px;text-align:left;justify-items:start;border-top:10px solid;border-image:repeating-linear-gradient(90deg,#8C2F22 0 22px,#E9D49A 0 34px,#2F4670 0 56px,#E9D49A 0 68px) 10}[data-dress=telegram] .paper{margin:0 16px 18px;padding:16px 4px 4px;border-top:4px double;text-transform:uppercase;font-weight:700;line-height:1.9}
[data-dress=datafile]{background:#0B1A26;color:#D6F6FF;border:2px solid #3C7F95;border-radius:4px 22px 4px 4px;font-family:ui-monospace,Menlo,Consolas,"DejaVu Sans Mono",monospace;font-size:16px;box-shadow:inset 0 0 24px #38BBD92e}[data-dress=datafile] summary{min-height:128px;align-content:center;justify-items:start;text-align:left;padding-left:92px}[data-dress=datafile] summary::before{content:"";position:absolute;left:22px;top:calc(50% - 28px);width:56px;height:56px;background:${art('floppy')} 50%/contain no-repeat}[data-dress=datafile] .paper{margin:0 18px 18px;padding:18px 0 0;border-top:1px dashed #3C7F95}

.cassette{display:block;width:132px;height:84px;margin:0 auto 12px;rotate:-3deg;background:var(--word);mask:${art('cassette')} 50%/contain no-repeat}
.track-list,.track-preview{list-style:decimal;padding-left:26px;margin-top:14px}.hero-song-symbol,.hero-song-wave{display:none}.hero-song-card,.hero-song-copy{display:grid;text-align:center}.hero-song-title{font-size:20px}iframe{border:0;max-width:100%}.playlist-embed iframe{width:100%}
[data-kind=card] .in{display:grid;justify-items:center}[data-kind=card] svg{display:block;width:100%;height:auto}.public-card{width:min(290px,100%);aspect-ratio:640/860;position:relative;perspective:1400px}.public-card-inner{position:absolute;inset:0;transform-style:preserve-3d}.public-card[data-flipped="true"] .public-card-inner{transform:rotateY(180deg)}.public-card-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:4.5%/3.2%;overflow:hidden}.public-card-back{transform:rotateY(180deg)}
.card-controls{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px 18px;margin-top:14px}button,.card-controls a,.footer-brand{display:inline-flex;align-items:center;min-height:44px}button{padding:8px 18px;font:700 16px/1.2 var(--body);background:var(--accent);color:var(--on-accent);border:0;border-radius:6px;cursor:pointer}
.profile-list,.profile-feed{display:grid;gap:8px}.profile-list li{position:relative;padding-left:28px}.profile-list li::before{position:absolute;left:2px;top:5px;width:17px;height:17px}:is(.profile-list,.profile-quiz-list) a{display:inline-flex;align-items:center;min-height:44px}.profile-prose+.profile-list{margin-top:16px}
.profile-quote{font-size:18px;font-style:italic;text-align:center;padding:10px 8px}.profile-quote+.profile-quote{border-top:var(--rule)}.profile-feed{margin:14px 0}.profile-feed li{border:var(--rule);border-radius:10px;padding:10px 14px}.profile-quiz-list{display:grid;gap:16px}
.mood-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px}.mood-img{width:100%;aspect-ratio:1;object-fit:cover}.mood-pin{width:100%;height:320px}.board-embed{width:100%;min-height:580px}
.footer{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 18px}.footer-brand{gap:8px;font-weight:700}.footer-mark{display:none}:is(.footer-right a,.footer>a){display:inline-flex;align-items:center;min-height:44px}.report-toggle{cursor:pointer;list-style:none;display:inline-flex;min-height:44px;align-items:center;padding:0;text-decoration:underline}.report-form{display:grid;gap:8px;justify-items:start;width:min(320px,75vw)}.report-form button{font-size:16px!important;padding:8px 18px!important}textarea::placeholder{color:inherit;opacity:.8}textarea{width:100%;min-height:88px;padding:10px;font:inherit;color:var(--ink);background:var(--sheet);border:1px solid}.foot button{background:var(--sheet);color:var(--ink)}

[data-frame=plain]{--rim:1px;--under:2px solid var(--word)}[data-frame=plain] .wrap::before{background:var(--hair)}

[data-frame=scallop]{--round:99px;--rule:2px dotted color-mix(in srgb,var(--accent) 45%,transparent);--rim:14px;--hair:color-mix(in srgb,var(--accent) 50%,var(--sheet))}
[data-trim][data-frame=scallop]{--mark:${art('bow')};${bits('cupcake','strawberry','lollipop','ice-cream','cherries')}}
[data-frame=scallop] .wrap::before{background:var(--accent);mask:radial-gradient(closest-side,#000 97%,#0000) 0 0/28px 28px round,linear-gradient(#000 0 0) 50%/calc(100% - 28px) calc(100% - 28px) no-repeat}
[data-frame=scallop] .deco{left:26px;bottom:calc(100% + 8px);border-radius:16px 16px 0 0}
[data-trim][data-frame=scallop] .wrap::after{content:"";right:52px;bottom:calc(100% + 6px);width:62px;height:64px;background:${art('teddy')} 50% 100%/contain no-repeat}
[data-trim][data-frame=scallop] .top::before{content:"";align-self:stretch;height:62px;margin:-18px -14px 0;background:${art('garland')} 50% 0/266px auto round}
[data-frame=scallop] .menu{padding:9px 12px;gap:9px;background:var(--hair)}[data-frame=scallop] :is(.menu>a,.more>summary){border-radius:99px}
[data-frame=scallop] .portrait img{border-radius:18px;border:4px solid var(--accent)}[data-trim][data-frame=scallop] .portrait::after{content:"";position:absolute;top:-22px;left:-16px;width:64px;height:56px;rotate:-18deg;background:var(--lo);mask:${art('bow')} 50%/contain no-repeat}
[data-layout=window][data-frame=scallop] .piece{border-radius:14px}[data-layout=window][data-frame=scallop] :is(.piece,.fold>summary)>h2{border-radius:11px 11px 0 0}[data-trim][data-frame=scallop] h1{text-shadow:0 .045em 0 var(--sheet),0 .09em 0 var(--pc)}

[data-frame=window]{--rule:1px dotted var(--ink);--rim:5px;--up:inset 2px 2px 0 color-mix(in srgb,var(--sheet),#fff 75%),inset -2px -2px 0 color-mix(in srgb,var(--sheet),#000 42%);--down:inset 2px 2px 0 color-mix(in srgb,var(--sheet),#000 42%),inset -2px -2px 0 color-mix(in srgb,var(--sheet),#fff 75%)}
[data-trim][data-frame=window]{--mark:linear-gradient(#000 0 0);${bits('floppy','joystick','telephone','cd','monitor')}}
[data-frame=window] .wrap::before{background:var(--sheet);outline:1px solid var(--ink);box-shadow:var(--up),12px 12px 0 rgb(0 0 0/.3)}
[data-frame=window] .deco{position:relative;grid-column:1/-1;order:-3;padding:7px 96px 7px 62px;background:${art('window-buttons')} calc(100% - 8px) 50%/75px 21px no-repeat,${art('computer')} 24px 50%/28px no-repeat,var(--accent)}
[data-frame=window] .menu{padding:4px;gap:4px;background:var(--sheet)}[data-frame=window] :is(.menu>a,.more>summary,.button){box-shadow:var(--up);color:var(--ink);background:var(--sheet);border-radius:0}[data-frame=window] :is(.menu>a[aria-current],.here>summary,.menu>a:hover,.more>summary:hover,.button:hover){box-shadow:var(--down);text-decoration:underline;text-underline-offset:5px}
[data-frame=window] .portrait img{padding:4px;box-shadow:var(--down)}[data-frame=window] .foot{background:var(--sheet);color:var(--ink);box-shadow:var(--down)}
[data-frame=window] .track i{border-radius:0;width:18px;left:calc(var(--v)*10% - 9px);background:var(--sheet);box-shadow:var(--up),0 0 0 1px var(--ink)}[data-frame=window] .track i::before{content:none}[data-frame=window] .track::before{border-radius:0;box-shadow:var(--down);border:0}[data-frame=window] button{background:var(--sheet);color:var(--ink);border-radius:0;box-shadow:var(--up),0 0 0 1px var(--ink)}

[data-frame=taped]{--rule:2px dashed var(--line);--under:2px dashed var(--pc);--rim:16px;--tape:color-mix(in srgb,var(--pc) 72%,transparent)}
[data-trim][data-frame=taped]{--mark:${art('flower')};${bits('daisy','butterfly','blossom','pencil','ladybug')};--perch:${art('duck')}}
[data-frame=taped] .wrap::before{background:var(--sheet);clip-path:${worn(5, 40)}}[data-frame=taped] .wrap{filter:drop-shadow(0 5px 7px rgb(50 30 10/.35))}
[data-frame=taped] .wrap::after,[data-frame=taped] .deco{content:"";z-index:1;top:-30px;left:12%;width:min(130px,28%);height:34px;background:${art('tape-stripes')} 0 0/16px,var(--tape);clip-path:polygon(0 0,3% 20%,0 40%,3% 60%,0 80%,3% 100%,97% 100%,100% 80%,97% 60%,100% 40%,97% 20%,100% 0);rotate:-4deg}
[data-frame=taped] .deco{left:auto;right:12%;rotate:5deg;background:${art('polka-dots')} 0 0/15px,color-mix(in srgb,var(--accent) 70%,transparent)}
[data-frame=taped] .portrait img{border:10px solid #fff;border-bottom-width:34px;box-shadow:0 2px 7px rgb(0 0 0/.4);rotate:-1.5deg}[data-frame=taped] .portrait{padding:20px}[data-trim][data-frame=taped] .portrait::before{content:"";position:absolute;z-index:1;top:-4px;left:calc(50% - 17px);width:34px;height:50px;background:${art('pin')} 50%/contain no-repeat}

[data-frame=goldline]{--rule:1px solid color-mix(in srgb,var(--accent) 45%,transparent);--under:var(--rule);--hair:color-mix(in srgb,var(--accent) 50%,var(--sheet));--rim:13px;--back:repeating-conic-gradient(from -2deg at 50% 62%,color-mix(in srgb,var(--accent) 60%,var(--sheet)) 0 1.2deg,#0000 0 10deg),radial-gradient(circle at 50% 62%,color-mix(in srgb,var(--pc) 45%,var(--sheet)),var(--sheet) 60%)}
[data-trim][data-frame=goldline]{--mark:${art('star')};${bits('gold-star','moon','sandglass','saturn','owl')}}
[data-frame=goldline] .wrap::before{background:var(--sheet);border:1px solid var(--accent);box-shadow:inset 0 0 0 5px var(--sheet),inset 0 0 0 6px var(--accent),0 0 60px color-mix(in srgb,var(--pc) 40%,transparent)}
[data-frame=goldline] .wrap::after{content:"";inset:-22px;background:var(--accent);mask:${['0 0', '100% 0', '0 100%', '100% 100%'].map(at => `${art('star')} ${at}/32px no-repeat`).join()}}
[data-frame=goldline] .portrait img{border:1px solid var(--accent);padding:6px;border-radius:99px 99px 0 0;background:var(--sheet)}
[data-trim][data-frame=goldline] .who::after{content:"";display:block;width:min(270px,100%);height:30px;margin:16px auto 0;background:${art('moon-phases')} 50%/contain no-repeat}

[data-frame=stitch]{--rule:2px dashed var(--pc);--under:3px double var(--pc);--hair:var(--pc);--gap:2px;--rim:20px;--x:${art('cross')}}
[data-trim][data-frame=stitch]{--mark:${art('flower')};${bits('teapot','yarn','mushroom','pie','acorn')};--perch:${art('teapot')}}
[data-frame=stitch] .wrap::before{background:var(--sheet);border-radius:4px;box-shadow:0 0 0 2px var(--pc),12px 12px 0 color-mix(in srgb,var(--accent) 80%,var(--paper))}
[data-frame=stitch] .wrap::after{content:"";inset:-16px;background:var(--accent);mask:var(--x) 0 0/13px 13px round no-repeat,var(--x) 0 100%/13px 13px round no-repeat,var(--x) 0 0/13px 13px no-repeat round,var(--x) 100% 0/13px 13px no-repeat round}
[data-trim][data-frame=stitch] .deco{right:50px;bottom:calc(100% + 18px);width:112px;height:60px;background:${art('cat')} 50% 100%/contain no-repeat}
[data-trim][data-frame=stitch] .who::after{content:"";display:block;height:44px;margin-top:16px;background:var(--accent);mask:${art('sprigs')} 0 0/96px 44px round no-repeat}

[data-frame=gilt]{--rule:1px solid color-mix(in srgb,var(--accent) 50%,transparent);--under:var(--rule);--hair:color-mix(in srgb,var(--accent) 55%,var(--sheet));--rim:20px;--gold:linear-gradient(135deg,var(--hi),var(--accent) 18%,var(--lo) 38%,var(--accent) 52%,var(--hi) 64%,var(--accent) 78%,var(--lo));--back:radial-gradient(ellipse at 50% 70%,color-mix(in srgb,var(--accent) 45%,var(--pc)),var(--pc) 55%,var(--sheet))}
[data-trim][data-frame=gilt]{--mark:${art('fleur-de-lys')};${bits('sandglass','rose','lamp','gramophone','candle')}}
[data-frame=gilt] .wrap::before{border:20px solid;border-image:var(--gold) 20;box-shadow:0 0 0 1px #0008,0 16px 34px rgb(0 0 0/.6)}
[data-frame=gilt] .drawn::after{content:"";position:absolute;inset:0;--v:color-mix(in srgb,var(--pc),#c0203c 45%);background:repeating-linear-gradient(90deg,var(--v),color-mix(in srgb,var(--v),#000 35%) 9px,color-mix(in srgb,var(--v),#fff 14%) 17px,var(--v) 24px);mask:${art('swag')} 0 0/25% 74px round no-repeat,${art('curtain-left')} 0 0/auto 100% no-repeat,${art('curtain-right')} 100% 0/auto 100% no-repeat}
[data-frame=gilt] .portrait{padding:12px;border-radius:50%;background:var(--gold);box-shadow:0 0 0 2px var(--lo),0 6px 14px rgb(0 0 0/.5)}[data-frame=gilt] .portrait img{border-radius:50%}
[data-trim][data-frame=gilt] h1{text-shadow:0 2px 0 rgb(0 0 0/.45)}

[data-frame=parchment]{--rule:1px solid color-mix(in srgb,var(--accent) 40%,transparent);--under:3px double color-mix(in srgb,var(--accent) 60%,transparent);--hair:color-mix(in srgb,var(--accent) 45%,var(--sheet));--rim:18px;--back:linear-gradient(#0000 calc(100% - 12px),#2a170a 0),linear-gradient(#1a0f07cc,#1a0f0788),${art('wood')} 0 0/460px}
[data-trim][data-frame=parchment]{--mark:${art('aldine')};${bits('feather','owl','key','toadstool','potion')};--set:${art('old-book')} 70% 100%/auto var(--art) no-repeat}
[data-frame=parchment] .wrap{filter:drop-shadow(0 7px 9px rgb(0 0 0/.5))}[data-frame=parchment] .wrap::before{background:var(--lines),var(--sheet);clip-path:${worn(10, 46)};box-shadow:inset 0 0 30px color-mix(in srgb,var(--accent),#8a5a10 50%)}
[data-trim][data-frame=parchment] .piece:not(:has(h2))[data-kind=note] .profile-prose:first-child::first-letter{float:left;font:700 52px/.85 ${OLD};padding:4px 8px 0 0;color:var(--word)}
[data-frame=parchment] .portrait{padding:10px;background:${art('wood')} 0 0/300px;box-shadow:0 0 0 2px #D9A93F,0 0 0 4px var(--lo)}
[data-trim][data-frame=parchment] .deco{z-index:1;top:-26px;right:40px;width:70px;height:76px;background:${art('ribbon')} 50%/contain no-repeat}
[data-trim][data-frame=parchment] .top::after{content:"";position:absolute;inset:10px;pointer-events:none;background:color-mix(in srgb,var(--accent) 60%,var(--sheet));mask:${art('vine-4')} 100% 100%/92px no-repeat,${art('vine-2')} 100% 0/92px no-repeat}

[data-frame=panel]{--rule:1px solid color-mix(in srgb,var(--accent) 30%,transparent);--hair:color-mix(in srgb,var(--accent) 45%,var(--sheet));--rim:12px;--back:${art('stars')} 0 0/260px,linear-gradient(color-mix(in srgb,var(--paper),#000 45%),color-mix(in srgb,var(--accent) 30%,var(--sheet)))}
[data-trim][data-frame=panel]{--mark:${art('star')};${bits('satellite-dish','satellite','leds','saturn','joystick')};--set:${art('rocket')} 64% 60%/auto calc(var(--art)*1.5) no-repeat}
[data-frame=panel] .wrap{filter:drop-shadow(0 0 12px color-mix(in srgb,var(--accent) 45%,transparent))}[data-frame=panel] .wrap::before{background:var(--lines),linear-gradient(90deg,var(--accent),#0000) 24px 5px/140px 3px no-repeat,linear-gradient(var(--sheet) 0 0) 50%/calc(100% - 4px) calc(100% - 4px) no-repeat,var(--accent);clip-path:${CUT}}
[data-frame=panel] .portrait{padding:7px;background:linear-gradient(var(--accent) 0 0) 0 0/28px 3px,linear-gradient(var(--accent) 0 0) 0 0/3px 28px,linear-gradient(var(--accent) 0 0) 100% 100%/28px 3px,linear-gradient(var(--accent) 0 0) 100% 100%/3px 28px,var(--sheet);background-repeat:no-repeat}
[data-frame=panel] .track i{border-radius:0;rotate:45deg;scale:.72}[data-frame=panel] .track i::before{content:none}

[data-frame=callingcard]{--under:3px double var(--line);--rim:14px}
[data-trim][data-frame=callingcard]{--mark:${art('aldine')};${bits('teacup','rosebud','top-hat','sandglass','stamp')};--perch:${art('rose')}}
[data-frame=callingcard] .wrap::before{background:var(--sheet);border:1px solid var(--accent);outline:4px double var(--accent);outline-offset:-9px;box-shadow:0 10px 24px rgb(0 0 0/.22)}
[data-trim][data-frame=callingcard] .wrap::after{content:"";right:46px;bottom:calc(100% + 13px);width:62px;height:72px;background:${art('gramophone')} 50% 100%/contain no-repeat}
[data-frame=callingcard] .who{padding:28px 24px}[data-trim][data-frame=callingcard] .deco{z-index:1;top:-38px;left:calc(50% - 46px);width:92px;height:60px;background:var(--accent);mask:${art('bow')} 50%/contain no-repeat}
[data-frame=callingcard] .portrait{padding:22px}[data-frame=callingcard] .portrait img{border-radius:50%;padding:6px;border:2px solid var(--accent)}
[data-trim][data-frame=callingcard] .who::after{content:"";position:absolute;inset:8px;pointer-events:none;background:var(--word);opacity:.75;mask:${corners('vine', 64)}}

[data-frame=folder]{--under:2px solid var(--word);--rim:14px;--card:color-mix(in srgb,var(--sheet),#8a6a2a 34%)}
[data-trim][data-frame=folder]{--mark:${art('pointing-hand')};${bits('magnifier','hat','key','ink-stamp','desk-lamp')};--perch:${art('magnifier')}}
[data-frame=folder] .wrap::before{background:var(--card);border-radius:0 10px 6px 6px;box-shadow:0 8px 18px rgb(0 0 0/.5)}
[data-frame=folder] .deco{left:-14px;bottom:calc(100% + 13px);background:var(--sheet);color:var(--word);border-radius:10px 10px 0 0;clip-path:polygon(0 0,calc(100% - 26px) 0,100% 100%,0 100%)}
[data-frame=folder] .portrait{padding:20px}[data-frame=folder] .portrait img{border:9px solid #fff;box-shadow:0 2px 5px rgb(0 0 0/.4);rotate:-1deg}[data-trim][data-frame=folder] .portrait::before{content:"";position:absolute;z-index:1;top:-10px;left:44px;width:28px;height:68px;background:${art('paperclip')} 50%/contain no-repeat}

/* Filled title bars, and the name on the tab. */
[data-layout=window] .wrap{--gap:12px;padding:0 12px 12px;background:var(--sheet)}[data-layout=window] .wrap::before{--lines:none}[data-layout=window] .piece{border:2px solid var(--hair);padding:16px}[data-layout=window] :is(.piece,.fold>summary)>h2{margin:-16px -16px 14px;padding:9px 14px;border:0;background:var(--accent);color:var(--on-accent)}[data-layout=window] :is(.menu,.family,.banner,.foot),[data-layout=window][data-frame=window] .deco{margin-inline:-12px}[data-layout=window] nav{order:-2}[data-layout=window] .banner{order:-1}[data-layout=window] .foot{margin-bottom:-12px}
:is([data-frame=scallop],[data-frame=window],[data-frame=folder]) .deco span{display:block;max-width:min(300px,56vw);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font:var(--caps);letter-spacing:.06em}
[data-frame=scallop] .deco span{max-width:min(300px,44vw)}[data-frame=scallop] .deco{padding:9px 22px 7px;background:var(--accent);color:var(--on-accent)}[data-frame=folder] .deco{padding:8px 44px 6px 38px}[data-frame=window] .deco{color:var(--on-accent)}
[data-layout=window] .fold:not([open])>summary>h2{margin-bottom:-16px}
/* Filled title tags; a note's words run on from its tag. */
:is([data-frame=gilt],[data-frame=goldline],[data-frame=panel]):not([data-layout=window]) :is(.piece,.fold>summary)>h2{align-self:flex-start;width:fit-content;padding:4px 12px;border:0;background:var(--accent);color:var(--on-accent)}

/* The front door: one small box. */
[data-layout=door]{--set:none!important;grid-template-columns:minmax(0,440px)}[data-layout=door] .wrap{gap:0;background:var(--sheet)}.enter{padding:0 var(--pad) 30px;display:grid;place-items:center;background:var(--sheet)}.enter .button{min-width:min(220px,100%);height:auto;padding-inline:30px;letter-spacing:.08em}[data-layout=door] .banner{height:clamp(190px,44vw,250px)}[data-layout=door] .portrait{max-width:280px}

@media(max-width:759px){body{--set:none!important}[data-inner] :is(.banner,.portrait){display:none}}
@media(min-width:760px){[data-layout=banner]:is([data-frame=parchment],[data-frame=panel]){--at:42%}.half{grid-column:span 3}.menu>*{flex:1 1 0;min-width:120px}.more{position:relative}body{--art:128px;padding-inline:calc(var(--rim) + 36px)}
[data-layout=side] .top:has(.portrait){display:contents}[data-layout=side] .portrait{grid-column:1/3;grid-row:span var(--beside)}[data-layout=side] :is(.portrait+.who,.top:has(.portrait)~nav),.lead{grid-column:3/-1}[data-layout=side] .who{padding:30px var(--pad);background:var(--sheet)}[data-layout=side] .portrait+.who{text-align:left}[data-trim][data-layout=side]:is([data-frame=taped],[data-frame=folder],[data-frame=parchment]) .who{padding-right:112px}[data-frame=callingcard] .who{padding:36px 38px}
[data-trim][data-layout=side][data-frame=taped] .who::after{content:"";position:absolute;right:16px;bottom:10px;width:84px;height:60px;background:${art('rainbow')} 50%/contain no-repeat}
[data-trim][data-layout=side][data-frame=folder] .who::after{content:"";position:absolute;right:22px;top:16px;width:78px;height:96px;background:var(--accent);opacity:.5;rotate:9deg;mask:${art('fingerprint')} 50%/contain no-repeat}
[data-layout=side] .portrait{display:flex;flex-direction:column;background:color-mix(in srgb,var(--accent) 14%,var(--sheet))}[data-layout=side] .portrait img{flex:1 1 380px;min-height:0;max-height:clamp(560px,(690px - 100%)*999,100%)}
[data-layout=side][data-frame=parchment] .portrait{background:${art('wood')} 0 0/300px;box-shadow:none}
[data-layout=side] .portrait::after{content:"";flex:1 1 0;background:var(--perch) 50% 100%/auto clamp(0px,(100% - 119px)*999,110px) no-repeat}
[data-layout=window] .top:has(~main .lead){grid-column:1/4;grid-row:span var(--beside);justify-content:center}[data-layout=window] .lead{grid-column:4/-1}[data-layout=window] .lead::after{background-position:50%;background-size:auto clamp(0px,(100% - 95px)*999,max(80px,min(60%,250px)))}
[data-layout=banner]:is([data-frame=parchment],[data-frame=panel]) .top{flex-direction:row;align-items:flex-start;gap:26px;padding-inline:36px;text-align:left}
.stickers i{font-size:44px;top:-32px;left:-24px}.stickers i:nth-child(2){right:-24px}.stickers i:nth-child(3){bottom:-30px;right:-22px}.stickers i:nth-child(4){bottom:-30px;left:-22px}}
@media(min-width:900px){.stickers i:nth-child(n+5){display:block}.stickers i:nth-child(5){top:220px;left:-36px;rotate:8deg}.stickers i:nth-child(6){top:260px;left:auto;right:-36px;rotate:-10deg}.stickers i:nth-child(7){top:460px;left:-36px;rotate:-9deg}.stickers i:nth-child(8){top:500px;left:auto;right:-36px;rotate:10deg}}
@media(prefers-reduced-motion:no-preference){.public-card-inner{transition:transform .6s}:is(.menu>a,.more>summary){transition:background .15s,color .15s}}
@media(prefers-reduced-motion:reduce){.badges [data-style=spark]::before,.badges [data-style=spark]::after{animation:none}}
`
