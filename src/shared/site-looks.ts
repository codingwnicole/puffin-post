import type { SITE_FRAMES, SITE_LETTERING, SITE_PATTERNS, SiteLook } from './character-site'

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
  scrapbook: look('#D9C3A0', '#FFFDF6', '#3B2F25', '#A63F27', '#5D7F8C', 'none', 'taped', 'caveat'),
  computer: look('#4FA3A3', '#ECECEC', '#141414', '#1B2A8A', '#3D9090', 'checks', 'window', 'pixelify-sans'),
  starlight: look('#14152B', '#20223F', '#F1EEFF', '#F3D27A', '#9C8CF0', 'stars', 'goldline', 'macondo'),
  cottage: look('#E4EBD3', '#FFFEF6', '#2F3B25', '#A6403A', '#C3D0A8', 'dots', 'stitch', 'emilys-candy'),
  velvet: look('#2A0A12', '#3B111C', '#F7E6DC', '#D9A441', '#4A1522', 'diamonds', 'gilt', 'almendra'),
  spellbook: look('#4A3B28', '#F3E6C4', '#33241A', '#7A2E1D', '#5C4A33', 'none', 'parchment', 'uncial-antiqua'),
  starship: look('#0A1420', '#122336', '#DDF3FF', '#5FD4E8', '#1B3A52', 'grid', 'panel', 'orbitron'),
  parlour: look('#B9C7C0', '#FBF6EA', '#2B2A33', '#7B3B54', '#A6B7AF', 'stripes', 'callingcard', 'im-fell-english'),
  casefile: look('#3A3D3B', '#F2EBDA', '#23211E', '#8C2A22', '#4A4E4B', 'none', 'folder', 'cutive-mono'),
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

