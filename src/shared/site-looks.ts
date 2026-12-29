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

/** Openly licensed, human-made art. Who drew each piece is in public/site-art/CREDITS.txt. */
const art = (name: string) => `url(/site-art/${name}.svg)`
/** One mask layer in each corner, from a piece saved four ways round. */
const corners = (name: string, size: number) => ['0 0', '100% 0', '0 100%', '100% 100%'].map((at, n) => `${art(`${name}-${n + 1}`)} ${at}/${size}px no-repeat`).join()
/** The small pictures beside the titles; pieces take them in turn. */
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

/** The one stylesheet. Looks reach it only as custom properties plus `data-frame` and `data-pattern` on the body. */
export const SITE_CSS = String.raw`
*{box-sizing:border-box;margin:0}
body{--hi:color-mix(in srgb,var(--accent),#fff 55%);--lo:color-mix(in srgb,var(--accent),#000 40%);--line:color-mix(in srgb,var(--ink) 28%,transparent);--rule:1px solid var(--line);--pad:26px;--mark:radial-gradient(closest-side,#000 40%,#0000 44%);--face:50%;--shade:0 2px 3px rgb(0 0 0/.18);
min-height:100vh;position:relative;isolation:isolate;background:var(--fill);background-color:var(--paper);color:var(--ink);font:17px/1.6 var(--body);overflow-wrap:anywhere;-webkit-text-size-adjust:100%}
ul,ol{list-style:none;padding:0}a{color:var(--word)}img{max-width:100%}h1,h2,h3{font-weight:400;line-height:1.1;text-wrap:balance}
:focus-visible{outline:3px solid currentColor;outline-offset:2px}.menu a:focus-visible,.letter summary:focus-visible{outline-offset:-7px}button:focus-visible{outline-color:var(--ink)}
.hide{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}

body::before,body::after{position:absolute;inset:0;z-index:-1;pointer-events:none}body::before,:is([data-frame=taped],[data-frame=parchment],[data-frame=panel],[data-frame=folder])::after{content:""}
[data-pattern]::before{background:var(--pc);mask:var(--tile)}[data-pattern=none]::before{content:none}
[data-pattern=gingham]{--tile:${art('gingham')} 0 0/64px}
[data-pattern=dots]{--tile:${art('polka-dots')} 0 0/34px}
[data-pattern=stars]{--tile:${art('stars')} 0 0/260px}
[data-pattern=hearts]{--tile:${art('hearts')} 0 0/72px}
[data-pattern=checks]{--tile:${art('checkers')} 0 0/48px}
[data-pattern=stripes]{--tile:${art('wallpaper')} 0 0/126px 24px}
[data-pattern=diamonds]{--tile:${art('diamonds')} 0 0/72px}
[data-pattern=grid]{--tile:${art('graph-paper')} 0 0/150px}

.wrap{width:min(1000px,100%);margin:auto;padding:44px 20px 40px;display:grid;grid-template-columns:minmax(0,1fr);gap:28px}
main{display:grid;grid-template-columns:minmax(0,1fr);gap:28px}
.sheet{position:relative;isolation:isolate;padding:var(--pad);min-width:0}
.sheet::before,.sheet::after{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none}
.sheet::before{background:var(--sheet)}
h1{font-family:var(--display);font-size:calc(clamp(2.5rem,7.5vw,4.6rem)*var(--ds));color:var(--word)}
.piece>h2{display:flex;align-items:center;gap:12px;font-family:var(--display);font-size:max(21px,calc(1.65rem*var(--ds)));color:var(--word);margin-bottom:16px}
.piece>h2::before{content:"";flex:none;width:46px;height:46px;background:var(--bit) 50%/contain no-repeat}.piece>h2 span{min-width:0}
[data-frame=plain] .piece>h2::before{content:none}
.piece{--bit:var(--b1)}.piece:nth-child(5n+2){--bit:var(--b2)}.piece:nth-child(5n+3){--bit:var(--b3)}.piece:nth-child(5n+4){--bit:var(--b4)}.piece:nth-child(5n){--bit:var(--b5)}
:is([data-frame=scallop],[data-frame=goldline],[data-frame=stitch],[data-frame=gilt],[data-frame=callingcard]) .piece>h2{flex-direction:column;gap:8px;text-align:center}
:is([data-frame=goldline],[data-frame=stitch],[data-frame=gilt],[data-frame=callingcard]) .piece>h2::after{content:"";width:150px;height:24px;background:var(--word);mask:var(--under) 50%/contain no-repeat}
:is([data-frame=taped],[data-frame=parchment],[data-frame=panel]) .piece>h2::before{order:1;margin-left:auto}
.moments li::before,.profile-list li::before,.track i::before,.badges [data-style=spark]::before,.badges [data-style=spark]::after{content:"";background:var(--word);mask:var(--mark) 50%/contain no-repeat}
:is([data-frame=scallop],[data-frame=taped],[data-frame=stitch],[data-frame=callingcard]) .foot{margin-top:44px}:is([data-frame=scallop],[data-frame=taped],[data-frame=stitch],[data-frame=callingcard]) .foot .in::after{content:"";position:absolute;bottom:100%;right:34px;width:150px;height:78px;background:var(--perch) 50% 100%/contain no-repeat}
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
.moments li{position:relative}.moments li::before{position:absolute;left:-35px;top:3px;width:20px;height:20px}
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
[data-carrier=mirror]{padding:44px 34px;border-radius:120px/90px;color:#F3EEFF;background:radial-gradient(ellipse at 30% 12%,#554B86,#2B2552 46%,#1C1838) padding-box,conic-gradient(#F6E3A8,#B08434 12%,#F0D58C 25%,#8F6724 40%,#E9CB7C 55%,#A67A2D 70%,#F6E3A8 82%,#B08434 92%,#F6E3A8) border-box;border:14px solid #0000;box-shadow:0 0 0 3px #6E5320,0 0 26px #9E8CFF99,inset 0 0 34px #A998FF66;text-align:center}[data-carrier=mirror]::before{content:"";display:block;height:42px;margin-bottom:14px;background:#F0D58C;mask:${art('scrolls')} 50%/contain no-repeat}[data-carrier=mirror] .lines{gap:20px}[data-carrier=mirror] .from{color:#FFE3A3}[data-carrier=mirror] p{font:italic 19px/1.55 ${OLD};text-shadow:0 0 10px #B9A8FF}
[data-carrier=comms]{padding:20px 18px;color:#C9FFE9;background:repeating-linear-gradient(#0000 0 3px,#0002 3px 4px),#06211F;border:2px solid #2C8F7E;border-radius:6px;box-shadow:inset 0 0 26px #1BC5A444,0 0 0 5px #101A1C,0 0 0 6px #3b5257;font-family:ui-monospace,Menlo,Consolas,"DejaVu Sans Mono",monospace;font-size:16px}[data-carrier=comms] .from{color:#FFD479}[data-carrier=comms] .from::before{content:"\25B8 "/""}[data-carrier=comms] [data-from=me] .from{color:#7FE8FF}[data-carrier=comms] li+li{border-top:1px dashed #2C8F7E;padding-top:14px}
[data-carrier=radio]{padding:18px 16px;border-radius:44px 44px 10px 10px;color:#33210F;background:linear-gradient(#5B2F10D9,#4A240ACC),${art('wood')} 0 0/520px;box-shadow:inset 0 2px 0 #C08A55,inset 0 0 0 5px #7A4A24,0 5px 10px rgb(0 0 0/.35)}[data-carrier=radio]::before{content:"";display:block;height:96px;margin-bottom:16px;background:#E2BC78;mask:${art('microphone')} 50%/contain no-repeat}
[data-carrier=radio] .lines{background:#FFF4D6;border-radius:6px;padding:18px;box-shadow:inset 0 2px 6px rgb(0 0 0/.3)}[data-carrier=radio] li+li{border-top:1px solid #C9A56B;padding-top:14px}[data-carrier=radio] .from{color:#8A2A12}

.letter{max-width:520px;margin:auto}summary{position:relative;display:grid;gap:6px;align-content:end;justify-items:center;text-align:center;cursor:pointer;list-style:none;min-height:180px;padding:18px 20px}summary::-webkit-details-marker{display:none}
.label{font-weight:700;font-size:18px}.cue{font-size:16px;text-decoration:underline;text-underline-offset:3px}.cue::before{content:"Open"/""}[open] .cue::before{content:"Close"/""}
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

.cassette{display:block;width:170px;height:108px;margin:0 auto 18px;rotate:-3deg;background:var(--word);mask:${art('cassette')} 50%/contain no-repeat}
.track-list,.track-preview{list-style:decimal;padding-left:26px;margin-top:14px}.hero-song-symbol,.hero-song-wave{display:none}.hero-song-card,.hero-song-copy{display:grid;text-align:center}.hero-song-title{font-size:20px}iframe{border:0;max-width:100%}.playlist-embed iframe{width:100%}
[data-kind=card] .in{display:grid;justify-items:center}[data-kind=card] svg{display:block;width:100%;height:auto}.public-card{width:min(320px,100%);aspect-ratio:640/860;position:relative;perspective:1400px}.public-card-inner{position:absolute;inset:0;transform-style:preserve-3d}.public-card[data-flipped="true"] .public-card-inner{transform:rotateY(180deg)}.public-card-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:4.5%/3.2%;overflow:hidden}.public-card-back{transform:rotateY(180deg)}
.card-controls{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px 18px;margin-top:14px}button,.card-controls a,.footer-brand{display:inline-flex;align-items:center;min-height:44px}button{padding:8px 18px;font:700 16px/1.2 var(--body);background:var(--accent);color:var(--on-accent);border:0;border-radius:6px;cursor:pointer}
.profile-list,.profile-feed{display:grid;gap:8px}.profile-list li{position:relative;padding-left:28px}.profile-list li::before{position:absolute;left:2px;top:5px;width:17px;height:17px}:is(.profile-list,.profile-quiz-list) a{display:inline-flex;align-items:center;min-height:44px}.profile-prose+.profile-list{margin-top:16px}
.profile-quote{font-size:20px;font-style:italic;text-align:center;padding:12px 8px}.profile-quote+.profile-quote{border-top:var(--rule)}.profile-feed{margin:14px 0}.profile-feed li{border:var(--rule);border-radius:10px;padding:10px 14px}.profile-quiz-list{display:grid;gap:16px}
.mood-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px}.mood-img{width:100%;aspect-ratio:1;object-fit:cover}.mood-pin{width:100%;height:320px}.board-embed{width:100%;min-height:580px}
.footer{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 18px}.footer-brand{gap:8px;font-weight:700}.footer-mark{display:none}:is(.footer-right a,.footer>a){display:inline-flex;align-items:center;min-height:44px}.report-toggle{display:inline-flex;min-height:44px;align-items:center;padding:0;text-decoration:underline}.report-form{display:grid;gap:8px;justify-items:start;width:min(320px,75vw)}.report-form button{font-size:16px!important;padding:8px 18px!important}textarea::placeholder{color:inherit;opacity:.8}textarea{width:100%;min-height:88px;padding:10px;font:inherit;color:inherit;background:var(--sheet);border:1px solid}

[data-frame=plain] .sheet::before{border-radius:10px;box-shadow:var(--shade)}[data-frame=plain] .menu a{border-radius:10px;box-shadow:var(--shade)}

[data-frame=scallop]{--mark:${art('bow')};${bits('cupcake','strawberry','lollipop','ice-cream','cherries')};--perch:${art('teddy')};--rule:2px dotted color-mix(in srgb,var(--accent) 45%,transparent);--pad:36px}
[data-frame=scallop] .sheet{filter:drop-shadow(0 4px 0 color-mix(in srgb,var(--accent) 55%,var(--sheet)))}
[data-frame=scallop] .sheet::before{mask:radial-gradient(closest-side,#000 97%,#0000) 0 0/24px 24px round,linear-gradient(#000 0 0) 50%/calc(100% - 24px) calc(100% - 24px) no-repeat}
[data-frame=scallop] .sheet::after{inset:16px;border:2px dashed color-mix(in srgb,var(--accent) 45%,var(--sheet));border-radius:14px}
[data-frame=scallop] h1{text-shadow:0 .045em 0 var(--sheet),0 .09em 0 var(--pc)}
[data-frame=scallop] .top{padding-top:0}[data-frame=scallop] .deco{display:block;position:relative;height:76px;margin:0 -14px 22px;background:${art('garland')} 0 0/max(280px,33.34%) auto round}
[data-frame=scallop] .portrait{padding:12px;width:172px;height:172px;position:relative;isolation:isolate}[data-frame=scallop] .portrait::before{content:"";position:absolute;inset:0;z-index:-1;background:var(--accent);mask:radial-gradient(closest-side,#000 97%,#0000) 0 0/21.5px 21.5px,linear-gradient(#000 0 0) 50%/calc(100% - 21px) calc(100% - 21px) no-repeat}[data-frame=scallop] .portrait img{border-radius:12px}[data-frame=scallop] .portrait::after{content:"";position:absolute;top:-24px;left:calc(50% - 32px);width:64px;height:56px;background:color-mix(in srgb,var(--accent),#000 35%);mask:${art('bow')} 50%/contain no-repeat}
[data-frame=scallop] .menu a{display:flex;gap:10px;border-radius:99px;border:2px solid var(--accent)}[data-frame=scallop] .menu a::before{content:"";width:18px;height:30px;background:${art('candy-cane')} 50%/contain no-repeat}

[data-frame=taped]{--mark:${art('flower')};${bits('daisy','butterfly','blossom','pencil','ladybug')};--hero:${art('rainbow')};--perch:${art('duck')};--rule:2px dashed var(--line);--face:3px;--tape:color-mix(in srgb,var(--pc) 72%,transparent)}
[data-frame=taped]::after{background:rgb(255 255 255/.5);mask:${art('doodles')} 0 0/340px}
[data-frame=taped] .sheet{filter:drop-shadow(0 3px 4px rgb(50 30 10/.35))}[data-frame=taped] main,[data-frame=taped] .wrap{gap:38px}
[data-frame=taped] .sheet::before{clip-path:${worn(4, 26)}}
[data-frame=taped] .sheet::after,[data-frame=taped] .deco{content:"";position:absolute;z-index:1;inset:-15px auto auto calc(50% - 55px);width:110px;height:30px;background:${art('tape-stripes')} 0 0/16px,var(--tape);clip-path:polygon(0 0,3% 20%,0 40%,3% 60%,0 80%,3% 100%,97% 100%,100% 80%,97% 60%,100% 40%,97% 20%,100% 0);rotate:-3deg}
[data-frame=taped] .piece:nth-child(odd){rotate:-.5deg}[data-frame=taped] .piece:nth-child(3n+2){rotate:.6deg}[data-frame=taped] .piece:nth-child(3n+2)::after{inset:-22px auto auto 50%;width:34px;height:50px;rotate:0deg;clip-path:none;background:${art('pin')} 50%/contain no-repeat}[data-frame=taped] .piece:nth-child(3n)::after{inset:-20px 92px auto auto;width:26px;height:62px;rotate:4deg;clip-path:none;background:${art('paperclip')} 50%/contain no-repeat}
[data-frame=taped] .top::after{left:26px;rotate:-7deg}[data-frame=taped] .deco{left:auto;right:26px;rotate:8deg;background:${art('polka-dots')} 0 0/15px,color-mix(in srgb,var(--accent) 70%,transparent)}[data-frame=taped] .foot::after{content:none}
[data-frame=taped] .piece>h2 span{text-decoration:underline wavy var(--pc) 2px;text-underline-offset:7px}
[data-frame=taped] .portrait{background:#fff;padding:11px 11px 34px;width:176px;height:200px;rotate:-3deg;box-shadow:0 2px 6px rgb(0 0 0/.35)}
[data-frame=taped] .menu a{clip-path:${worn(4, 9)};padding-inline:24px;rotate:-1.5deg}[data-frame=taped] .menu a:nth-child(even){rotate:1.2deg}

[data-frame=window]{--mark:linear-gradient(#000 0 0);${bits('computer','floppy','joystick','telephone','cd')};--hero:${art('monitor')};--rule:1px dotted var(--ink);--face:0;--pad:20px;--up:inset 2px 2px 0 color-mix(in srgb,var(--sheet),#fff 75%),inset -2px -2px 0 color-mix(in srgb,var(--sheet),#000 42%);--down:inset 2px 2px 0 color-mix(in srgb,var(--sheet),#000 42%),inset -2px -2px 0 color-mix(in srgb,var(--sheet),#fff 75%);--keys:${art('window-buttons')}}
[data-frame=window] .sheet::before{border:1px solid var(--ink);box-shadow:var(--up),5px 5px 0 rgb(0 0 0/.28)}
[data-frame=window] .deco{display:block}[data-frame=window] .piece>h2::before{width:36px;height:36px;margin-block:-4px}[data-frame=window] .piece>h2,[data-frame=window] .deco{margin:calc(6px - var(--pad)) calc(6px - var(--pad)) 18px;padding:8px 90px 8px 12px;min-height:38px;background:var(--keys) calc(100% - 9px) 50%/75px 21px no-repeat,var(--accent);color:var(--on-accent)}
[data-frame=window] .piece:not(:has(>h2)){padding-top:56px}[data-frame=window] .piece:not(:has(>h2))::after{inset:6px 6px auto;height:36px;background:var(--keys) calc(100% - 9px) 50%/75px 21px no-repeat,var(--accent)}
[data-frame=window] .top{padding:20px}[data-frame=window] .portrait{padding:4px;box-shadow:var(--down)}[data-frame=window] .top .in{padding:8px 8px 14px}
[data-frame=window] .menu{justify-content:flex-start;gap:6px;padding:7px;background:var(--sheet);border:1px solid var(--ink);box-shadow:var(--up),5px 5px 0 rgb(0 0 0/.28)}[data-frame=window] .menu a{box-shadow:var(--up);border:1px solid var(--ink);color:var(--ink)}[data-frame=window] .menu a[aria-current]{background:var(--sheet);box-shadow:var(--down);text-decoration:underline;text-underline-offset:5px}
[data-frame=window] .track i{border-radius:0;width:18px;left:calc(var(--v)*10% - 9px);background:var(--sheet);box-shadow:var(--up),0 0 0 1px var(--ink)}[data-frame=window] .track i::before{content:none}[data-frame=window] .track::before{border-radius:0;box-shadow:var(--down);border:0}[data-frame=window] button{background:var(--sheet);color:var(--ink);border-radius:0;box-shadow:var(--up),0 0 0 1px var(--ink)}

[data-frame=goldline]{--mark:${art('star')};${bits('moon','gold-star','saturn','owl','sandglass')};--under:${art('curls')};--rule:1px solid color-mix(in srgb,var(--accent) 45%,transparent);--pad:32px}
[data-frame=goldline] .sheet::before{border:1px solid var(--accent);box-shadow:inset 0 0 0 5px var(--sheet),inset 0 0 0 6px var(--accent)}
[data-frame=goldline] .piece::after{inset:-9px;background:var(--accent);mask:var(--mark) 0 0/24px no-repeat,var(--mark) 100% 0/24px no-repeat,var(--mark) 0 100%/24px no-repeat,var(--mark) 100% 100%/24px no-repeat}
[data-frame=goldline] .top .in::after{content:"";width:min(330px,100%);height:36px;background:${art('moon-phases')} 50%/contain no-repeat}
[data-frame=goldline] .top{padding-top:46px}[data-frame=goldline] .top:not(:has(.portrait)){padding-top:92px}[data-frame=goldline] .top::before{border-radius:50% 50% 0 0/150px 150px 0 0}[data-frame=goldline] .portrait{width:156px;height:196px;border:1px solid var(--accent);padding:6px;border-radius:99px 99px 0 0;background:var(--sheet)}[data-frame=goldline] .portrait img{border-radius:99px 99px 0 0}
[data-frame=goldline] .top:has(.portrait) .deco{position:absolute;z-index:-1;top:12px;left:calc(50% - 190px);width:380px;max-width:100%;height:230px;background:repeating-conic-gradient(from -2deg at 50% 60%,var(--accent) 0 1.4deg,#0000 0 10deg);mask:radial-gradient(ellipse at 50% 60%,#000 50%,#0000 68%)}@media(max-width:420px){[data-frame=goldline] .deco{left:0!important}}
[data-frame=goldline] .menu a{border-radius:99px 99px 0 0;border:1px solid var(--accent);padding:12px 26px 8px;box-shadow:inset 0 0 0 3px var(--sheet),inset 0 0 0 4px var(--accent)}

[data-frame=stitch]{--mark:${art('flower')};${bits('teapot','yarn','mushroom','pie','acorn')};--under:${art('sprigs')};--perch:${art('cat')};--rule:2px dashed var(--pc);--pad:36px;--x:${art('cross')}}
[data-frame=stitch] .sheet::before{border-radius:4px;box-shadow:0 0 0 2px var(--pc),0 4px 8px rgb(0 0 0/.15)}[data-frame=stitch] .sheet::after{inset:9px;background:var(--accent);mask:var(--x) 0 0/13px 13px round no-repeat,var(--x) 0 100%/13px 13px round no-repeat,var(--x) 0 0/13px 13px no-repeat round,var(--x) 100% 0/13px 13px no-repeat round}
[data-frame=stitch] .deco{display:block;height:48px;margin:0 auto 32px;max-width:640px;background:var(--accent);mask:${art('sprigs')} 50% 0/105px 48px round no-repeat}
[data-frame=stitch] .portrait{width:178px;height:178px;padding:11px;border-radius:50%;background:${art('wood')} 0 0/380px;box-shadow:inset 0 0 0 2px #8C6234,0 3px 6px rgb(0 0 0/.3);position:relative}[data-frame=stitch] .portrait::before{content:"";position:absolute;top:-20px;left:calc(50% - 28px);width:56px;height:50px;background:var(--accent);mask:${art('bow')} 50%/contain no-repeat}[data-frame=stitch] .portrait img{box-shadow:0 0 0 2px #8C6234}
[data-frame=stitch] .menu a{border-radius:5px;outline:2px dashed var(--accent);outline-offset:-6px;box-shadow:0 0 0 1px var(--pc),0 2px 4px rgb(0 0 0/.18);padding-inline:22px;min-height:52px}[data-frame=stitch] .menu a[aria-current]{outline-color:var(--on-accent)}[data-frame=stitch] .menu a:focus-visible{outline-style:solid;outline-color:currentColor}

[data-frame=gilt]{--mark:${art('fleur-de-lys')};${bits('rose','candle','sandglass','lamp','gramophone')};--under:${art('scrolls')};--rule:1px solid color-mix(in srgb,var(--accent) 50%,transparent);--face:50%;--pad:38px;--gold:linear-gradient(135deg,var(--hi),var(--accent) 18%,var(--lo) 38%,var(--accent) 52%,var(--hi) 64%,var(--accent) 78%,var(--lo))}
[data-frame=gilt] .sheet::before{border:12px solid;border-image:var(--gold) 12;box-shadow:0 0 0 1px #0008,0 12px 22px rgb(0 0 0/.5),inset 0 0 0 1px #0009,inset 0 4px 14px rgb(0 0 0/.5)}
[data-frame=gilt] .sheet:not(.foot)::after{inset:9px;background:var(--gold);mask:${corners('gilt', 60)}}
[data-frame=gilt] .top{padding-top:64px}[data-frame=gilt] .deco{display:block;position:absolute;z-index:-1;inset:12px;--v:color-mix(in srgb,var(--pc),#c0203c 45%);background:repeating-linear-gradient(90deg,var(--v),color-mix(in srgb,var(--v),#000 35%) 9px,color-mix(in srgb,var(--v),#fff 14%) 17px,var(--v) 24px);mask:${art('swag')} 0 0/33.4% 60px round no-repeat,${art('curtain-left')} 0 0/auto 250px no-repeat,${art('curtain-right')} 100% 0/auto 250px no-repeat}
[data-frame=gilt] .portrait{width:158px;height:196px;padding:12px;border-radius:50%;background:var(--gold);box-shadow:0 0 0 2px var(--lo),0 6px 14px rgb(0 0 0/.5)}[data-frame=gilt] .portrait img{box-shadow:0 0 0 2px var(--lo),0 0 0 4px var(--hi)}
[data-frame=gilt] h1{text-shadow:0 2px 0 rgb(0 0 0/.45)}[data-frame=gilt] .menu a{border:5px solid;border-image:var(--gold) 5;box-shadow:0 4px 8px rgb(0 0 0/.45);padding-inline:22px}

[data-frame=parchment]{--mark:${art('aldine')};${bits('feather','potion','toadstool','key','owl')};--hero:${art('old-book')};--rule:1px solid color-mix(in srgb,var(--accent) 40%,transparent);--face:2px;--pad:36px}
[data-frame=parchment]::after{background:${art('knotwork')} 0 0/200px;opacity:.13}[data-frame=parchment] .top::after{inset:20px;background:color-mix(in srgb,var(--accent) 75%,var(--sheet));mask:${corners('vine', 110)}}
[data-frame=parchment] .sheet{filter:drop-shadow(0 4px 5px rgb(0 0 0/.5))}[data-frame=parchment] .sheet::before{clip-path:${worn(9, 30)};box-shadow:inset 0 0 30px color-mix(in srgb,var(--accent),#8a5a10 50%)}
[data-frame=parchment] .piece>h2{border-bottom:3px double color-mix(in srgb,var(--accent) 60%,transparent);padding-bottom:8px}
[data-frame=parchment] [data-kind=note] .profile-prose::first-letter{float:left;font:700 62px/.82 ${OLD};padding:6px 10px 4px 0;color:var(--word)}
[data-frame=parchment] .portrait{width:158px;height:158px;padding:9px;background:${art('wood')} 0 0/300px;box-shadow:0 0 0 2px #D9A93F,0 0 0 4px var(--lo)}
[data-frame=parchment] .menu{gap:14px}[data-frame=parchment] .menu a{min-height:62px;padding:10px 20px 24px;clip-path:polygon(0 0,100% 0,100% 100%,50% calc(100% - 14px),0 100%)}
[data-frame=parchment] .deco{position:absolute;top:-16px;right:44px;width:62px;height:66px;background:${art('ribbon')} 50%/contain no-repeat}

[data-frame=panel]{--mark:${art('star')};${bits('satellite','saturn','satellite-dish','leds','joystick')};--hero:${art('rocket')};--rule:1px solid color-mix(in srgb,var(--accent) 30%,transparent);--face:0;--pad:26px}
[data-frame=panel]::after{background:color-mix(in srgb,var(--pc),var(--accent) 14%);mask:${art('circuit-board')} 0 0/456px}[data-frame=panel] .sheet{filter:drop-shadow(0 0 9px color-mix(in srgb,var(--accent) 40%,transparent))}[data-frame=panel] .sheet::before{background:var(--accent);clip-path:${CUT}}[data-frame=panel] .sheet::after{inset:2px;background:linear-gradient(90deg,var(--accent),#0000) 24px 6px/90px 3px no-repeat,var(--sheet);clip-path:${CUT}}

[data-frame=panel] .deco{display:block;height:12px;margin:-14px 0 24px 10px;background:repeating-linear-gradient(90deg,var(--accent) 0 22px,#0000 0 28px);mask:linear-gradient(90deg,#000 34%,#0004 34% 78%,#0000 78%)}
[data-frame=panel] .portrait{padding:7px;background:linear-gradient(var(--accent) 0 0) 0 0/28px 3px,linear-gradient(var(--accent) 0 0) 0 0/3px 28px,linear-gradient(var(--accent) 0 0) 100% 100%/28px 3px,linear-gradient(var(--accent) 0 0) 100% 100%/3px 28px,linear-gradient(var(--accent) 0 0) 100% 0/28px 3px,linear-gradient(var(--accent) 0 0) 100% 0/3px 28px,linear-gradient(var(--accent) 0 0) 0 100%/28px 3px,linear-gradient(var(--accent) 0 0) 0 100%/3px 28px;background-repeat:no-repeat}
[data-frame=panel] .menu{gap:8px}[data-frame=panel] .menu a{border:2px solid var(--accent);transform:skewX(-14deg);padding-inline:24px}[data-frame=panel] .menu span{transform:skewX(14deg)}
[data-frame=panel] .people img,[data-frame=panel] .initial{clip-path:polygon(16px 0,100% 0,100% calc(100% - 16px),calc(100% - 16px) 100%,0 100%,0 16px)}[data-frame=panel] .track i{border-radius:0;rotate:45deg;scale:.72}[data-frame=panel] .track i::before{content:none}

[data-frame=callingcard]{--mark:${art('aldine')};${bits('teacup','rosebud','top-hat','sandglass','stamp')};--under:${art('fleurons')};--perch:${art('gramophone')};--rule:1px solid var(--line);--pad:38px}
[data-frame=callingcard] .sheet{filter:drop-shadow(0 2px 1px rgb(0 0 0/.22)) drop-shadow(0 5px 8px rgb(0 0 0/.14))}[data-frame=callingcard] .sheet:not(.foot)::after{inset:9px;background:var(--word);mask:${corners('vine', 104)}}
[data-frame=callingcard] .portrait{width:138px;height:176px;padding:5px;border:2px solid var(--accent);border-radius:50%}[data-frame=callingcard] .top{padding-top:62px}[data-frame=callingcard] .deco{position:absolute;top:-22px;left:calc(50% - 50px);width:100px;height:66px;background:var(--accent);mask:${art('bow')} 50%/contain no-repeat}
[data-frame=callingcard] .menu a{font-style:italic;padding-inline:26px;box-shadow:inset 0 0 0 4px var(--sheet),inset 0 0 0 5px color-mix(in srgb,currentColor 60%,transparent),0 3px 5px rgb(0 0 0/.2)}[data-frame=callingcard] .menu a[aria-current]{box-shadow:inset 0 0 0 4px var(--accent),inset 0 0 0 5px var(--on-accent),0 3px 5px rgb(0 0 0/.2)}

[data-frame=folder]{--mark:${art('pointing-hand')};${bits('magnifier','hat','key','ink-stamp','desk-lamp')};--rule:1px solid var(--line);--face:0;--pad:24px}
[data-frame=folder]::after{background:${art('wood')} 0 0/620px;opacity:.16}[data-frame=folder] .piece>h2::before{width:36px;height:36px;margin-block:-4px}
[data-frame=folder] .sheet{padding:0;filter:drop-shadow(0 3px 4px rgb(0 0 0/.4))}[data-frame=folder] .sheet::before{content:none}
[data-frame=folder] .in{padding:var(--pad);background:var(--sheet);border-radius:0 8px 4px 4px;box-shadow:inset 0 -5px 0 color-mix(in srgb,var(--sheet),#8a6a2a 24%)}[data-frame=folder] .piece{display:flex;flex-direction:column}[data-frame=folder] .piece>.in{flex:1}
[data-frame=folder] .sheet>h2{margin:0 0 -1px;align-self:flex-start;max-width:92%;padding:10px 26px 6px 18px;background:var(--sheet);border-radius:9px 9px 0 0;clip-path:polygon(0 0,calc(100% - 16px) 0,100% 100%,0 100%)}[data-frame=folder] .piece:nth-child(even)>h2{align-self:center}[data-frame=folder] .piece:nth-child(even) .in{border-radius:8px 8px 4px 4px}
[data-frame=folder] .piece:not(:has(>h2)) .in{border-radius:0 8px 4px 4px}[data-frame=folder] .piece:not(:has(>h2))::before{content:"";position:static;width:130px;height:24px;border-radius:9px 9px 0 0}
[data-frame=folder] .piece::after{inset:19px 16px auto 34px;height:36px;background:#fff;box-shadow:0 0 2px rgb(0 0 0/.5),5px 4px 0 -1px #E4E7EA;rotate:.5deg}
[data-frame=folder] .top .in{padding:36px 28px}[data-frame=folder] .portrait{background:#fff;padding:8px;width:160px;height:176px;rotate:2deg;box-shadow:0 2px 5px rgb(0 0 0/.35);position:relative}[data-frame=folder] .portrait::after{content:"";position:absolute;top:-22px;left:22px;width:24px;height:58px;background:${art('paperclip')} 50%/contain no-repeat}
[data-frame=folder] h1{border-bottom:2px solid;padding-bottom:6px}[data-frame=folder] .deco{display:none}
[data-frame=folder] .menu{justify-content:flex-start;gap:4px}[data-frame=folder] .menu a{border-radius:9px 9px 0 0;padding-inline:20px;border-bottom:4px solid var(--accent)}

@media(max-width:759px){[data-frame=parchment] .top:not(:has(.portrait)){padding-top:84px}}@media(max-width:359px){[data-frame=folder] .piece>h2::before{content:none}}
@media(min-width:760px){main{grid-template-columns:repeat(2,minmax(0,1fr))}.full{grid-column:1/-1}.half{display:flex;flex-direction:column}.half>.in{flex:1}:is([data-kind=badges],[data-kind=sliders],[data-kind=letter],[data-kind=messages],[data-kind=music],[data-kind=card])>.in{align-content:center}.wrap{padding-inline:32px}.top{padding:44px 52px}
.stickers i{font-size:46px;top:-26px;left:-20px}.stickers i:nth-child(2){right:-20px}.stickers i:nth-child(3){bottom:-22px;right:-18px}.stickers i:nth-child(4){bottom:-22px;left:-18px}
.stickers i:nth-child(n+5){display:block}.stickers i:nth-child(5){top:42%;left:-26px;rotate:8deg}.stickers i:nth-child(6){top:46%;left:auto;right:-26px;rotate:-10deg}.stickers i:nth-child(7){left:20%;rotate:10deg}.stickers i:nth-child(8){left:auto;right:20%;rotate:-9deg}
:is([data-frame=taped],[data-frame=window],[data-frame=parchment],[data-frame=panel],[data-frame=folder],[data-frame=plain]) .top .in{flex-direction:row;text-align:left;gap:36px}
[data-frame=folder] .top .in{padding:40px 48px}}
@media(min-width:1000px){[data-frame=parchment] .top{padding-right:104px}[data-frame=folder] .top .in{padding-right:190px;position:relative}
[data-frame=folder] .deco{display:block;position:absolute;z-index:1;right:40px;bottom:32px;width:112px;height:136px;background:var(--accent);opacity:.7;rotate:9deg;mask:${art('fingerprint')} 50%/contain no-repeat}
:is([data-frame=taped],[data-frame=window],[data-frame=parchment],[data-frame=panel]) .top .in::after{content:"";flex:none;margin-left:auto;width:132px;height:132px;background:var(--hero) 50%/contain no-repeat}}
@media(prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}.public-card-inner{transition:transform .6s}@media(hover:hover){.menu a,.snapshots figure{transition:translate .15s,rotate .2s}.menu a:hover{translate:0 -3px}.snapshots li:hover figure{rotate:0deg}}}
@media(prefers-reduced-motion:reduce){.badges [data-style=spark]::before,.badges [data-style=spark]::after{animation:none}}
`