const svg = (box: string, body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${box}'>${body}</svg>`)}")`
const HEART = "<path d='M12 21C5 15 2 12 2 8a5 5 0 0 1 10-2 5 5 0 0 1 10 2c0 4-3 7-10 13z'/>"
const STAR = "<path d='M12 0c1 8 4 11 12 12-8 1-11 4-12 12-1-8-4-11-12-12 8-1 11-4 12-12z'/>"
const at = (x: number, y: number, size: number, shape: string) => `<g transform='translate(${x} ${y}) scale(${size / 24})'>${shape}</g>`
/** Torn or worn edges: a polygon that wanders a few pixels in from each side, so it holds at any size. */
function worn(depth: number, steps: number): string {
  const wander = (n: number) => (Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1 * depth).toFixed(1)
  const along = Array.from({ length: steps }, (_, n) => n / steps * 100)
  return `polygon(${[
    ...along.map((p, n) => `${p}% ${wander(n)}px`), ...along.map((p, n) => `calc(100% - ${wander(n + 50)}px) ${p}%`),
    ...along.map((p, n) => `${100 - p}% calc(100% - ${wander(n + 90)}px)`), ...along.map((p, n) => `${wander(n + 140)}px ${100 - p}%`),
  ].join(',')})`
}
const GRAIN = svg('240 240', "<filter id='g'><feTurbulence type='fractalNoise' baseFrequency='.7 .5' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .6 -.25'/></filter><rect width='240' height='240' filter='url(#g)'/>") + ' 0 0/240px'
const DOODLES = svg('300 300', "<g fill='none' stroke='#fff' stroke-opacity='.62' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'><path d='M42 30l6 15 16 1-12 10 4 16-14-9-14 9 4-16-12-10 16-1zM210 52c-14-12-22-18-22-27a10 10 0 0 1 21-3 10 10 0 0 1 21 3c0 9-7 16-20 27zM118 130c8-10 24-2 18 10s-28 8-28-8 22-26 38-16M244 160q14-16 28 0t28 0M20 176q14-16 28 0t28 0M96 246l40-16M124 224l14 5-8 13M226 232v26M213 245h26M217 236l18 18M235 236l-18 18'/></g><g fill='#fff' fill-opacity='.62'><circle cx='104' cy='70' r='2.5'/><circle cx='114' cy='78' r='2'/><circle cx='180' cy='206' r='2.5'/><circle cx='30' cy='262' r='2.5'/><circle cx='266' cy='92' r='2'/></g>")
const CUT = 'polygon(16px 0,100% 0,100% calc(100% - 16px),calc(100% - 16px) 100%,0 100%,0 16px)'

/** The one stylesheet. Looks reach it only as custom properties plus `data-frame` and `data-pattern` on the body. */
export const SITE_CSS = String.raw`
*{box-sizing:border-box;margin:0}
body{--hi:color-mix(in srgb,var(--accent),#fff 55%);--lo:color-mix(in srgb,var(--accent),#000 40%);--line:color-mix(in srgb,var(--ink) 28%,transparent);--rule:1px solid var(--line);--pad:26px;--mark:"\2022";--face:50%;--grain:${GRAIN};--shade:0 2px 3px rgb(0 0 0/.18);
min-height:100vh;position:relative;isolation:isolate;background:var(--fill);background-color:var(--paper);color:var(--ink);font:17px/1.6 var(--body);overflow-wrap:anywhere;-webkit-text-size-adjust:100%}
ul,ol{list-style:none;padding:0}a{color:var(--word)}img{max-width:100%}h1,h2,h3{font-weight:400;line-height:1.1;text-wrap:balance}
:focus-visible{outline:3px solid currentColor;outline-offset:2px}.menu a:focus-visible,.letter summary:focus-visible{outline-offset:-7px}button:focus-visible{outline-color:var(--ink)}
.hide{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

body::before,body::after{position:absolute;inset:0;z-index:-1;pointer-events:none}body::before,:is([data-frame=taped],[data-frame=parchment],[data-frame=folder])::after{content:""}
[data-pattern=gingham]::before{--g:color-mix(in srgb,var(--pc) 62%,transparent);background:linear-gradient(90deg,var(--g) 50%,#0000 0) 0 0/44px 44px,linear-gradient(var(--g) 50%,#0000 0) 0 0/44px 44px}
[data-pattern=dots]::before{background:radial-gradient(var(--pc) 4.5px,#0000 5px) 0 0/32px 32px,radial-gradient(var(--pc) 4.5px,#0000 5px) 16px 16px/32px 32px}
[data-pattern=stars]::before{background:var(--pc);mask:${svg('240 240', at(20, 24, 22, STAR) + at(150, 60, 12, STAR) + at(86, 128, 16, STAR) + at(196, 168, 24, STAR) + at(30, 200, 10, STAR) + "<circle cx='110' cy='40' r='1.6'/><circle cx='60' cy='92' r='1.3'/><circle cx='214' cy='110' r='1.8'/><circle cx='140' cy='206' r='1.5'/><circle cx='168' cy='130' r='1.2'/><circle cx='12' cy='150' r='1.6'/>")} 0 0/240px}
[data-pattern=hearts]::before{background:var(--pc);mask:${svg('72 72', at(6, 6, 20, HEART) + at(42, 42, 20, HEART))} 0 0/72px}
[data-pattern=checks]::before{background:repeating-conic-gradient(var(--pc) 0 25%,#0000 0 50%) 0 0/48px 48px}
[data-pattern=stripes]::before{background:repeating-linear-gradient(90deg,var(--pc) 0 26px,#0000 0 32px,var(--pc) 0 34px,#0000 0 58px,var(--pc) 0 60px,#0000 0 66px)}
[data-pattern=diamonds]::before{background:radial-gradient(circle,color-mix(in srgb,var(--pc),#fff 22%) 3px,#0000 4px) 0 0/56px 84px,linear-gradient(56.3deg,#0000 49%,var(--pc) 49% 51%,#0000 51%) 28px 42px/56px 84px,linear-gradient(-56.3deg,#0000 49%,var(--pc) 49% 51%,#0000 51%) 28px 42px/56px 84px}
[data-pattern=grid]::before{background:linear-gradient(90deg,var(--pc) 2px,#0000 0) 0 0/160px 160px,linear-gradient(var(--pc) 2px,#0000 0) 0 0/160px 160px,linear-gradient(90deg,var(--pc) 1px,#0000 0) 0 0/32px 32px,linear-gradient(var(--pc) 1px,#0000 0) 0 0/32px 32px}

.wrap{width:min(1000px,100%);margin:auto;padding:44px 20px 40px;display:grid;grid-template-columns:minmax(0,1fr);gap:28px}
main{display:grid;grid-template-columns:minmax(0,1fr);gap:28px}
.sheet{position:relative;isolation:isolate;padding:var(--pad);min-width:0}
.sheet::before,.sheet::after{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none}
.sheet::before{background:var(--sheet)}
h1{font-family:var(--display);font-size:calc(clamp(2.5rem,9.5vw,4.6rem)*var(--ds));color:var(--word)}
.piece>h2{font-family:var(--display);font-size:max(21px,calc(1.65rem*var(--ds)));color:var(--word);margin-bottom:16px}
h3,.in h2{font:700 18px/1.3 var(--body)}.in>h2{font-size:22px}
.tagline{font-size:19px;margin-top:10px}
.top{padding:38px 30px}.top .in{display:flex;flex-direction:column;align-items:center;gap:18px;text-align:center}.top .who{min-width:0;max-width:100%}
.portrait{flex:none;display:block;width:150px;height:150px}.portrait img{display:block;width:100%;height:100%;object-fit:cover;border-radius:var(--face)}
.stickers i{position:absolute;z-index:2;font:normal 38px/1 "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif;filter:drop-shadow(1.5px 0 0 #fff) drop-shadow(-1.5px 0 0 #fff) drop-shadow(0 1.5px 0 #fff) drop-shadow(0 -1.5px 0 #fff) drop-shadow(0 2px 1px rgb(0 0 0/.35));rotate:-12deg;top:-20px;left:-10px}
.stickers i:nth-child(2){left:auto;right:-10px;rotate:14deg}.stickers i:nth-child(3){top:auto;bottom:-18px;left:auto;right:-8px;rotate:-8deg}.stickers i:nth-child(4){top:auto;bottom:-18px;left:-8px;rotate:10deg}
.stickers i:nth-child(n+5){display:none}
.menu{display:flex;flex-wrap:wrap;justify-content:center;gap:12px}
.menu a{display:grid;place-items:center;min-height:46px;padding:6px 18px;font:400 max(20px,calc(1.3rem*var(--ds)))/1.1 var(--display);text-decoration:none;background:var(--sheet);color:var(--word)}
.menu a[aria-current]{background:var(--accent);color:var(--on-accent)}
.foot{font-size:16px;padding:16px var(--pad)}

.profile-prose+.profile-prose{margin-top:12px}
.facts,.detail-grid{display:grid;grid-template-columns:minmax(min-content,2fr) 3fr;column-gap:14px}.facts>div,.detail-item{grid-column:1/-1;display:grid;grid-template-columns:subgrid;gap:4px 14px;padding:8px 0;border-bottom:var(--rule)}.facts>div:last-child,.detail-item:last-child{border:0}
dt,.detail-label{color:var(--word);font-weight:700}dt,.detail-item>.detail-label{overflow-wrap:break-word;min-width:90px;max-width:min(40vw,12em)}dd{margin:0}
.moments{display:grid;gap:20px;margin-left:9px;border-left:var(--rule);border-left-width:2px;padding-left:24px}
.moments li{position:relative}.moments li::before{content:var(--mark)/"";position:absolute;left:-37px;top:-1px;width:24px;text-align:center;color:var(--word);background:var(--sheet);font-size:20px;line-height:28px}
.moments .when{display:block;font-weight:700;color:var(--word)}

.badges{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.badges li{display:grid;place-items:center;min-width:88px;min-height:34px;padding:4px 12px;font:700 16px/1.2 var(--body);text-align:center;position:relative}
.badges [data-style=candy]{--b:#FFD3E4;background:var(--b);color:#4A1530;border:3px dotted #fff;outline:2px solid color-mix(in srgb,var(--b),#7a0a45 35%);border-radius:3px;box-shadow:0 3px 0 2px color-mix(in srgb,var(--b),#7a0a45 45%)}
.badges [data-style=candy]:nth-child(4n+2){--b:#CDEFDC}.badges [data-style=candy]:nth-child(4n+3){--b:#FFF0B3}.badges [data-style=candy]:nth-child(4n+4){--b:#DCD3FF}
.badges [data-style=ink]{border:3px double var(--word);color:var(--word);border-radius:6px;rotate:-1.6deg;letter-spacing:.04em}.badges [data-style=ink]:nth-child(even){rotate:1.2deg;border-style:solid;border-width:2px;outline:1px solid var(--word);outline-offset:2px;border-radius:0}
.badges [data-style=spark]{background:#231942;color:#FFF6D6;border:1px solid #FFE08A;border-radius:99px;padding-inline:26px;overflow:hidden;box-shadow:0 0 0 3px #231942}
.badges [data-style=spark]::before,.badges [data-style=spark]::after{content:"\2726"/"";position:absolute;left:8px;color:#FFE08A;animation:spark 2.8s ease-in-out infinite}.badges [data-style=spark]::after{left:auto;right:8px;animation-delay:1.4s}
@keyframes spark{50%{opacity:.25;scale:.6}}
.badges [data-style=crest]{background:var(--accent);color:var(--on-accent);padding:7px 26px;clip-path:polygon(0 0,100% 0,calc(100% - 13px) 50%,100% 100%,0 100%,13px 50%)}
.badges [data-style=plate]{background:radial-gradient(circle,#6d757c 2.5px,#0000 3px) 0 50%/14px 14px no-repeat,radial-gradient(circle,#6d757c 2.5px,#0000 3px) 100% 50%/14px 14px no-repeat,linear-gradient(#F1F4F6,#C3CAD0 48%,#DDE2E6 52%,#B9C1C8);color:#1A1F24;border:1px solid #7d868d;border-radius:4px;padding-inline:20px;box-shadow:inset 0 1px 0 #fff,0 2px 3px rgb(0 0 0/.3)}

.sliders{display:grid;gap:20px}.ends{display:flex;justify-content:space-between;gap:16px;font-weight:700}.ends span+span{text-align:right}
.track{display:block;position:relative;height:28px;margin:2px 14px 0}.track::before{content:"";position:absolute;inset:10px -14px;border-radius:9px;background:repeating-linear-gradient(90deg,var(--line) 0 2px,#0000 0 calc((100% - 2px)/10)),color-mix(in srgb,var(--accent) 22%,var(--sheet));border:1px solid var(--line)}
.track i{position:absolute;left:calc(var(--v)*10% - 15px);top:-2px;width:30px;height:30px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 3px var(--sheet),0 0 0 4px var(--line)}.track i::before{content:var(--mark)/"";display:grid;place-items:center;height:100%;color:var(--on-accent);font:normal 17px/1 sans-serif}

.people{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:20px}
.people li{display:grid;grid-template-columns:84px minmax(0,1fr);gap:14px;align-items:start}.people img,.initial{width:84px;height:84px;object-fit:cover;border-radius:var(--face);border:3px solid var(--accent)}
.initial{display:grid;place-items:center;background:var(--accent);color:var(--on-accent);font:400 42px/1 var(--display)}
.people a{display:inline-flex;align-items:center;min-height:44px}.people :has(>a){margin-top:-8px}.role{display:block;font-style:italic;margin-bottom:4px}
.snapshots{display:flex;flex-wrap:wrap;justify-content:center;gap:24px;align-items:flex-start}.snapshots li{flex:1 1 180px;max-width:270px}
.snapshots figure{background:#fff;color:#2B2420;padding:12px 12px 14px;box-shadow:0 1px 2px rgb(0 0 0/.3),0 6px 14px rgb(0 0 0/.22);rotate:-1.4deg}.snapshots li:nth-child(even) figure{rotate:1.2deg}.snapshots li:nth-child(3n) figure{rotate:-.5deg}
.snapshots img{display:block;width:100%;aspect-ratio:1;object-fit:cover}figcaption{font:400 max(20px,calc(1.2rem*var(--ds)))/1.15 var(--display);text-align:center;margin-top:12px}
.pockets{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(240px,100%),1fr));gap:22px}
.pockets li{display:grid;grid-template-columns:68px minmax(0,1fr);gap:14px;align-items:start}
.pocket{position:relative;display:block;height:78px;isolation:isolate}.pocket i{position:absolute;inset:0 0 auto;text-align:center;font:normal 38px/1.1 "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif;rotate:-7deg}
.pocket::before{content:"";position:absolute;inset:30px 0 0;z-index:1;background:var(--accent);border-radius:3px 3px 26px 26px;box-shadow:inset 0 8px 0 var(--lo)}.pocket::after{content:"";position:absolute;inset:42px 5px 5px;z-index:1;border:2px dashed var(--on-accent);opacity:.65;border-top:0;border-radius:0 0 21px 21px}

.lines{display:grid;gap:14px}.lines li{min-width:0;position:relative}.lines .from{font-weight:700}.lines .when{font-size:16px;font-style:italic}.lines .from+.when::before{content:", "}.with{display:none}
[data-carrier=phone]{width:min(400px,100%);margin:auto;border:10px solid #20202A;border-top-width:26px;border-bottom-width:30px;border-radius:34px;background:var(--sheet);position:relative;box-shadow:0 0 0 2px #6b6b7a,0 8px 18px rgb(0 0 0/.3)}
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
[data-carrier=mirror]{padding:44px 34px;border-radius:120px/90px;color:#F3EEFF;background:radial-gradient(ellipse at 30% 12%,#554B86,#2B2552 46%,#1C1838) padding-box,conic-gradient(#F6E3A8,#B08434 12%,#F0D58C 25%,#8F6724 40%,#E9CB7C 55%,#A67A2D 70%,#F6E3A8 82%,#B08434 92%,#F6E3A8) border-box;border:14px solid #0000;box-shadow:0 0 0 3px #6E5320,0 0 26px #9E8CFF99,inset 0 0 34px #A998FF66;text-align:center}[data-carrier=mirror] .lines{gap:20px}[data-carrier=mirror] .from{color:#FFE3A3}[data-carrier=mirror] p{font:italic 19px/1.55 ${OLD};text-shadow:0 0 10px #B9A8FF}
[data-carrier=comms]{padding:20px 18px;color:#C9FFE9;background:repeating-linear-gradient(#0000 0 3px,#0002 3px 4px),#06211F;border:2px solid #2C8F7E;border-radius:6px;box-shadow:inset 0 0 26px #1BC5A444,0 0 0 5px #101A1C,0 0 0 6px #3b5257;font-family:ui-monospace,Menlo,Consolas,"DejaVu Sans Mono",monospace;font-size:16px}[data-carrier=comms] .from{color:#FFD479}[data-carrier=comms] .from::before{content:"\25B8 "/""}[data-carrier=comms] [data-from=me] .from{color:#7FE8FF}[data-carrier=comms] li+li{border-top:1px dashed #2C8F7E;padding-top:14px}
[data-carrier=radio]{padding:0 16px 18px;border-radius:44px 44px 10px 10px;color:#33210F;background:repeating-linear-gradient(92deg,#0000 0 9px,#0001 9px 11px),linear-gradient(#8E5A2E,#6B3F1D);box-shadow:inset 0 2px 0 #C08A55,inset 0 0 0 5px #7A4A24,0 5px 10px rgb(0 0 0/.35)}[data-carrier=radio]::before{content:"";display:block;height:104px;margin:0 20px 14px;background:radial-gradient(circle at 50% 74px,#2b1a0c 9px,#D9B06A 10px 15px,#0000 16px) 0 0/54px 100% no-repeat,radial-gradient(circle at 50% 74px,#2b1a0c 9px,#D9B06A 10px 15px,#0000 16px) 100% 0/54px 100% no-repeat,linear-gradient(90deg,#0000 58%,#B3261E 58% 60%,#0000 0) 50% 66px/calc(100% - 130px) 26px no-repeat,repeating-linear-gradient(90deg,#5b3a12 0 1px,#0000 1px 12px) 50% 82px/calc(100% - 130px) 10px no-repeat,linear-gradient(#FFE9A8,#FFE9A8) 50% 66px/calc(100% - 130px) 26px no-repeat,repeating-linear-gradient(90deg,#3d2410 0 4px,#C99B5B 4px 8px) 50% 20px/calc(100% - 60px) 34px no-repeat}
[data-carrier=radio] .lines{background:#FFF4D6;border-radius:6px;padding:18px;box-shadow:inset 0 2px 6px rgb(0 0 0/.3)}[data-carrier=radio] li+li{border-top:1px solid #C9A56B;padding-top:14px}[data-carrier=radio] .from{color:#8A2A12}

.letter{max-width:520px;margin:auto}summary{position:relative;display:grid;gap:6px;align-content:end;justify-items:center;text-align:center;cursor:pointer;list-style:none;min-height:180px;padding:18px 20px}summary::-webkit-details-marker{display:none}
.label{font-weight:700;font-size:18px}.cue{font-size:16px;text-decoration:underline;text-underline-offset:3px}.cue::before{content:"Open"/""}[open] .cue::before{content:"Close"/""}
.paper{padding:26px 24px;margin:0 14px}
[data-dress=envelope] summary{padding:118px 20px 54px;background:linear-gradient(to top right,#EAD7AE 49.6%,#D2B77F 50%,#0000 50.6%) 0 100%/50% 46px no-repeat,linear-gradient(to top left,#EAD7AE 49.6%,#D2B77F 50%,#0000 50.6%) 100% 100%/50% 46px no-repeat,#F8ECD2;color:#3B2A1C;border-radius:4px;box-shadow:0 3px 8px rgb(0 0 0/.32)}
[data-dress=envelope] summary::before{content:"";position:absolute;inset:0 0 auto;height:92px;background:#DFC793;clip-path:polygon(0 0,100% 0,50% 100%)}[data-dress=envelope] summary::after{content:"\2665\FE0E"/"";position:absolute;top:64px;left:calc(50% - 21px);width:42px;height:42px;border-radius:50%;display:grid;place-items:center;font:22px/1 sans-serif;background:var(--accent);color:var(--on-accent);box-shadow:0 2px 3px rgb(0 0 0/.35)}
[data-dress=envelope][open] summary::before{clip-path:polygon(50% 0,100% 100%,0 100%);background:#EAD7AE;top:-92px}[data-dress=envelope][open]{padding-top:92px}[data-dress=envelope][open] summary{padding-top:28px}[data-dress=envelope][open] summary::after{top:-64px}
[data-dress=envelope] .paper{background:repeating-linear-gradient(#0000 0 27px,#C9D6E2 27px 28px) 0 24px,#FFFDF5;color:#2D2A33;line-height:28px;box-shadow:0 3px 8px rgb(0 0 0/.25)}
[data-dress=sealed]{filter:drop-shadow(0 2px 3px rgb(0 0 0/.4))}[data-dress=sealed] summary{min-height:230px;align-content:start;padding:32px 24px 96px;color:#33261C;background:linear-gradient(#0000 calc(100% - 71px),rgb(70 40 10/.3) calc(100% - 70px),#0000 calc(100% - 58px)),#FFFAEC;clip-path:${worn(4, 18)}}[data-dress=sealed] .label{font:italic 700 21px/1.3 ${SERIF}}
[data-dress=sealed] summary::after{content:"\2766"/"";position:absolute;bottom:22px;left:calc(50% - 35px);width:70px;height:68px;display:grid;place-items:center;color:#F7C9BE;font:32px/1 serif;background:radial-gradient(circle at 50% 50%,#8E1F24 0 23px,#6E1218 24px 26px,#A32A2E 27px);border-radius:48% 52% 45% 55%/52% 46% 54% 48%;box-shadow:inset 2px 3px 4px #ffffff40,0 2px 4px rgb(0 0 0/.4)}
[data-dress=sealed] .paper{margin-top:-14px;padding:34px 30px;background:#FBF3DF;color:#33261C;font:italic 18px/1.7 ${SERIF};clip-path:${worn(4, 18)}}
[data-dress=scroll]{--roll:linear-gradient(#A98550,#F2DFB2 22%,#EBD39C 62%,#B08B52)}[data-dress=scroll] summary{min-height:92px;align-content:center;margin:0 16px;padding:18px 30px;color:#35240F;background:var(--roll);box-shadow:0 5px 8px rgb(0 0 0/.3)}[data-dress=scroll] summary::before,[data-dress=scroll] summary::after{content:"";position:absolute;top:8px;bottom:8px;left:-16px;width:16px;background:linear-gradient(#5A351A,#B0743C 35%,#4B2A12);border-radius:7px 0 0 7px}[data-dress=scroll] summary::after{left:auto;right:-16px;border-radius:0 7px 7px 0}
[data-dress=scroll] .label{font-family:${OLD}}[data-dress=scroll]:not([open]) summary{background:linear-gradient(90deg,#0000 24px,#0003 24px 26px,var(--accent) 26px 40px,#0003 40px 42px,#0000 42px),var(--roll);padding-left:56px}
[data-dress=scroll] .paper{position:relative;margin:0 28px;padding:28px 24px 52px;background:linear-gradient(90deg,#D9BF84,#F4E6BF 12% 88%,#D9BF84);color:#35240F;font:18px/1.7 ${OLD}}[data-dress=scroll] .paper::after{content:"";position:absolute;bottom:0;inset-inline:-12px;height:30px;background:var(--roll);border-radius:3px;box-shadow:0 4px 7px rgb(0 0 0/.3)}
[data-dress=telegram]{background:#E9D49A;color:#2A2113;border:1px solid #B79D58;font-family:${TYPED};box-shadow:0 3px 8px rgb(0 0 0/.3)}[data-dress=telegram] summary{min-height:120px;text-align:left;justify-items:start;border-top:10px solid;border-image:repeating-linear-gradient(90deg,#8C2F22 0 22px,#E9D49A 0 34px,#2F4670 0 56px,#E9D49A 0 68px) 10}[data-dress=telegram] .paper{margin:0 16px 18px;padding:16px 4px 4px;border-top:4px double;text-transform:uppercase;font-weight:700;line-height:1.9}
[data-dress=datafile]{background:#0B1A26;color:#D6F6FF;border:2px solid #3C7F95;border-radius:4px 22px 4px 4px;font-family:ui-monospace,Menlo,Consolas,"DejaVu Sans Mono",monospace;font-size:16px;box-shadow:inset 0 0 24px #38BBD92e}[data-dress=datafile] summary{min-height:128px;align-content:center;justify-items:start;text-align:left;padding-left:92px}[data-dress=datafile] summary::before{content:"";position:absolute;left:22px;top:calc(50% - 28px);width:50px;height:56px;background:linear-gradient(#0B1A26,#0B1A26) 50% 24px/28px 4px no-repeat,linear-gradient(#0B1A26,#0B1A26) 50% 34px/28px 4px no-repeat,linear-gradient(#0B1A26,#0B1A26) 50% 44px/28px 4px no-repeat,#6FE0F5;clip-path:polygon(0 0,66% 0,100% 30%,100% 100%,0 100%)}[data-dress=datafile] .paper{margin:0 18px 18px;padding:18px 0 0;border-top:1px dashed #3C7F95}

.cassette{display:block;width:170px;margin:0 auto 18px;rotate:-3deg;filter:drop-shadow(0 3px 3px rgb(0 0 0/.3))}.cassette .a{fill:var(--accent)}.cassette .s{fill:var(--sheet)}.cassette .i{fill:var(--ink)}.cassette .l,.cassette .t{fill:none;stroke:var(--accent);stroke-width:2.5}
.track-list,.track-preview{list-style:decimal;padding-left:26px;margin-top:14px}.hero-song-symbol,.hero-song-wave{display:none}.hero-song-card,.hero-song-copy{display:grid;text-align:center}.hero-song-title{font-size:20px}iframe{border:0;max-width:100%}.playlist-embed iframe{width:100%}
[data-kind=card] .in{display:grid;justify-items:center}[data-kind=card] svg{display:block;width:100%;height:auto}.public-card{width:min(320px,100%);aspect-ratio:640/860;position:relative;perspective:1400px}.public-card-inner{position:absolute;inset:0;transform-style:preserve-3d}.public-card[data-flipped="true"] .public-card-inner{transform:rotateY(180deg)}.public-card-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:4.5%/3.2%;overflow:hidden}.public-card-back{transform:rotateY(180deg)}
.card-controls{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px 18px;margin-top:14px}button,.card-controls a,.footer-brand{display:inline-flex;align-items:center;min-height:44px}button{padding:8px 18px;font:700 16px/1.2 var(--body);background:var(--accent);color:var(--on-accent);border:0;border-radius:6px;cursor:pointer}
.profile-list,.profile-feed{display:grid;gap:8px}.profile-list li{position:relative;padding-left:28px}.profile-list li::before{content:var(--mark)/"";position:absolute;left:4px;color:var(--word)}:is(.profile-list,.profile-quiz-list) a{display:inline-flex;align-items:center;min-height:44px}.profile-prose+.profile-list{margin-top:16px}
.profile-quote{font-size:20px;font-style:italic;text-align:center;padding:12px 8px}.profile-quote+.profile-quote{border-top:var(--rule)}.profile-feed{margin:14px 0}.profile-feed li{border:var(--rule);border-radius:10px;padding:10px 14px}.profile-quiz-list{display:grid;gap:16px}
.mood-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px}.mood-img{width:100%;aspect-ratio:1;object-fit:cover}.mood-pin{width:100%;height:320px}.board-embed{width:100%;min-height:580px}
.footer{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 18px}.footer-brand{gap:8px;font-weight:700}.footer-mark{display:none}.footer-right a{display:inline-flex;align-items:center;min-height:44px}.report-toggle{display:inline-flex;min-height:44px;align-items:center;padding:0;text-decoration:underline}.report-form{display:grid;gap:8px;justify-items:start;width:min(320px,75vw)}.report-form button{font-size:16px!important;padding:8px 18px!important}textarea::placeholder{color:inherit;opacity:.8}textarea{width:100%;min-height:88px;padding:10px;font:inherit;color:inherit;background:var(--sheet);border:1px solid}

[data-frame=plain] .sheet::before{border-radius:10px;box-shadow:var(--shade)}[data-frame=plain] .menu a{border-radius:10px;box-shadow:var(--shade)}

[data-frame=scallop]{--mark:"\2665\FE0E";--rule:2px dotted color-mix(in srgb,var(--accent) 45%,transparent);--pad:36px}
[data-frame=scallop] .sheet{filter:drop-shadow(0 4px 0 color-mix(in srgb,var(--accent) 55%,var(--sheet)))}
[data-frame=scallop] .sheet::before{mask:radial-gradient(closest-side,#000 97%,#0000) 0 0/24px 24px round,linear-gradient(#000 0 0) 50%/calc(100% - 24px) calc(100% - 24px) no-repeat}
[data-frame=scallop] .sheet::after{inset:16px;border:2px dashed color-mix(in srgb,var(--accent) 45%,var(--sheet));border-radius:14px}
[data-frame=scallop] .piece>h2{text-align:center}[data-frame=scallop] .piece>h2 span::before{content:var(--mark)" "/""}[data-frame=scallop] .piece>h2 span::after{content:" "var(--mark)/""}
[data-frame=scallop] h1{text-shadow:0 .045em 0 var(--sheet),0 .09em 0 var(--pc)}
[data-frame=scallop] .top{padding-top:0}[data-frame=scallop] .deco{display:block;position:relative;height:68px;margin:0 -40px 26px;background:linear-gradient(#0000 60%,#0002),linear-gradient(90deg,var(--accent) 50%,var(--pc) 0) 0 0/56px 100% round;mask:linear-gradient(#000 0 0) 0 0/100% calc(100% - 14px) no-repeat,radial-gradient(ellipse 25% 100% at 25% 0,#000 98%,#0000) 0 100%/56px 14px round no-repeat,radial-gradient(ellipse 25% 100% at 75% 0,#000 98%,#0000) 0 100%/56px 14px round no-repeat}
[data-frame=scallop] .portrait{padding:12px;width:172px;height:172px;position:relative;isolation:isolate}[data-frame=scallop] .portrait::before{content:"";position:absolute;inset:0;z-index:-1;background:var(--accent);mask:radial-gradient(closest-side,#000 97%,#0000) 0 0/21.5px 21.5px,linear-gradient(#000 0 0) 50%/calc(100% - 21px) calc(100% - 21px) no-repeat}[data-frame=scallop] .portrait img{border-radius:12px}
[data-frame=scallop] .menu{gap:12px 34px}[data-frame=scallop] .menu a{position:relative;border-radius:99px;border:2px solid var(--accent)}[data-frame=scallop] .menu a::before,[data-frame=scallop] .menu a::after{content:"";position:absolute;top:calc(50% - 14px);width:16px;height:28px;right:100%;background:var(--accent);clip-path:polygon(100% 38%,0 0,24% 25%,0 50%,24% 75%,0 100%,100% 62%)}[data-frame=scallop] .menu a::after{right:auto;left:100%;scale:-1 1}

[data-frame=taped]{--mark:"\273F";--rule:2px dashed var(--line);--face:3px;--tape:color-mix(in srgb,var(--pc) 72%,transparent)}
[data-frame=taped]::after{background:${DOODLES} 0 0/300px,var(--grain)}
[data-frame=taped] .sheet{filter:drop-shadow(0 3px 4px rgb(50 30 10/.35))}[data-frame=taped] main,[data-frame=taped] .wrap{gap:38px}
[data-frame=taped] .sheet::before{clip-path:${worn(4, 26)}}
[data-frame=taped] .sheet::after,[data-frame=taped] .deco{content:"";position:absolute;z-index:1;inset:-15px auto auto calc(50% - 55px);width:110px;height:30px;background:repeating-linear-gradient(115deg,#0000 0 9px,#fff4 9px 13px),var(--tape);clip-path:polygon(0 0,3% 20%,0 40%,3% 60%,0 80%,3% 100%,97% 100%,100% 80%,97% 60%,100% 40%,97% 20%,100% 0);rotate:-3deg}
[data-frame=taped] .piece:nth-child(odd){rotate:-.5deg}[data-frame=taped] .piece:nth-child(3n+2){rotate:.6deg}[data-frame=taped] .piece:nth-child(3n+2)::after{left:22px;rotate:-9deg;background:repeating-linear-gradient(90deg,#fff5 0 6px,#0000 6px 14px),color-mix(in srgb,var(--accent) 60%,transparent)}[data-frame=taped] .piece:nth-child(3n)::after{left:auto;right:22px;rotate:6deg}
[data-frame=taped] .top::after{left:26px;rotate:-7deg}[data-frame=taped] .deco{left:auto;right:26px;rotate:8deg;background:repeating-linear-gradient(90deg,#fff5 0 6px,#0000 6px 14px),color-mix(in srgb,var(--accent) 60%,transparent)}[data-frame=taped] .foot::after{content:none}
[data-frame=taped] .piece>h2 span{text-decoration:underline wavy var(--pc) 2px;text-underline-offset:7px}
[data-frame=taped] .portrait{background:#fff;padding:11px 11px 34px;width:176px;height:200px;rotate:-3deg;box-shadow:0 2px 6px rgb(0 0 0/.35)}
[data-frame=taped] .menu a{clip-path:${worn(4, 9)};padding-inline:24px;rotate:-1.5deg}[data-frame=taped] .menu a:nth-child(even){rotate:1.2deg}

[data-frame=window]{--mark:"\25A0";--rule:1px dotted var(--ink);--face:0;--pad:20px;--up:inset 2px 2px 0 color-mix(in srgb,var(--sheet),#fff 75%),inset -2px -2px 0 color-mix(in srgb,var(--sheet),#000 42%);--down:inset 2px 2px 0 color-mix(in srgb,var(--sheet),#000 42%),inset -2px -2px 0 color-mix(in srgb,var(--sheet),#fff 75%);
--keys:${svg('74 22', "<g fill='#ddd' stroke='#222'><path d='M.5.5h20v20h-20zM26.5.5h20v20h-20zM52.5.5h20v20h-20z'/></g><g fill='none' stroke='#111' stroke-width='2'><path d='M5 15h9M31 5h11v11h-11zM31 7h11M57 5l11 11M68 5l-11 11'/></g>")}}
[data-frame=window] .sheet::before{border:1px solid var(--ink);box-shadow:var(--up),5px 5px 0 rgb(0 0 0/.28)}
[data-frame=window] .piece>h2,[data-frame=window] .deco{display:block;margin:calc(6px - var(--pad)) calc(6px - var(--pad)) 18px;padding:8px 90px 8px 12px;min-height:38px;background:var(--keys) calc(100% - 8px) 8px/74px 22px no-repeat,var(--accent);color:var(--on-accent)}
[data-frame=window] .piece:not(:has(>h2)){padding-top:56px}[data-frame=window] .piece:not(:has(>h2))::after{inset:6px 6px auto;height:36px;background:var(--keys) calc(100% - 8px) 7px/74px 22px no-repeat,var(--accent)}
[data-frame=window] .top{padding:20px}[data-frame=window] .portrait{padding:4px;box-shadow:var(--down)}[data-frame=window] .top .in{padding:8px 8px 14px}
[data-frame=window] .menu{justify-content:flex-start;gap:6px;padding:7px;background:var(--sheet);border:1px solid var(--ink);box-shadow:var(--up),5px 5px 0 rgb(0 0 0/.28)}[data-frame=window] .menu a{box-shadow:var(--up);border:1px solid var(--ink);color:var(--ink)}[data-frame=window] .menu a[aria-current]{background:var(--sheet);box-shadow:var(--down);text-decoration:underline;text-underline-offset:5px}
[data-frame=window] .track i{border-radius:0;width:18px;left:calc(var(--v)*10% - 9px);background:var(--sheet);box-shadow:var(--up),0 0 0 1px var(--ink)}[data-frame=window] .track i::before{content:none}[data-frame=window] .track::before{border-radius:0;box-shadow:var(--down);border:0}[data-frame=window] button{background:var(--sheet);color:var(--ink);border-radius:0;box-shadow:var(--up),0 0 0 1px var(--ink)}

[data-frame=goldline]{--mark:"\2726";--rule:1px solid color-mix(in srgb,var(--accent) 45%,transparent);--pad:32px}
[data-frame=goldline] .sheet::before{border:1px solid var(--accent);box-shadow:inset 0 0 0 5px var(--sheet),inset 0 0 0 6px var(--accent)}
[data-frame=goldline] .piece::after{inset:-9px;background:var(--accent);--s:${svg('24 24', STAR)};mask:var(--s) 0 0/24px no-repeat,var(--s) 100% 0/24px no-repeat,var(--s) 0 100%/24px no-repeat,var(--s) 100% 100%/24px no-repeat}
[data-frame=goldline] .piece>h2{display:flex;align-items:center;justify-content:center;gap:14px;text-align:center}[data-frame=goldline] .piece>h2::before,[data-frame=goldline] .piece>h2::after{content:"";flex:1 1 0;height:1px;background:linear-gradient(90deg,#0000,var(--accent))}[data-frame=goldline] .piece>h2::after{scale:-1 1}
[data-frame=goldline] .top{padding-top:46px}[data-frame=goldline] .top:not(:has(.portrait)){padding-top:92px}[data-frame=goldline] .top::before{border-radius:50% 50% 0 0/150px 150px 0 0}[data-frame=goldline] .portrait{width:156px;height:196px;border:1px solid var(--accent);padding:6px;border-radius:99px 99px 0 0;background:var(--sheet)}[data-frame=goldline] .portrait img{border-radius:99px 99px 0 0}
[data-frame=goldline] .top:has(.portrait) .deco{position:absolute;z-index:-1;top:12px;left:calc(50% - 190px);width:380px;max-width:100%;height:230px;background:repeating-conic-gradient(from -2deg at 50% 60%,var(--accent) 0 1.4deg,#0000 0 10deg);mask:radial-gradient(ellipse at 50% 60%,#000 50%,#0000 68%)}@media(max-width:420px){[data-frame=goldline] .deco{left:0!important}}
[data-frame=goldline] .menu a{border-radius:99px 99px 0 0;border:1px solid var(--accent);padding:12px 26px 8px;box-shadow:inset 0 0 0 3px var(--sheet),inset 0 0 0 4px var(--accent)}

[data-frame=stitch]{--mark:"\2740";--rule:2px dashed var(--pc);--pad:36px;--x:${svg('10 10', "<path d='M2 2l6 6M8 2l-6 6' stroke='#000' stroke-width='2.3' stroke-linecap='round'/>")}}
[data-frame=stitch] .sheet::before{border-radius:4px;box-shadow:0 0 0 2px var(--pc),0 4px 8px rgb(0 0 0/.15)}[data-frame=stitch] .sheet::after{inset:9px;background:var(--accent);mask:var(--x) 0 0/13px 13px round no-repeat,var(--x) 0 100%/13px 13px round no-repeat,var(--x) 0 0/13px 13px no-repeat round,var(--x) 100% 0/13px 13px no-repeat round}
[data-frame=stitch] .piece>h2{text-align:center;padding-bottom:18px;position:relative}[data-frame=stitch] .piece>h2::after{content:"";position:absolute;bottom:0;left:calc(50% - 45px);width:91px;height:13px;background:var(--pc);filter:brightness(.72);mask:var(--x) 0 0/13px 13px}
[data-frame=stitch] .deco{display:block;height:28px;margin:0 auto 20px;max-width:560px;background:linear-gradient(90deg,var(--accent) 50%,color-mix(in srgb,var(--pc),#2c4a1c 45%) 0) 0 0/64px 100% round;mask:${svg('64 28', "<path d='M4 4h8v4h4V4h8v4h4v8h-4v4h-4v4h-4v4h-4v-4H8v-4H4v-4H0V8h4zM46 0h4v28h-4zM42 6h4v4h-4zM38 2h4v4h-4zM50 6h4v4h-4zM54 2h4v4h-4zM42 16h4v4h-4zM38 12h4v4h-4zM50 16h4v4h-4zM54 12h4v4h-4z'/>")} 0 0/64px 28px round no-repeat}
[data-frame=stitch] .portrait{width:178px;height:178px;padding:11px;border-radius:50%;background:repeating-conic-gradient(#C08F57 0 8deg,#CB9C64 8deg 15deg);box-shadow:inset 0 0 0 2px #8C6234,0 3px 6px rgb(0 0 0/.3);position:relative}[data-frame=stitch] .portrait::before{content:"";position:absolute;top:-10px;left:calc(50% - 13px);width:26px;height:14px;border-radius:3px;background:linear-gradient(90deg,#8d7440 30%,#F3E2A4 30% 40%,#C5A65B 40% 70%,#8d7440 70%)}[data-frame=stitch] .portrait img{box-shadow:0 0 0 2px #8C6234}
[data-frame=stitch] .menu a{border-radius:5px;outline:2px dashed var(--accent);outline-offset:-6px;box-shadow:0 0 0 1px var(--pc),0 2px 4px rgb(0 0 0/.18);padding-inline:22px;min-height:52px}[data-frame=stitch] .menu a[aria-current]{outline-color:var(--on-accent)}[data-frame=stitch] .menu a:focus-visible{outline-style:solid;outline-color:currentColor}

[data-frame=gilt]{--mark:"\269C\FE0E";--rule:1px solid color-mix(in srgb,var(--accent) 50%,transparent);--face:50%;--pad:38px;--gold:linear-gradient(135deg,var(--hi),var(--accent) 18%,var(--lo) 38%,var(--accent) 52%,var(--hi) 64%,var(--accent) 78%,var(--lo))}
[data-frame=gilt] .sheet::before{border:12px solid;border-image:var(--gold) 12;box-shadow:0 0 0 1px #0008,0 12px 22px rgb(0 0 0/.5),inset 0 0 0 1px #0009,inset 0 4px 14px rgb(0 0 0/.5)}
[data-frame=gilt] .piece::after{inset:-7px;--c:radial-gradient(circle,var(--lo) 4px,var(--hi) 5px 7px,var(--accent) 8px 12px,var(--lo) 13px,#0000 14px);background:var(--c) 0 0/28px 28px no-repeat,var(--c) 100% 0/28px 28px no-repeat,var(--c) 0 100%/28px 28px no-repeat,var(--c) 100% 100%/28px 28px no-repeat}
[data-frame=gilt] .piece>h2{text-align:center;border-bottom:3px double var(--accent);padding-bottom:12px}
[data-frame=gilt] .top{padding-top:12px}[data-frame=gilt] .deco{display:block;height:76px;margin:0 -26px 20px;background-image:radial-gradient(ellipse 50.5% 100% at 50% 0,#0000 91%,var(--accent) 91.5% 95%,var(--lo) 95.5%),repeating-linear-gradient(90deg,var(--pc),color-mix(in srgb,var(--pc),#000 30%) 7px,color-mix(in srgb,var(--pc),#fff 24%) 15px,var(--pc) 22px);background-image:radial-gradient(ellipse 50.5% 100% at 50% 0,#0000 91%,var(--accent) 91.5% 95%,var(--lo) 95.5%),repeating-linear-gradient(90deg,var(--pc),color-mix(in srgb,var(--pc),#000 30%) 7px,oklch(from var(--pc) calc(l + .16) calc(c*2) h) 15px,var(--pc) 22px);background-size:20% 100%,auto;mask:radial-gradient(ellipse 50.5% 100% at 50% 0,#000 99%,#0000) 0 0/20% 100%}
[data-frame=gilt] .portrait{width:158px;height:196px;padding:12px;border-radius:50%;background:var(--gold);box-shadow:0 0 0 2px var(--lo),0 6px 14px rgb(0 0 0/.5)}[data-frame=gilt] .portrait img{box-shadow:0 0 0 2px var(--lo),0 0 0 4px var(--hi)}
[data-frame=gilt] h1{text-shadow:0 2px 0 rgb(0 0 0/.45)}[data-frame=gilt] .menu a{border:5px solid;border-image:var(--gold) 5;box-shadow:0 4px 8px rgb(0 0 0/.45);padding-inline:22px}

[data-frame=parchment]{--mark:"\2767";--rule:1px solid color-mix(in srgb,var(--accent) 40%,transparent);--face:2px;--pad:36px}
[data-frame=parchment]::after{inset:9px;border:3px double #A98242;border-radius:12px;--c:#C9A25A 0 46px,#6b4a1a 47px 49px,#A98242 50px 56px,#0000 57px;background:radial-gradient(circle at 0 0,var(--c)) 0 0/60px 60px no-repeat,radial-gradient(circle at 100% 0,var(--c)) 100% 0/60px 60px no-repeat,radial-gradient(circle at 0 100%,var(--c)) 0 100%/60px 60px no-repeat,radial-gradient(circle at 100% 100%,var(--c)) 100% 100%/60px 60px no-repeat,var(--grain);box-shadow:0 0 0 9px color-mix(in srgb,var(--paper),#000 32%),inset 0 0 90px rgb(0 0 0/.45)}
[data-frame=parchment] .sheet{filter:drop-shadow(0 4px 5px rgb(0 0 0/.5))}[data-frame=parchment] .sheet::before{clip-path:${worn(9, 30)};box-shadow:inset 0 0 30px color-mix(in srgb,var(--accent),#8a5a10 50%)}
[data-frame=parchment] .piece>h2{border-bottom:3px double color-mix(in srgb,var(--accent) 60%,transparent);padding-bottom:8px}[data-frame=parchment] .piece>h2 span::before{content:var(--mark)" "/""}
[data-frame=parchment] [data-kind=note] .profile-prose::first-letter{float:left;font:700 62px/.82 ${OLD};padding:6px 10px 4px 0;color:var(--word)}
[data-frame=parchment] .portrait{width:158px;height:158px;padding:9px;background:repeating-linear-gradient(45deg,var(--accent) 0 5px,#D9A93F 5px 10px);box-shadow:0 0 0 2px #D9A93F,0 0 0 4px var(--lo)}
[data-frame=parchment] .menu{gap:14px}[data-frame=parchment] .menu a{min-height:62px;padding:10px 20px 24px;clip-path:polygon(0 0,100% 0,100% 100%,50% calc(100% - 14px),0 100%)}
[data-frame=parchment] .deco{position:absolute;top:-4px;right:52px;width:26px;height:74px;background:var(--accent);clip-path:polygon(0 0,100% 0,100% 100%,50% calc(100% - 12px),0 100%)}

[data-frame=panel]{--mark:"\25C6";--rule:1px solid color-mix(in srgb,var(--accent) 30%,transparent);--face:0;--pad:26px}
[data-frame=panel] .sheet{filter:drop-shadow(0 0 9px color-mix(in srgb,var(--accent) 40%,transparent))}[data-frame=panel] .sheet::before{background:var(--accent);clip-path:${CUT}}[data-frame=panel] .sheet::after{inset:2px;background:linear-gradient(90deg,var(--accent),#0000) 24px 6px/90px 3px no-repeat,var(--sheet);clip-path:${CUT}}
[data-frame=panel] .piece>h2{display:flex;align-items:center;gap:12px}[data-frame=panel] .piece>h2::after{content:"";flex:1;min-width:20px;height:9px;background:repeating-linear-gradient(115deg,var(--accent) 0 3px,#0000 3px 8px);opacity:.6}
[data-frame=panel] .deco{display:block;height:12px;margin:-14px 0 24px 10px;background:repeating-linear-gradient(90deg,var(--accent) 0 22px,#0000 0 28px);mask:linear-gradient(90deg,#000 34%,#0004 34% 78%,#0000 78%)}
[data-frame=panel] .portrait{padding:7px;background:linear-gradient(var(--accent) 0 0) 0 0/28px 3px,linear-gradient(var(--accent) 0 0) 0 0/3px 28px,linear-gradient(var(--accent) 0 0) 100% 100%/28px 3px,linear-gradient(var(--accent) 0 0) 100% 100%/3px 28px,linear-gradient(var(--accent) 0 0) 100% 0/28px 3px,linear-gradient(var(--accent) 0 0) 100% 0/3px 28px,linear-gradient(var(--accent) 0 0) 0 100%/28px 3px,linear-gradient(var(--accent) 0 0) 0 100%/3px 28px;background-repeat:no-repeat}
[data-frame=panel] .menu{gap:8px}[data-frame=panel] .menu a{border:2px solid var(--accent);transform:skewX(-14deg);padding-inline:24px}[data-frame=panel] .menu span{transform:skewX(14deg)}
[data-frame=panel] .people img,[data-frame=panel] .initial{clip-path:polygon(16px 0,100% 0,100% calc(100% - 16px),calc(100% - 16px) 100%,0 100%,0 16px)}[data-frame=panel] .track i{border-radius:0;rotate:45deg;scale:.72}[data-frame=panel] .track i::before{content:none}

[data-frame=callingcard]{--mark:"\2766";--rule:1px solid var(--line);--pad:38px}
[data-frame=callingcard] .sheet{filter:drop-shadow(0 2px 1px rgb(0 0 0/.22)) drop-shadow(0 5px 8px rgb(0 0 0/.14))}[data-frame=callingcard] .sheet::before{--f:34px;background:linear-gradient(225deg,#0000 50%,color-mix(in srgb,var(--sheet),#000 14%) 50%) 100% 0/var(--f) var(--f) no-repeat,linear-gradient(var(--sheet) 0 0) 0 0/calc(100% - var(--f) + .5px) 100% no-repeat,linear-gradient(var(--sheet) 0 0) 0 100%/100% calc(100% - var(--f) + .5px) no-repeat}
[data-frame=callingcard] .sheet::after{inset:14px;border:1px solid var(--word);outline:3px double color-mix(in srgb,var(--word) 50%,transparent);outline-offset:-7px;clip-path:polygon(0 0,calc(100% - 26px) 0,100% 26px,100% 100%,0 100%)}
[data-frame=callingcard] .piece>h2{text-align:center;font-style:italic;font-synthesis:style}[data-frame=callingcard] .piece>h2 span::after{content:"";display:block;width:120px;height:9px;margin:8px auto 0;background:radial-gradient(circle,var(--word) 3px,#0000 3.5px),linear-gradient(90deg,#0000,var(--word) 40%,#0000 42% 58%,var(--word) 60%,#0000) 50%/100% 1px no-repeat}
[data-frame=callingcard] .portrait{width:138px;height:176px;padding:5px;border:2px solid var(--accent);border-radius:50%}[data-frame=callingcard] .top{padding-top:62px}[data-frame=callingcard] .deco{position:absolute;top:-22px;left:calc(50% - 50px);width:100px;height:66px;background:var(--accent);mask:${svg('100 66', "<path d='M50 22C40 4 12-4 8 12s20 26 40 16l-14 34 9-3 6 7 5-32 3 0 7 32 6-7 9 3-15-34c20 10 44 0 40-16S62 4 52 22z'/>")} 50%/contain no-repeat}
[data-frame=callingcard] .menu a{font-style:italic;padding-inline:26px;box-shadow:inset 0 0 0 4px var(--sheet),inset 0 0 0 5px color-mix(in srgb,currentColor 60%,transparent),0 3px 5px rgb(0 0 0/.2)}[data-frame=callingcard] .menu a[aria-current]{box-shadow:inset 0 0 0 4px var(--accent),inset 0 0 0 5px var(--on-accent),0 3px 5px rgb(0 0 0/.2)}

[data-frame=folder]{--mark:"\25CF";--rule:1px solid var(--line);--face:0;--pad:24px}
[data-frame=folder]::after{background:radial-gradient(circle,#0000 47px,#0000 48px,rgb(120 80 40/.5) 49px 51px,rgb(120 80 40/.22) 52px 57px,#0000 58px) calc(50% + 545px) 560px/130px 130px no-repeat,var(--grain)}
[data-frame=folder] .sheet{padding:0;filter:drop-shadow(0 3px 4px rgb(0 0 0/.4))}[data-frame=folder] .sheet::before{content:none}
[data-frame=folder] .in{padding:var(--pad);background:var(--sheet);border-radius:0 8px 4px 4px;box-shadow:inset 0 -5px 0 color-mix(in srgb,var(--sheet),#8a6a2a 24%)}[data-frame=folder] .piece{display:flex;flex-direction:column}[data-frame=folder] .piece>.in{flex:1}
[data-frame=folder] .sheet>h2{margin:0 0 -1px;align-self:flex-start;max-width:92%;padding:10px 26px 6px 18px;background:var(--sheet);border-radius:9px 9px 0 0;clip-path:polygon(0 0,calc(100% - 16px) 0,100% 100%,0 100%)}[data-frame=folder] .piece:nth-child(even)>h2{align-self:center}[data-frame=folder] .piece:nth-child(even) .in{border-radius:8px 8px 4px 4px}
[data-frame=folder] .piece:not(:has(>h2)) .in{border-radius:0 8px 4px 4px}[data-frame=folder] .piece:not(:has(>h2))::before{content:"";position:static;width:130px;height:24px;border-radius:9px 9px 0 0}
[data-frame=folder] .piece::after{inset:19px 16px auto 34px;height:36px;background:#fff;box-shadow:0 0 2px rgb(0 0 0/.5),5px 4px 0 -1px #E4E7EA;rotate:.5deg}
[data-frame=folder] .top .in{padding:36px 28px}[data-frame=folder] .portrait{background:#fff;padding:8px;width:160px;height:176px;rotate:2deg;box-shadow:0 2px 5px rgb(0 0 0/.35);position:relative}[data-frame=folder] .portrait::after{content:"";position:absolute;top:-20px;left:22px;width:22px;height:58px;background:${svg('22 58', "<path d='M16 14v28a5 5 0 0 1-10 0V10a7 7 0 0 1 14 0v34' transform='translate(-2 2)' fill='none' stroke='#6E7A82' stroke-width='2.6' stroke-linecap='round'/>")} 0 0/contain no-repeat}
[data-frame=folder] h1{border-bottom:2px solid;padding-bottom:6px}[data-frame=folder] .deco{display:none}
[data-frame=folder] .menu{justify-content:flex-start;gap:4px}[data-frame=folder] .menu a{border-radius:9px 9px 0 0;padding-inline:20px;border-bottom:4px solid var(--accent)}

@media(max-width:759px){[data-frame=parchment] .top:not(:has(.portrait)){padding-top:84px}}
@media(min-width:760px){main{grid-template-columns:repeat(2,minmax(0,1fr))}.full{grid-column:1/-1}.half{display:flex;flex-direction:column}.half>.in{flex:1}:is([data-kind=badges],[data-kind=sliders],[data-kind=letter],[data-kind=messages],[data-kind=music],[data-kind=card])>.in{align-content:center}.wrap{padding-inline:32px}.top{padding:44px 52px}
.stickers i{font-size:46px;top:-26px;left:-20px}.stickers i:nth-child(2){right:-20px}.stickers i:nth-child(3){bottom:-22px;right:-18px}.stickers i:nth-child(4){bottom:-22px;left:-18px}
.stickers i:nth-child(n+5){display:block}.stickers i:nth-child(5){top:42%;left:-26px;rotate:8deg}.stickers i:nth-child(6){top:46%;left:auto;right:-26px;rotate:-10deg}.stickers i:nth-child(7){left:20%;rotate:10deg}.stickers i:nth-child(8){left:auto;right:20%;rotate:-9deg}
:is([data-frame=taped],[data-frame=window],[data-frame=parchment],[data-frame=panel],[data-frame=folder],[data-frame=plain]) .top .in{flex-direction:row;text-align:left;gap:36px}
[data-frame=parchment] .top{padding-right:104px}[data-frame=folder] .top .in{padding:40px 190px 40px 48px;position:relative}
[data-frame=folder] .deco{display:block;position:absolute;z-index:1;right:40px;bottom:32px;width:124px;height:124px;background:var(--accent);opacity:.55;rotate:-14deg;mask:${svg('120 120', `<g fill='none' stroke='#000'><circle cx='60' cy='60' r='56' stroke-width='4'/><circle cx='60' cy='60' r='40' stroke-width='2'/><path d='M22 50h76M22 70h76' stroke-width='3'/><circle cx='60' cy='60' r='48' stroke-width='6' stroke-dasharray='3 9'/></g>${at(50, 24, 20, STAR)}${at(50, 76, 20, STAR)}`)} 0 0/contain no-repeat}}
@media(prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}.public-card-inner{transition:transform .6s}@media(hover:hover){.menu a,.snapshots figure{transition:translate .15s,rotate .2s}.menu a:hover{translate:0 -3px}.snapshots li:hover figure{rotate:0deg}}}
@media(prefers-reduced-motion:reduce){.badges [data-style=spark]::before,.badges [data-style=spark]::after{animation:none}}
`
