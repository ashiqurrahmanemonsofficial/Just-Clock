/* ==========================================================================
   CLOCK APP - main.js (v3)
   index.html needs only:
     <script src="designs.js"></script>   (optional, for the Widgets tab)
     <script src="main.js"></script>
   Tabs: Alarm (default) | Timer | Stopwatch | Widgets. Swipe left/right to switch.
   Bottom tab bar and play buttons float above the content (content scrolls beneath).
   ========================================================================== */

/* ==========================================================================
   1. CONFIG & STATE
   ========================================================================== */
const AKEY = 'clockAlarms';
const TKEY = 'clockTimer';
const GKEY = 'clockGlobal';
const PKEY = 'clockPresets';
const SKEY = 'clockSnooze';
const NOTIF_ASKED = 'clockNotifAsked';
const PRE_MS = 15 * 60 * 1000;
const TABS = ['alarm', 'timer', 'stopwatch', 'widgets'];
const AW_H = 46;                          // alarm wheel row height
const TW_H = 76;                          // timer wheel row height
const RING_LEN = 578;                     // 2 * pi * 92 (timer ring)
const ARC_LEN = 899;                      // 2 * pi * 143 (stopwatch seconds arc)
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const RING_MIN = [1, 2, 3, 5, 10, 15, 30];
const HAP = { ui: 'hapUi', alarm: 'hapAlarm', timer: 'hapTimer' };
const BGS_DARK = [['#000000', 'Black'], ['#0e1014', 'Charcoal'], ['#0b1426', 'Navy'], ['#1a1410', 'Brown'], ['#0f1a14', 'Forest']];
const BGS_LIGHT = [['#ffffff', 'White'], ['#f2f2f7', 'Gray'], ['#fbf5ea', 'Cream'], ['#eaf2ff', 'Sky'], ['#eaf6ee', 'Mint']];

// ready-made alarms on the Alarm tab: tap one to add it
const ALARM_PRESETS = [
  { label: 'Wake up', time: '06:00', days: ALL_DAYS },
  { label: 'Office', time: '08:00', days: [0, 1, 2, 3, 4] },
  { label: 'Lunch break', time: '13:00', days: [0, 1, 2, 3, 4] },
  { label: 'Study time', time: '20:00', days: ALL_DAYS },
  { label: 'Bedtime', time: '22:30', days: ALL_DAYS }
];

let alarms = loadAlarms();
let presets = loadPresets();
let globalSet = loadGlobal();
let tab = 'alarm';
let sheet, overlay;
let swReg = null;
let toastTimer = null;
let closeTimer = null;
let schedTimer = null;
let installEvt = null;
let wakeLock = null;
const preSent = {};

let sw = { running: false, start: 0, elapsed: 0, laps: [] };
let swCompact = false;
let lastSw = '';
let lastLapTxt = '';

let tm = { total: 300000, remaining: 300000, running: false, endAt: 0 };
try {
  const t = JSON.parse(localStorage.getItem(TKEY));
  if (t && typeof t.total === 'number') tm = Object.assign(tm, t);
} catch (e) {}
let lastTm = '';
let lastRun = false;
let lastTmSub = '';
let lastAlarmSub = '';

// ringing: ringCtx = what is ringing, ringAction = the second button (Snooze / Restart)
let ringTimer = null;
let ringStopTimer = null;
let rampTimer = null;
let ringOn = false;
let ringCtx = null;
let ringAction = null;
let snz = readJson(SKEY);                 // { at, ctx } a snooze waiting to ring again

// Capacitor (Android app). null in a normal browser.
const CAP = window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform() && Capacitor.Plugins ? Capacitor.Plugins : null;
const LN = CAP ? (CAP.LocalNotifications || null) : null;
const CW = CAP ? (CAP.ClockWidget || (Capacitor.registerPlugin ? Capacitor.registerPlugin('ClockWidget') : null)) : null;

/* ==========================================================================
   2. HELPERS & ICONS
   ========================================================================== */
function $(id) { return document.getElementById(id); }
function pad(n) { return String(n).padStart(2, '0'); }
function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function clampN(v, a, b) { v = Math.round(Number(v)); return isNaN(v) ? a : Math.max(a, Math.min(b, v)); }
function hit(e, sel) { return e && e.target && e.target.closest ? e.target.closest(sel) : null; }
function bnDigits(s) { return String(s).replace(/[\u09E6-\u09EF]/g, function (d) { return '\u09E6\u09E7\u09E8\u09E9\u09EA\u09EB\u09EC\u09ED\u09EE\u09EF'.indexOf(d); }); }
function pt(e) { return (!e || e.clientX == null || (e.clientX === 0 && e.clientY === 0)) ? null : { x: e.clientX, y: e.clientY }; }
function show(id, on, disp) { const el = $(id); if (el) el.style.display = on ? (disp || 'block') : 'none'; }
function each(list, fn) { Array.prototype.forEach.call(list, fn); }

// vibration, gated by the haptic switches in Settings (kind: 'ui' | 'alarm' | 'timer')
function haptic(p, kind) {
  try {
    if (globalSet && globalSet[HAP[kind || 'ui']] === false) return;
    if (navigator.vibrate) navigator.vibrate(p);
  } catch (e) {}
}

const SV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">';
const ICON = {
  alarm: SV + '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4.3l2.8 1.7M4.2 5.6 7.4 3M19.8 5.6 16.6 3"/></svg>',
  timer: SV + '<path d="M7 3h10M7 21h10M8 3v3.5c0 1.6 1.2 2.6 2.6 3.6L12 12l1.4-1.9C14.8 9.1 16 8.1 16 6.5V3M8 21v-3.5c0-1.6 1.2-2.6 2.6-3.6L12 12l1.4 1.9c1.4 1 2.6 2 2.6 3.6V21"/></svg>',
  stopwatch: SV + '<circle cx="12" cy="14" r="7.5"/><path d="M12 14l2.7-3.5M9.5 2.8h5M12 2.8v3.7"/></svg>',
  widgets: SV + '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.6v12.8l10.6-6.4z" fill="currentColor" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5.6" y="4.4" width="4.6" height="15.2" rx="1.6"/><rect x="13.8" y="4.4" width="4.6" height="15.2" rx="1.6"/></svg>',
  lap: '<svg viewBox="0 0 24 24"><path d="M6 21V3.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M6.6 4.8h11.2l-2.8 4.2 2.8 4.2H6.6z" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  reset: SV.replace('stroke-width="2"', 'stroke-width="2.4"') + '<path d="M5 12a7 7 0 1 0 2.05-4.95"/><path d="M11 7.05H7.05V3.1"/></svg>'
};

/* ==========================================================================
   3. STYLES
   ========================================================================== */
function injectStyles() {
  // every style lives in this file: drop stylesheets an older index.html may still link
  each(document.querySelectorAll('link[rel~="stylesheet"]'), function (n) { n.remove(); });
  const old = document.getElementById('clockCss');
  if (old) old.remove();

  if (!document.querySelector('meta[name="viewport"]')) {
    const m = document.createElement('meta');
    m.name = 'viewport';
    m.content = 'width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no';
    document.head.appendChild(m);
  }
  if (!document.querySelector('meta[name="theme-color"]')) {
    const m = document.createElement('meta');
    m.name = 'theme-color';
    m.content = '#000000';
    document.head.appendChild(m);
  }

  const css = `
@font-face{font-family:"ClockNum";src:url("digits.ttf") format("truetype");font-weight:100 900;font-style:normal;font-display:swap;unicode-range:U+0030-0039}
:root{--sf:"ClockNum",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--accent:#4d8df7;--danger:#ff453a;--ok:#30d158;
  --ink:255,255,255;--surf:rgba(255,255,255,.09);--surf2:rgba(255,255,255,.15);--line:rgba(255,255,255,.1);
  --pop:rgba(30,32,38,.9);--navbg:rgba(24,25,30,.8);--fabbg:rgba(24,25,30,.8);--fabfg:#8db4ff;
  --face1:#34343a;--face2:#16161a;--faceline:rgba(255,255,255,.1)}
body.light{--ink:0,0,0;--surf:rgba(0,0,0,.05);--surf2:rgba(0,0,0,.09);--line:rgba(0,0,0,.09);
  --pop:rgba(255,255,255,.92);--navbg:rgba(238,238,243,.82);--fabbg:rgba(238,238,243,.82);--fabfg:#0b3a80;
  --face1:#ffffff;--face2:#eceef3;--faceline:rgba(0,0,0,.05)}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0!important;padding:0!important;height:100%;overflow:hidden!important;background:var(--bg,#000)!important;color:rgb(var(--ink));
  font-family:var(--sf)!important;font-weight:500;-webkit-font-smoothing:antialiased;overscroll-behavior:none}
button,input,select{font-family:inherit;font-weight:inherit}
button{cursor:pointer}
::-webkit-scrollbar{display:none}

/* ---- pages: full height, content runs under the floating bar ---- */
.pg{position:fixed;top:0;left:0;right:0;bottom:0;display:none;flex-direction:column;padding:0 12px}
.pg.active{display:flex;animation:pin .28s ease both}
.pg.active.fromR{animation-name:pinR}
.pg.active.fromL{animation-name:pinL}
@keyframes pin{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes pinR{from{opacity:0;transform:translateX(36px)}to{opacity:1;transform:none}}
@keyframes pinL{from{opacity:0;transform:translateX(-36px)}to{opacity:1;transform:none}}
.vhead{flex:none;padding:calc(22px + env(safe-area-inset-top,0px)) 14px 0}
.vtitle{margin:0;font-size:38px;line-height:1.15;font-weight:600;letter-spacing:-.02em}
.vsub{margin-top:8px;min-height:22px;font-size:16px;opacity:.6}
.vscroll{flex:1;min-height:0;overflow-y:auto;margin:0 -12px;padding:20px 12px calc(130px + env(safe-area-inset-bottom,0px));scrollbar-width:none}
#p-timer .vscroll{padding-bottom:calc(215px + env(safe-area-inset-bottom,0px))}
.none{padding:40px 20px;text-align:center;font-size:16px;line-height:1.5;opacity:.45}

/* ---- menu button (top right) ---- */
#menu{position:fixed;z-index:20;top:calc(10px + env(safe-area-inset-top,0px));right:12px;width:42px;height:42px;padding:0;border:0;border-radius:50%;
  background:var(--surf);color:inherit;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;transition:transform .35s cubic-bezier(.3,1.4,.5,1),background .2s ease}
#menu i{display:block;width:4px;height:4px;border-radius:50%;background:currentColor}
#menu:active{transform:scale(.9)}
#menu.open{transform:rotate(90deg);background:var(--surf2)}

/* ---- floating bottom bar ---- */
#bar{position:fixed;z-index:30;left:0;right:0;bottom:calc(14px + env(safe-area-inset-bottom,0px));display:flex;justify-content:center;align-items:center;pointer-events:none}
#bar>*{pointer-events:auto}
#tabs{display:flex;gap:4px;padding:6px;border-radius:36px;background:var(--navbg);border:1px solid var(--line);
  -webkit-backdrop-filter:blur(26px) saturate(1.7);backdrop-filter:blur(26px) saturate(1.7);box-shadow:0 10px 30px rgba(0,0,0,.28)}
#tabs button{flex:none;width:56px;height:52px;padding:0;border:0;border-radius:26px;background:transparent;color:var(--accent);display:flex;align-items:center;justify-content:center;
  transition:background .28s ease,color .28s ease,transform .12s ease}
#tabs button svg{width:26px;height:26px}
#tabs button:active{transform:scale(.92)}
#tabs button.active{background:var(--surf2);color:rgb(var(--ink))}
body.light #tabs button.active{background:#fff;box-shadow:0 1px 5px rgba(0,0,0,.14)}
#fab{flex:none;width:64px;height:64px;margin-left:12px;padding:0;border:1px solid var(--line);border-radius:50%;background:var(--fabbg);color:var(--fabfg);display:flex;align-items:center;justify-content:center;overflow:hidden;
  -webkit-backdrop-filter:blur(26px) saturate(1.7);backdrop-filter:blur(26px) saturate(1.7);box-shadow:0 10px 30px rgba(0,0,0,.28);
  transition:width .38s cubic-bezier(.5,0,.2,1),margin .38s cubic-bezier(.5,0,.2,1),opacity .25s ease,transform .38s cubic-bezier(.5,0,.2,1)}
#fab svg{width:30px;height:30px;flex:none}
#fab:active{transform:scale(.9)}
#fab.hide{width:0;margin-left:0;border-width:0;opacity:0;transform:scale(.2) rotate(135deg);pointer-events:none}

/* ---- switch ---- */
.tg{position:relative;flex:none;display:block;width:52px;height:30px;padding:0;border:0;border-radius:15px;background:rgba(var(--ink),.24);transition:background .22s ease}
.tg::after{content:"";position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 2px 5px rgba(0,0,0,.3);transition:transform .26s cubic-bezier(.3,1.4,.5,1)}
.tg.on{background:var(--accent)}
.tg.on::after{transform:translateX(22px)}

/* ---- alarm cards ---- */
.acard{display:flex;align-items:center;gap:12px;margin:0 0 12px;padding:20px 24px;border-radius:28px;background:var(--surf);cursor:pointer;animation:cin .32s ease both;transition:transform .12s ease}
.acard:active{transform:scale(.985)}
@keyframes cin{from{opacity:0;transform:translateY(12px) scale(.97)}to{opacity:1;transform:none}}
.ainfo{flex:1;min-width:0;transition:opacity .25s ease}
.atime{font-size:48px;line-height:1.05;letter-spacing:-.02em;white-space:nowrap}
.atime small{margin-left:8px;font-size:18px;font-weight:700;letter-spacing:0;opacity:.7}
.adesc{margin-top:6px;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:.6}
.acard.off .ainfo{opacity:.4}

/* ---- round control buttons: float above the tab bar, content shows beneath ---- */
.ctrl{position:absolute;left:0;right:0;bottom:calc(98px + env(safe-area-inset-bottom,0px));z-index:5;display:flex;justify-content:center;align-items:center;gap:34px;pointer-events:none}
.ctrl>*{pointer-events:auto}
.rb{position:relative;width:66px;height:66px;padding:0;border:1px solid var(--line);border-radius:50%;background:var(--navbg);color:inherit;display:flex;align-items:center;justify-content:center;
  -webkit-backdrop-filter:blur(24px) saturate(1.7);backdrop-filter:blur(24px) saturate(1.7);box-shadow:0 8px 22px rgba(0,0,0,.22);
  transition:transform .16s cubic-bezier(.3,1.6,.5,1),background .25s ease}
.rb svg{width:28px;height:28px}
.rb:active{transform:scale(.9)}
.rb.main{width:82px;height:82px;border:0;background:var(--accent);color:#fff;box-shadow:0 8px 26px rgba(77,141,247,.42)}
.rb.main svg{width:32px;height:32px}

/* ---- stopwatch ----
   The page is a full-screen column (top:0 / bottom:0):
     [dial or small time]  [lap header]  [lap list]
   The lap list is the LAST flex child with flex:1 and min-height:0, so it always
   stretches to the very bottom edge of the screen. It scrolls inside itself, and
   the play buttons + tab bar float above it (content shows through their blur).
   The bottom padding lets the last row scroll up above the buttons.
   Empty state: only the dial, centered above the buttons. */
#p-stopwatch.empty{justify-content:center;padding-bottom:calc(185px + env(safe-area-inset-bottom,0px))}
#p-stopwatch.empty .swmini{display:none}
.swhero,.swmini{flex:none;display:grid;grid-template-rows:1fr;transition:grid-template-rows .42s cubic-bezier(.4,0,.2,1),opacity .35s ease,transform .42s cubic-bezier(.4,0,.2,1)}
.swhero>div,.swmini>div{min-height:0;overflow:hidden}
.swmini{grid-template-rows:0fr;opacity:0;transform:translateY(-12px)}
#p-stopwatch.compact .swhero{grid-template-rows:0fr;opacity:0;transform:scale(.92) translateY(-24px);pointer-events:none}
#p-stopwatch.compact .swmini{grid-template-rows:1fr;opacity:1;transform:none}
.dialwrap{position:relative;width:min(74vw,34vh,320px);margin:calc(26px + env(safe-area-inset-top,0px)) auto 30px;aspect-ratio:1/1;cursor:pointer}
#p-stopwatch.empty .dialwrap{width:min(88vw,50vh,400px);margin:20px auto 30px}
.dialwrap svg{position:absolute;top:0;left:0;width:100%;height:100%;overflow:visible}
#dial{filter:drop-shadow(0 10px 14px rgba(0,0,0,.45))}
body.light #dial{filter:drop-shadow(0 10px 16px rgba(20,30,60,.16))}
.dface{fill:url(#dfg);stroke:var(--faceline);stroke-width:1}
#dialArc{filter:drop-shadow(0 0 3px rgba(77,141,247,.55))}
#swHand circle{filter:drop-shadow(0 0 3px rgba(77,141,247,.7))}
#swBig,#swLapTxt{font-variant-numeric:tabular-nums}
#swBig{letter-spacing:-.01em}
.swd{font-variant-numeric:tabular-nums}
.swd b{color:var(--accent);font-weight:inherit}
.swminiin{padding:calc(12px + env(safe-area-inset-top,0px)) 56px 6px;text-align:center;cursor:pointer}
#swMini{white-space:nowrap;font-size:clamp(32px,10.5vw,44px);line-height:1.1;letter-spacing:-.02em}
#swLapNow{margin-top:2px;font-size:17px;opacity:.55;font-variant-numeric:tabular-nums}
#p-stopwatch .ctrl{gap:28px}
#p-stopwatch .rb{width:58px;height:58px}
#p-stopwatch .rb.main{width:72px;height:72px}

/* lap pane = header (fixed height) + list (takes ALL remaining height to the screen bottom) */
#lpPane{flex:1 1 0;min-height:0;display:none;flex-direction:column}
#p-stopwatch:not(.empty) #lpPane{display:flex}
.lph,.lpr{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;column-gap:8px;padding:0 8px;white-space:nowrap;font-variant-numeric:tabular-nums}
.lph>span:nth-child(1),.lpr>span:nth-child(1){text-align:left}
.lph>span:nth-child(2),.lpr>span:nth-child(2){text-align:center}
.lph>span:nth-child(3),.lpr>span:nth-child(3){text-align:right}
.lph{flex:none;height:42px;font-size:14px;letter-spacing:.02em;border-bottom:1px solid var(--line);cursor:pointer;color:rgba(var(--ink),.55)}
#lpList{flex:1 1 0;min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;-webkit-overflow-scrolling:touch;
  padding-bottom:calc(200px + env(safe-area-inset-bottom,0px))}
.lpr{padding-top:14px;padding-bottom:14px;font-size:clamp(16px,4.8vw,20px)}
.lpr+.lpr{border-top:1px solid var(--line)}
.lpr>span:nth-child(1){opacity:.5}
.lpr>span:nth-child(3){opacity:.75}
.lpr.new{animation:lin .3s ease both}
@keyframes lin{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:none}}
.lpr.fast>span:nth-child(-n+2){color:#ff6b61}
.lpr.slow>span:nth-child(-n+2){color:#5b8ff0}

/* ---- timer ---- */
.tmtype{display:flex;gap:8px;align-items:center;margin:10px 4px 0}
.tmtype input{flex:1;min-width:0;padding:13px 14px;border-radius:16px;border:0;background:var(--surf);color:inherit;font-size:16px;outline:0;text-align:center}
.tmtype input::placeholder{color:inherit;opacity:.4}
.tmtype button{padding:13px 20px;border:0;border-radius:16px;background:var(--surf2);color:inherit;font-size:16px}
#tmRun{position:relative;width:min(72vw,300px);margin:6px auto 0;aspect-ratio:1/1;display:none;align-items:center;justify-content:center;container-type:inline-size}
#tmRun svg{position:absolute;top:0;left:0;width:100%;height:100%;transform:rotate(-90deg)}
#tmRing{transition:stroke-dashoffset .25s linear;filter:drop-shadow(0 0 6px rgba(77,141,247,.55))}
#tmTime{position:relative;font-size:21cqw;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.slh{display:flex;align-items:center;justify-content:space-between;margin:26px 14px 12px;font-size:16px}
.slh span{opacity:.6}
.slh button{padding:4px 2px;border:0;background:none;color:var(--accent);font-size:16px}
.pcard2{display:flex;align-items:center;gap:12px;margin:0 0 10px;padding:18px 22px;border-radius:24px;background:var(--surf);cursor:pointer;transition:transform .12s ease}
.pcard2:active{transform:scale(.985)}
.pcard2 .pn{flex:1;min-width:0;font-size:19px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pcard2 .pn small{display:block;margin-top:3px;font-size:13px;opacity:.55}
.pcard2 .pd{font-size:26px;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.pcard2 .px{width:30px;height:30px;padding:0;border:0;border-radius:50%;background:var(--surf2);color:inherit;font-size:19px;line-height:1;opacity:.7}
.apre .pd{font-size:21px;white-space:nowrap}
.apre .px{background:rgba(77,141,247,.16);color:var(--accent);opacity:1;pointer-events:none}

/* ---- wheels (alarm editor + timer) ---- */
.aw{--rh:${AW_H}px;--pd:2;position:relative;display:flex;align-items:stretch;justify-content:center;gap:2px;height:calc(var(--rh) * (var(--pd) * 2 + 1));padding:0 8px;border-radius:22px;overflow:hidden;background:var(--surf)}
.aw.tw{--rh:${TW_H}px;--pd:1;background:none;border-radius:0;padding:0 4px}
.awband{position:absolute;left:8px;right:8px;top:calc(var(--rh) * var(--pd));height:var(--rh);border-radius:14px;background:var(--surf2);pointer-events:none}
.awc{position:relative;z-index:1;flex:1;min-width:0;height:100%;padding:calc(var(--rh) * var(--pd)) 0;overflow-y:auto;overscroll-behavior:contain;scroll-snap-type:y mandatory;scroll-padding-top:calc(var(--rh) * var(--pd));scrollbar-width:none;touch-action:pan-y;
  -webkit-mask-image:linear-gradient(transparent,#000 32%,#000 68%,transparent);mask-image:linear-gradient(transparent,#000 32%,#000 68%,transparent)}
.awi{height:var(--rh);display:flex;align-items:center;justify-content:center;font-size:28px;letter-spacing:-.02em;scroll-snap-align:start;opacity:.32;cursor:pointer;transition:opacity .12s ease}
.awi.sel{opacity:1}
#awP .awi{font-size:21px}
.awsep{position:relative;z-index:1;flex:none;align-self:center;font-size:28px;line-height:1;padding-bottom:3px;opacity:.7}
.tw .awi{font-size:56px;font-weight:400;opacity:.2}
.tw .awi.sel{opacity:1}
.tw .awsep{font-size:48px;padding-bottom:6px}

/* ---- ringing screen ---- */
#alert{position:fixed;top:0;left:0;right:0;bottom:0;z-index:100;display:none;align-items:center;justify-content:center;flex-direction:column;gap:14px;padding:24px;text-align:center;
  background:rgba(0,0,0,.93);color:#fff;-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px)}
#alert.open{display:flex;animation:pin .3s ease both}
#alert .ico{width:84px;height:84px;color:var(--accent);animation:shake 1s ease-in-out infinite}
#alert .ico svg{width:100%;height:100%}
@keyframes shake{0%,100%{transform:rotate(0)}15%{transform:rotate(-14deg)}30%{transform:rotate(12deg)}45%{transform:rotate(-8deg)}60%{transform:rotate(6deg)}75%{transform:rotate(0)}}
#ringTitle{font-size:32px;font-weight:600;letter-spacing:-.02em}
#ringClock{font-size:20px;opacity:.6}
#alert button{min-width:min(78vw,300px);padding:17px 20px;border:0;border-radius:20px;font-size:19px;color:#fff;background:rgba(255,255,255,.16);transition:transform .15s ease,opacity .15s ease}
#alert button:active{transform:scale(.96)}
#ringStop{background:var(--danger)!important;margin-top:14px}
#ringStop.holding{transform:scale(.94);opacity:.75}

/* ---- popup sheet ---- */
#scrim{position:fixed;top:0;left:0;right:0;bottom:0;z-index:55;background:rgba(0,0,0,.35);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);opacity:0;pointer-events:none;transition:opacity .25s ease}
#scrim.open{opacity:1;pointer-events:auto}
#sheet{position:fixed;left:0;right:0;top:0;bottom:0;margin:auto;z-index:60;display:none;width:min(92vw,380px);height:fit-content;max-height:86vh;max-height:86dvh;overflow-y:auto;
  padding:18px 16px 16px;border-radius:30px;background:var(--pop);-webkit-backdrop-filter:blur(28px) saturate(1.5);backdrop-filter:blur(28px) saturate(1.5);
  border:1px solid var(--line);box-shadow:0 24px 60px rgba(0,0,0,.45);scrollbar-width:none;color-scheme:dark}
body.light #sheet{color-scheme:light;box-shadow:0 24px 60px rgba(0,0,0,.16)}
#sheet.open{display:block;animation:popIn .36s cubic-bezier(.2,.9,.25,1.12) both}
#sheet.open.closing{animation:popOut .18s ease both;pointer-events:none}
@keyframes popIn{from{opacity:0;transform:scale(.4)}60%{opacity:1}to{opacity:1;transform:none}}
@keyframes popOut{from{opacity:1;transform:none}to{opacity:0;transform:scale(.6)}}
#sheet.stag>*{animation:gin .45s cubic-bezier(.2,.8,.3,1) both}
#sheet.stag>:nth-child(2){animation-delay:.05s}
#sheet.stag>:nth-child(3){animation-delay:.09s}
#sheet.stag>:nth-child(4){animation-delay:.13s}
#sheet.stag>:nth-child(5){animation-delay:.17s}
#sheet.stag>:nth-child(6){animation-delay:.21s}
#sheet.stag>:nth-child(7){animation-delay:.25s}
#sheet.stag>:nth-child(n+8){animation-delay:.3s}
@keyframes gin{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
:where(#sheet button){background:none;border:0;color:inherit;font:inherit;padding:0;margin:0}
#sheet button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.shead{display:flex;align-items:center;gap:10px;min-height:34px;margin:0 0 14px}
.stitle{flex:1;font-size:22px;font-weight:600;letter-spacing:-.02em}
.back{width:34px;height:34px;flex:none;border-radius:50%;display:flex;align-items:center;justify-content:center;padding:0 0 3px;font-size:24px;line-height:1;background:var(--surf2)}
.sl{font-size:13px;opacity:.55;margin:18px 10px 8px}
.shead+.sl{margin-top:2px}
.grp{margin-top:14px;border-radius:20px;overflow:hidden;background:var(--surf)}
.sl+.grp,.shead+.grp{margin-top:0}
.li{display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:12px 16px;text-align:left;font-size:15px}
.li+.li,.li+.days{border-top:1px solid var(--line)}
button.li:active{background:var(--surf2)}
.k{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kk{flex:1;min-width:0}
.kk .k{white-space:normal}
.d{font-size:12px;line-height:1.35;margin-top:3px;opacity:.6;white-space:normal}
.v{display:flex;align-items:center;gap:6px;min-width:0;max-width:52%;font-size:14px;opacity:.6;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nv::after{content:"\\203A";flex:none;font-size:22px;line-height:1;opacity:.4;margin-left:-2px}
.sn{margin:8px 10px 0;font-size:12px;line-height:1.4;opacity:.6}
.sn.mid{text-align:center;margin:14px 0 4px}
.chk{flex:none;opacity:0;color:var(--accent);font-size:17px}
.li.sel .chk{opacity:1}
.dot{display:inline-block;flex:none;width:8px;height:8px;border-radius:50%;background:#8e8e93}
.dot.ok{background:var(--ok)}
.dot.bad{background:var(--danger)}
#sheet input[type=text],#sheet input[type=number],#sheet select{min-width:0;padding:0;border:0;outline:0;background:transparent;color:inherit;font-size:15px;-webkit-appearance:none;appearance:none}
#sheet input[type=number]{-moz-appearance:textfield}
#sheet input[type=number]::-webkit-inner-spin-button{-webkit-appearance:none}
.inp{flex:1;text-align:right}
#sheet select.r{flex:1;max-width:64%;margin-left:auto;text-align:right;text-align-last:right;opacity:.85}
#sheet select option{color:#111;background:#fff}
#sheet input::placeholder{color:inherit;opacity:.4}
.seg{position:relative;display:flex;gap:2px;padding:3px;border-radius:12px;background:var(--surf2);min-width:150px;--n:2;--i:0}
.seg::before{content:"";position:absolute;top:3px;bottom:3px;left:3px;width:calc((100% - 6px - (var(--n) - 1) * 2px) / var(--n));border-radius:9px;background:rgba(255,255,255,.2);box-shadow:0 1px 4px rgba(0,0,0,.28);transform:translateX(calc(var(--i) * (100% + 2px)));transition:transform .3s cubic-bezier(.3,1.25,.5,1)}
body.light .seg::before{background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.18)}
.seg button{position:relative;z-index:1;flex:1;padding:7px 10px;border-radius:9px;font-size:13px;opacity:.6;white-space:nowrap;transition:opacity .2s ease}
.seg button.on{opacity:1}
.sws{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:9px}
.sw{width:27px;height:27px;border-radius:50%;border:2px solid var(--line);transition:transform .15s ease}
.sw:active{transform:scale(.88)}
.sw.on{outline:2px solid var(--accent);outline-offset:2px}
.days{display:flex;gap:5px;padding:12px}
.dchip{flex:1;min-width:0;padding:10px 0;border-radius:11px;font-size:12px;text-align:center;background:var(--surf2);opacity:.7;transition:background .18s ease,opacity .18s ease,transform .12s ease}
.dchip:active{transform:scale(.94)}
.dchip.on{background:var(--accent);color:#fff;opacity:1}
.acts{display:flex;gap:10px;margin-top:16px}
.acts+.acts{margin-top:10px}
.bt{flex:1;padding:14px 10px;border-radius:15px;font-size:15px;text-align:center;background:var(--surf2);transition:transform .12s ease}
.bt:active{transform:scale(.97)}
.bt.pri{color:#fff;background:var(--accent);box-shadow:0 6px 18px rgba(77,141,247,.35)}
.bt.dng{color:var(--danger)}
.mini{flex:none;padding:6px 13px;border-radius:999px;font-size:13px;white-space:nowrap;color:var(--accent);background:rgba(77,141,247,.16)}
.trip{display:flex;gap:8px;padding:14px}
.trip>div{flex:1;text-align:center}
.trip select{width:100%;padding:8px 0;border-radius:10px;font-size:24px;text-align:center;text-align-last:center;background:var(--surf2)}
.trip i{display:block;margin-top:5px;font-style:normal;font-size:12px;opacity:.55}
.tonebox{max-height:52vh;overflow-y:auto;margin:0 -6px;padding:0 6px;scrollbar-width:none}

/* ---- toast ---- */
#toast{position:fixed;left:50%;bottom:calc(100px + env(safe-area-inset-bottom,0px));transform:translate(-50%,12px);z-index:70;display:flex;align-items:center;gap:12px;max-width:min(92vw,420px);padding:11px 18px;border-radius:999px;
  background:var(--pop);color:inherit;-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);border:1px solid var(--line);box-shadow:0 10px 30px rgba(0,0,0,.3);font-size:14px;line-height:1.3;opacity:0;pointer-events:none;transition:opacity .25s ease,transform .25s ease}
#toast.show{opacity:1;transform:translate(-50%,0);pointer-events:auto}
#toast .tact{background:none;border:0;color:var(--accent);padding:0;font-size:14px;white-space:nowrap}

/* ---- widgets tab: designs are drawn by designs.js ---- */
.wgg{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.wgt{position:relative;container-type:size;aspect-ratio:1/1;display:flex;align-items:center;justify-content:center;border-radius:26px;background:#1c1d24;color:#fff;overflow:hidden;cursor:pointer;transition:transform .14s ease}
.wgt:active{transform:scale(.97)}
.wgt.w2{grid-column:span 2;aspect-ratio:2/1}
.wgt.tall{grid-column:span 2;aspect-ratio:5/4}
.wgt svg{display:block;overflow:visible}
.wcol{display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%;height:100%}
.wrow{display:flex;align-items:center;justify-content:center}
.wcg{display:grid;grid-template-columns:repeat(7,1fr);font-size:5.6cqmin;text-align:center;row-gap:1.4cqmin}
.wcg i{font-style:normal;opacity:.55;padding-bottom:1cqmin}
.wcg span{aspect-ratio:1/1;display:flex;align-items:center;justify-content:center}
#sheet .wgt{width:100%;cursor:default}
#wgFull{position:fixed;top:0;left:0;right:0;bottom:0;z-index:90;display:none;align-items:center;justify-content:center;background:#000}
#wgFull.open{display:flex}
#wgFull .wgt{width:min(96vw,96vh);cursor:default}
#wgFull .wgt.w2,#wgFull .wgt.tall{width:96vw}

@media (prefers-reduced-motion:reduce){#sheet.open,#sheet.open.closing,#sheet.stag>*,.pg.active,.acard,.lpr,#alert .ico{animation:none}.swhero,.swmini,#fab,#menu{transition:none}}
`;
  const st = document.createElement('style');
  st.id = 'clockCss';
  st.textContent = css;
  document.head.appendChild(st);
}

/* ==========================================================================
   4. STORAGE
   ========================================================================== */
function readJson(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
function writeJson(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }

// alarm: { id, time 'HH:MM', on, days [0-6 Sun-Sat] (empty = once), label, last, sn, sc, at }
// sn = snooze minutes (0 = none), sc = max snoozes (0 = unlimited)
function loadAlarms() {
  const a = readJson(AKEY);
  if (!Array.isArray(a)) return [];
  a.forEach(function (x) {
    if (!Array.isArray(x.days)) x.days = x.daily === false ? [] : ALL_DAYS.slice();
    delete x.daily;
  });
  return a;
}
function saveAlarms() { writeJson(AKEY, alarms); schedSoon(); }
function refreshAlarms() { saveAlarms(); renderAlarms(); }

function loadGlobal() {
  const g = {
    bg: '#000000', bgLight: '#f2f2f7', theme: 'dark', awake: false,
    alarmTone: 't31', timerTone: 't43', swTone: 'off', customName: '', alarmFmt: '12',
    snoozeMin: 5, snoozeMax: 3, wgFmt: '24',
    ringMin: 5, stopWith: 'button', preNotify: true, gradual: true,
    hapUi: true, hapAlarm: true, hapTimer: true
  };
  const s = readJson(GKEY);
  return s && typeof s === 'object' ? Object.assign(g, s) : g;
}
function saveGlobal() { writeJson(GKEY, globalSet); }

function loadPresets() {
  const p = readJson(PKEY);
  if (Array.isArray(p)) return p;
  return [
    { id: 'p1', name: 'Brush teeth', s: 120 },
    { id: 'p2', name: 'Face mask', s: 900 },
    { id: 'p3', name: 'Boil eggs', s: 600 },
    { id: 'p4', name: 'Nap', s: 1800 }
  ];
}
function savePresets() { writeJson(PKEY, presets); }
function saveTm() { writeJson(TKEY, tm); schedSoon(); }

// IndexedDB keeps the custom tone file
function idbRun(mode, fn) {
  return new Promise(function (res, rej) {
    const r = indexedDB.open('clockTones', 1);
    r.onupgradeneeded = function () { r.result.createObjectStore('t'); };
    r.onerror = function () { rej(r.error); };
    r.onsuccess = function () {
      const tx = r.result.transaction('t', mode);
      const req = fn(tx.objectStore('t'));
      tx.oncomplete = function () { res(req ? req.result : undefined); };
      tx.onerror = function () { rej(tx.error); };
    };
  });
}
function idbGet(k) { return idbRun('readonly', function (s) { return s.get(k); }).then(function (v) { return v || null; }); }
function idbSet(k, v) { return idbRun('readwrite', function (s) { return s.put(v, k); }); }
function idbDel(k) { return idbRun('readwrite', function (s) { return s.delete(k); }); }

/* ==========================================================================
   5. SHEETS, UI BLOCKS & TONES
   ========================================================================== */
function openSheet(html, kind, origin) {
  clearTimeout(closeTimer);
  const wasOpen = sheet.classList.contains('open') && !sheet.classList.contains('closing');
  sheet.classList.remove('closing');
  sheet.dataset.kind = kind || '';
  sheet.innerHTML = html;
  sheet.scrollTop = 0;
  sheet.classList.toggle('stag', !wasOpen);
  if (!wasOpen) {
    sheet.classList.remove('open');
    // measure the (hidden) sheet so the pop animation grows from the tapped point
    sheet.style.display = 'block';
    sheet.style.visibility = 'hidden';
    const r = sheet.getBoundingClientRect();
    sheet.style.display = '';
    sheet.style.visibility = '';
    sheet.style.transformOrigin = origin
      ? Math.max(0, Math.min(r.width, origin.x - r.left)) + 'px ' + Math.max(0, Math.min(r.height, origin.y - r.top)) + 'px'
      : '50% 50%';
  }
  sheet.classList.add('open');
  overlay.classList.add('open');
  $('menu').classList.toggle('open', kind === 'settings');
}

function closeSheet() {
  stopPreview();
  overlay.classList.remove('open');
  $('menu').classList.remove('open');
  if (!sheet.classList.contains('open') || sheet.classList.contains('closing')) return;
  sheet.classList.add('closing');
  clearTimeout(closeTimer);
  closeTimer = setTimeout(function () { sheet.classList.remove('open', 'closing'); }, 180);
}

function head(title, backId) {
  return '<div class="shead">' + (backId ? '<button class="back" id="' + backId + '" aria-label="Back">&#8249;</button>' : '') +
    '<div class="stitle">' + title + '</div></div>';
}
function sec(label, inner, note) {
  return (label ? '<div class="sl">' + label + '</div>' : '') + '<div class="grp">' + inner + '</div>' + (note ? '<div class="sn">' + note + '</div>' : '');
}
function finishSheet(backId, backFn) {
  if (backId && $(backId)) $(backId).onclick = backFn;
  if ($('done')) $('done').onclick = closeSheet;
}
function seg(id, opts, cur) {
  let idx = 0;
  opts.forEach(function (o, i) { if (String(o[0]) === String(cur)) idx = i; });
  return '<div class="seg" id="' + id + '" style="--n:' + opts.length + ';--i:' + idx + '">' + opts.map(function (o, i) {
    return '<button data-v="' + o[0] + '"' + (i === idx ? ' class="on"' : '') + '>' + o[1] + '</button>';
  }).join('') + '</div>';
}
function swatches(id, list, cur) {
  return '<div class="sws" id="' + id + '">' + list.map(function (b) {
    const on = String(b[0]).toLowerCase() === String(cur).toLowerCase();
    return '<button class="sw' + (on ? ' on' : '') + '" data-v="' + b[0] + '" aria-label="' + b[1] + '" style="background:' + b[0] + '"></button>';
  }).join('') + '</div>';
}
function toggleRow(id, label, on, desc) {
  return '<button class="li" id="' + id + '"><div class="kk"><div class="k">' + label + '</div>' +
    (desc ? '<div class="d">' + desc + '</div>' : '') + '</div><span class="tg' + (on ? ' on' : '') + '"></span></button>';
}
function navRow(attrs, label, value) {
  return '<button class="li nv" ' + attrs + '><span class="k">' + label + '</span>' + (value ? '<span class="v">' + value + '</span>' : '') + '</button>';
}
function chipRow(id, list, cur) {
  return '<div class="days" id="' + id + '">' + list.map(function (c) {
    return '<button class="dchip' + (String(c[0]) === String(cur) ? ' on' : '') + '" data-v="' + c[0] + '">' + c[1] + '</button>';
  }).join('') + '</div>';
}
// segmented toggle / swatch row: marks the tapped button, moves the pill, reports its value
function pick(id, fn) {
  const box = $(id);
  if (!box) return;
  box.onclick = function (e) {
    const b = hit(e, '[data-v]');
    if (!b) return;
    const all = Array.prototype.slice.call(box.querySelectorAll('[data-v]'));
    all.forEach(function (x) { x.classList.toggle('on', x === b); });
    if (box.classList.contains('seg')) box.style.setProperty('--i', all.indexOf(b));
    fn(b.dataset.v);
  };
}
function bindToggle(id, on, fn) {
  const row = $(id);
  if (!row) return;
  row.onclick = function () {
    on = !on;
    row.querySelector('.tg').classList.toggle('on', on);
    fn(on);
  };
}

/* ---- snooze fields (Settings + alarm editor) ---- */
const SN_MIN = [[0, 'Off'], [1, '1'], [5, '5'], [10, '10'], [15, '15'], [30, '30']];
const SN_CNT = [[1, '1'], [2, '2'], [3, '3'], [5, '5'], [0, '&infin;']];

function snoozeHtml(sn, sc) {
  return sec('Snooze',
    '<div class="li"><span class="k">Length (minutes)</span><input type="number" id="snMin" class="inp" min="0" max="120" inputmode="numeric" value="' + sn + '"></div>' +
    chipRow('snMinC', SN_MIN, sn) +
    '<div class="li"><span class="k">Max snoozes</span><input type="number" id="snCnt" class="inp" min="0" max="99" inputmode="numeric" value="' + sc + '"></div>' +
    chipRow('snCntC', SN_CNT, sc),
    'Type any number. 0 minutes = no snooze. 0 snoozes = unlimited.');
}
function readSnooze() { return { sn: clampN($('snMin').value, 0, 120), sc: clampN($('snCnt').value, 0, 99) }; }
function bindSnooze(fn) {
  [['snMin', 'snMinC'], ['snCnt', 'snCntC']].forEach(function (p) {
    function mark() {
      const v = String(clampN($(p[0]).value, 0, 999));
      each($(p[1]).querySelectorAll('[data-v]'), function (b) { b.classList.toggle('on', b.dataset.v === v); });
    }
    $(p[1]).onclick = function (e) {
      const b = hit(e, '[data-v]');
      if (!b) return;
      $(p[0]).value = b.dataset.v;
      mark(); haptic(6);
      if (fn) fn(readSnooze());
    };
    $(p[0]).oninput = function () { mark(); if (fn) fn(readSnooze()); };
  });
}

/* ---- wheels ---- */
function rowH(el) { return Number(el.dataset.h) || AW_H; }
function wpos(el) { return Math.max(0, Math.min(el.children.length - 1, Math.round(el.scrollTop / rowH(el)))); }

function wheelCol(id, items, idx, h) {
  return '<div class="awc" id="' + id + '" data-h="' + (h || AW_H) + '">' + items.map(function (t, i) {
    return '<div class="awi' + (i === idx ? ' sel' : '') + '" data-i="' + i + '">' + t + '</div>';
  }).join('') + '</div>';
}
function markWheel(el, idx) { each(el.children, function (c, n) { c.classList.toggle('sel', n === idx); }); }
function setWheel(el, idx) {
  if (!el) return;
  el.scrollTop = idx * rowH(el);
  markWheel(el, idx);
}
// cb (optional) runs shortly after a wheel stops
function initWheels(root, cb) {
  each(root.querySelectorAll('.awc'), function (el) {
    const cur = el.querySelector('.sel');
    let last = cur ? Number(cur.dataset.i) : 0;
    let t = null;
    el.scrollTop = last * rowH(el);
    el.addEventListener('scroll', function () {
      const i = wpos(el);
      if (i !== last) { last = i; markWheel(el, i); haptic(6); }
      if (cb) { clearTimeout(t); t = setTimeout(cb, 120); }
    }, { passive: true });
    el.onclick = function (e) {
      const it = hit(e, '.awi');
      if (it) el.scrollTo({ top: Number(it.dataset.i) * rowH(el), behavior: 'smooth' });
    };
  });
}

/* ---- tones ----
   50 built-in tones are drawn by the browser into a small WAV file and played
   with a normal <audio> element (so a ringing alarm keeps the audio focus).
   S(notes, step, length) builds a note list: [midi, start s, length s].
   w = wave, ov = [overtone ratio, gain], env = 'soft', g0 = loudness          */
function S(m, step, dur) {
  return m.map(function (x, i) { return [x, +(i * step).toFixed(2), dur]; });
}

const TONE_GROUPS = ['Classic bells', 'Soft & calm', 'Bright morning', 'Melody', 'Digital'];
const TONE_DEFS = [
  { name: 'Church Bell', ov: [2.4, .35], n: S([67, 67, 67], .9, 1.2) },
  { name: 'Temple Bell', ov: [2.76, .4], n: S([72, 79], .7, 1.2) },
  { name: 'Wind Chimes', ov: [2.76, .4], n: S([88, 84, 91, 86, 93], .28, .9) },
  { name: 'Crystal Bell', ov: [3, .25], n: S([91, 95, 98, 95], .2, .6) },
  { name: 'Grandfather Clock', ov: [2, .3], n: S([64, 60, 62, 55], .6, .8) },
  { name: 'Doorbell', ov: [2.4, .3], n: S([76, 72], .6, .9) },
  { name: 'Glass Bells', ov: [4, .2], n: S([84, 88, 91, 96], .18, .6) },
  { name: 'Carillon', ov: [2.76, .35], n: S([72, 76, 79, 84, 79, 76, 72], .22, .5) },
  { name: 'Tower Bell', ov: [2, .4], n: S([55, 55, 55, 55], .9, 1.2) },
  { name: 'Silver Bells', ov: [3, .3], n: S([88, 88, 91, 88, 95], .22, .5) },
  { name: 'Morning Dew', env: 'soft', n: S([72, 76, 79, 84], .5, .6) },
  { name: 'Slow Rise', env: 'soft', n: S([67, 72, 76, 79], .5, .7) },
  { name: 'Calm Waves', env: 'soft', n: S([69, 72, 76, 72], .6, .7) },
  { name: 'Gentle Light', env: 'soft', ov: [2, .2], n: S([76, 79, 83], .5, .8) },
  { name: 'Lullaby', env: 'soft', n: S([72, 76, 72, 67, 72], .5, .6) },
  { name: 'Cloud Drift', env: 'soft', n: S([79, 76, 72], .6, .8) },
  { name: 'Still Water', env: 'soft', n: S([64, 71, 76], .7, .9) },
  { name: 'Moon Glow', env: 'soft', ov: [1.5, .3], n: S([67, 74, 79], .7, 1) },
  { name: 'Soft Piano', ov: [2, .2], n: S([72, 76, 79, 76], .4, .5) },
  { name: 'Dawn Breeze', env: 'soft', n: S([84, 81, 79, 76], .5, .6) },
  { name: 'Sunrise', w: 'triangle', n: S([72, 76, 79, 84], .2, .25) },
  { name: 'Good Morning', ov: [2, .3], n: S([76, 79, 83, 84], .25, .35) },
  { name: 'Sunny Day', w: 'triangle', n: S([72, 76, 79, 84, 79, 84], .2, .2) },
  { name: 'Fresh Start', ov: [3, .25], n: S([79, 83, 86, 91], .15, .3) },
  { name: 'Birdsong', n: S([91, 95, 93, 98, 95], .12, .12) },
  { name: 'Happy Ding', ov: [2.76, .3], n: S([88, 91, 95], .2, .4) },
  { name: 'Spring', w: 'triangle', n: S([74, 78, 81, 86], .18, .25) },
  { name: 'Daybreak', ov: [2, .3], n: S([67, 72, 76, 79, 84], .22, .35) },
  { name: 'Golden Hour', w: 'triangle', n: S([69, 73, 76, 81, 76], .25, .3) },
  { name: 'Cheerful', w: 'triangle', n: S([79, 84, 79, 84, 88], .15, .2) },
  { name: 'Marimba', ov: [4, .3], n: S([76, 79, 83, 79, 76, 79, 83, 88], .12, .3) },
  { name: 'Waltz', ov: [2, .2], n: S([72, 76, 79, 84], .45, .4) },
  { name: 'Music Box', ov: [3, .3], n: S([84, 88, 91, 88, 84, 79, 84], .2, .35) },
  { name: 'Harp', ov: [2, .25], n: S([60, 64, 67, 72, 76, 79, 84], .1, .5) },
  { name: 'Ode', ov: [2, .2], n: S([76, 76, 77, 79, 79, 77, 76, 74], .3, .25) },
  { name: 'Little Box', ov: [3, .25], n: S([79, 76, 72, 79, 76, 72], .3, .35) },
  { name: 'Rising Scale', w: 'triangle', n: S([60, 62, 64, 65, 67, 69, 71, 72], .12, .2) },
  { name: 'Echo', ov: [2, .3], n: S([84, 84, 79, 79, 84], .3, .3) },
  { name: 'Fanfare', w: 'triangle', n: S([72, 72, 72, 79], .2, .25) },
  { name: 'Canon', ov: [2, .2], n: S([74, 69, 71, 66, 67, 62, 67, 69], .3, .35) },
  { name: 'Beep', w: 'square', g0: .1, n: S([81, 81, 81], .25, .12) },
  { name: 'Pulse', w: 'square', g0: .1, n: S([76, 76], .2, .1) },
  { name: 'Radar', env: 'soft', n: S([84, 88, 84, 88, 91], .26, .22) },
  { name: 'Sonar', n: S([79, 79], 1, .4) },
  { name: 'Alert', w: 'square', g0: .1, n: S([84, 79, 84, 79], .2, .15) },
  { name: 'Sweep', w: 'triangle', n: S([72, 76, 79, 84, 88, 91], .1, .15) },
  { name: 'Ping', ov: [2, .3], n: S([91, 91], .35, .15) },
  { name: 'Chirp', w: 'triangle', n: S([88, 95, 88, 95], .12, .1) },
  { name: 'Laser', w: 'triangle', n: S([96, 91, 86, 81, 76], .08, .1) },
  { name: 'Tick Tock', w: 'square', g0: .08, n: S([84, 79, 84, 79], .4, .06) }
];
const TONES = TONE_DEFS.map(function (d, i) { return Object.assign({ id: 't' + (i + 1), g: Math.floor(i / 10) }, d); });

const TONE_KINDS = {
  alarm: { key: 'alarmTone', label: 'Alarm', title: 'Alarm tone' },
  timer: { key: 'timerTone', label: 'Timer', title: 'Timer tone' },
  sw: { key: 'swTone', label: 'Stopwatch lap', title: 'Stopwatch tone' }
};

const SILENCE = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAAA=';
const toneUrls = {};
let toneEl = null;
let toneSeq = 0;

function toneById(id) {
  for (let i = 0; i < TONES.length; i++) if (TONES[i].id === id) return TONES[i];
  return TONES[0];
}
function toneName(id) {
  if (id === 'off') return 'Off';
  if (id === 'custom') return globalSet.customName || 'Custom tone';
  return toneById(id).name;
}
// the first tap on the page "unlocks" audio so later alarms are allowed to play
function unlockAudio() {
  try { const a = new Audio(SILENCE); a.volume = 0.01; a.play().catch(function () {}); } catch (e) {}
}

function voice(ctx, out, t0, midi, d, tone) {
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  const peak = tone.g0 || 0.3;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  if (tone.env === 'soft') {
    g.gain.linearRampToValueAtTime(peak, t0 + 0.04);
    g.gain.setValueAtTime(peak, t0 + Math.max(0.05, d * 0.5));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.15);
  } else {
    g.gain.linearRampToValueAtTime(peak, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.25);
  }
  g.connect(out);
  const o = ctx.createOscillator();
  o.type = tone.w || 'sine';
  o.frequency.value = f;
  o.connect(g);
  o.start(t0);
  o.stop(t0 + d + 0.3);
  if (tone.ov) {
    const o2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    o2.type = 'sine';
    o2.frequency.value = f * tone.ov[0];
    g2.gain.value = tone.ov[1];
    o2.connect(g2);
    g2.connect(g);
    o2.start(t0);
    o2.stop(t0 + d + 0.3);
  }
}

function wavUrl(buf) {
  const d = buf.getChannelData(0);
  const n = d.length;
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  function w(o, s) { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, d[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 32768 : s * 32767, true);
  }
  return URL.createObjectURL(new Blob([v], { type: 'audio/wav' }));
}

function toneUrl(id) {
  if (toneUrls[id]) return Promise.resolve(toneUrls[id]);
  if (id === 'custom') {
    return idbGet('custom').then(function (data) { return data ? (toneUrls.custom = URL.createObjectURL(new Blob([data]))) : null; });
  }
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Off) return Promise.resolve(null);
  const t = toneById(id);
  let end = 0;
  t.n.forEach(function (x) { end = Math.max(end, x[1] + x[2]); });
  const rate = 32000;
  const ctx = new Off(1, Math.ceil((end + 1.1) * rate), rate);
  t.n.forEach(function (x) { voice(ctx, ctx.destination, 0.02 + x[1], x[0], x[2], t); });
  return ctx.startRendering().then(function (buf) { return (toneUrls[id] = wavUrl(buf)); });
}

function stopTone() {
  toneSeq++;
  if (toneEl) { try { toneEl.pause(); } catch (e) {} toneEl = null; }
}

// resolves true when the sound really started; quiet = start at low volume (gradual alarm)
function playTone(id, loop, quiet) {
  stopTone();
  const my = toneSeq;
  return toneUrl(id).then(function (url) {
    if (my !== toneSeq) return false;
    if (!url) return id === 'custom' ? playTone(TONES[0].id, loop, quiet) : false;
    const a = new Audio(url);
    a.loop = !!loop;
    if (quiet) a.volume = 0.1;
    toneEl = a;
    return a.play().then(function () { return true; });
  }).catch(function () { return false; });
}

function stopPreview() { if (!ringOn) stopTone(); }

// gradual alarm volume: 10% -> 100% over 30 seconds
function rampVolume() {
  clearInterval(rampTimer);
  const t0 = Date.now();
  rampTimer = setInterval(function () {
    if (!toneEl || !ringOn) { clearInterval(rampTimer); return; }
    const f = Math.min(1, (Date.now() - t0) / 30000);
    try { toneEl.volume = 0.1 + 0.9 * f; } catch (e) {}
    if (f >= 1) clearInterval(rampTimer);
  }, 500);
}

function openToneSheet(kind) {
  const info = TONE_KINDS[kind];
  const key = info.key;
  const row = function (id, name) {
    return '<button class="li" data-id="' + id + '"><span class="k">' + name + '</span><span class="chk">&#10003;</span></button>';
  };
  let h = head(info.title, 'tnBack') + '<div class="tonebox">';
  if (kind === 'sw') h += sec('', row('off', 'Off'));
  TONE_GROUPS.forEach(function (gn, gi) {
    h += sec(gn, TONES.filter(function (t) { return t.g === gi; }).map(function (t) { return row(t.id, esc(t.name)); }).join(''));
  });
  h += sec('Custom', row('custom', '<span id="tnName"></span>')) +
    '<div class="acts"><button class="bt" id="tnPick">Choose audio file</button><button class="bt dng" id="tnDel">Remove</button></div>' +
    '<input type="file" id="tnFile" accept="audio/*" style="display:none"></div>' +
    '<div class="acts"><button class="bt pri" id="done">Done</button></div>';
  openSheet(h, 'settings');

  function draw() {
    const cur = globalSet[key];
    const has = !!globalSet.customName;
    $('tnName').textContent = has ? globalSet.customName : 'No file chosen';
    $('tnDel').style.display = has ? '' : 'none';
    each(sheet.querySelectorAll('.li[data-id]'), function (r) { r.classList.toggle('sel', r.dataset.id === cur); });
  }
  draw();

  function choose(id) {
    globalSet[key] = id;
    saveGlobal(); draw();
    if (id === 'off') stopPreview();
    else if (!ringOn) playTone(id, false);
  }
  function chooseFile() { unlockAudio(); $('tnFile').click(); }

  each(sheet.querySelectorAll('.li[data-id]'), function (r) {
    r.onclick = function () {
      if (r.dataset.id === 'custom' && !globalSet.customName) { chooseFile(); return; }
      choose(r.dataset.id);
    };
  });
  $('tnPick').onclick = chooseFile;
  $('tnFile').onchange = function (e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) { toast('File is too big (max 8 MB)'); return; }
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    f.arrayBuffer().then(function (buf) {
      return new Off(1, 1, 44100).decodeAudioData(buf.slice(0)).then(function () { return idbSet('custom', buf); });
    }).then(function () {
      delete toneUrls.custom;
      globalSet.customName = f.name.length > 30 ? f.name.slice(0, 27) + '...' : f.name;
      choose('custom');
    }).catch(function () { toast('This file cannot be played'); });
  };
  $('tnDel').onclick = function () {
    idbDel('custom').catch(function () {});
    delete toneUrls.custom;
    globalSet.customName = '';
    if (globalSet.alarmTone === 'custom') globalSet.alarmTone = 't31';
    if (globalSet.timerTone === 'custom') globalSet.timerTone = 't43';
    if (globalSet.swTone === 'custom') globalSet.swTone = 'off';
    saveGlobal(); stopPreview(); draw();
  };
  finishSheet('tnBack', function () { openSettings(); });
}

/* ==========================================================================
   6. ALARMS
   ========================================================================== */
function alarmFmt() { return globalSet.alarmFmt === '24' ? '24' : '12'; }

function parseTime(t) {
  const p = String(t).split(':');
  return { h: Number(p[0]) || 0, m: Number(p[1]) || 0 };
}
function fmtClock(t, fmt) {
  const x = parseTime(t);
  if (fmt === '24') return pad(x.h) + ':' + pad(x.m);
  return ((x.h % 12) || 12) + ':' + pad(x.m) + ' ' + (x.h >= 12 ? 'PM' : 'AM');
}
// typed alarm time: "7:30 pm", "19:45", "730", "7 am", Bangla digits too
function parseTyped(s) {
  s = bnDigits(s).trim().toLowerCase().replace(/\./g, '');
  const m = /^(\d{1,2})(?:[:\s]?(\d{2}))?\s*(am|pm|a|p)?$/.exec(s);
  if (!m) return null;
  let h = +m[1];
  const mi = m[2] ? +m[2] : 0;
  if (mi > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3].charAt(0) === 'p' ? 12 : 0);
  } else if (h > 23) return null;
  return { h: h, m: mi };
}

function repeatText(days) {
  const d = days.slice().sort(function (a, b) { return a - b; });
  if (!d.length) return 'Once';
  if (d.length === 7) return 'Every day';
  return d.map(function (x) { return DAYS[x]; }).join(' ');
}

// if the chosen time is only a moment in the past, do not ring right away
function lateGuard(t) {
  const now = new Date();
  const x = parseTime(t);
  const late = now.getHours() * 60 + now.getMinutes() - (x.h * 60 + x.m);
  return (late >= 0 && late <= 2) ? dayKey(now) + t : '';
}
function sortAlarms() { alarms.sort(function (x, y) { return x.time < y.time ? -1 : 1; }); }

// a once-alarm remembers its exact time (at); repeating alarms do not need it
function arm(a) {
  delete a.at;
  if (!a.days.length) a.at = nextAlarmTime(a);
}

function nextAlarmTime(a) {
  if (!a.days.length && a.at) return a.at > Date.now() ? a.at : 0;
  const x = parseTime(a.time);
  const now = new Date();
  for (let i = 0; i < 8; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, x.h, x.m, 0, 0);
    if (d <= now) continue;
    if (!a.days.length || a.days.indexOf(d.getDay()) > -1) return d.getTime();
  }
  return 0;
}

function renderAlarmSub() {
  const el = $('aSub');
  if (!el) return;
  let best = 0;
  alarms.forEach(function (a) {
    if (!a.on) return;
    const t = nextAlarmTime(a);
    if (t && (!best || t < best)) best = t;
  });
  let txt = 'All alarms turned off';
  if (best) {
    const m = Math.max(1, Math.ceil((best - Date.now()) / 60000));
    const d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), mi = m % 60;
    txt = 'Rings in ' + [d ? d + ' d' : '', h ? h + ' h' : '', mi ? mi + ' min' : ''].filter(Boolean).join(' ');
  }
  if (txt !== lastAlarmSub) { lastAlarmSub = txt; el.textContent = txt; }
}

function renderAlarms() {
  const box = $('alarmList');
  if (!box) return;
  const fmt = alarmFmt();
  if (!alarms.length) {
    box.innerHTML = '<div class="none">No alarms yet.<br>Tap + or a quick alarm below.</div>';
  } else {
    box.innerHTML = alarms.map(function (a, i) {
      const x = parseTime(a.time);
      const t = fmt === '24' ? pad(x.h) + ':' + pad(x.m)
        : ((x.h % 12) || 12) + ':' + pad(x.m) + '<small>' + (x.h >= 12 ? 'PM' : 'AM') + '</small>';
      return '<div class="acard' + (a.on ? '' : ' off') + '" data-id="' + esc(a.id) + '" style="animation-delay:' + Math.min(i, 8) * 40 + 'ms">' +
        '<div class="ainfo"><div class="atime">' + t + '</div>' +
        '<div class="adesc">' + repeatText(a.days) + ' | ' + esc(a.label || 'Alarm') + '</div></div>' +
        '<button class="tg' + (a.on ? ' on' : '') + '" aria-label="On or off"></button></div>';
    }).join('');
  }
  renderAlarmPresets();
  lastAlarmSub = '';
  renderAlarmSub();
}

// quick alarms: tap to add
function renderAlarmPresets() {
  const box = $('aPresetList');
  if (!box) return;
  const fmt = alarmFmt();
  box.innerHTML = ALARM_PRESETS.map(function (p, i) {
    return '<div class="pcard2 apre" data-i="' + i + '"><span class="pn">' + esc(p.label) + '<small>' + repeatText(p.days) + '</small></span>' +
      '<span class="pd">' + fmtClock(p.time, fmt) + '</span><button class="px" aria-label="Add" tabindex="-1">+</button></div>';
  }).join('');
}

function onAlarmPresetClick(e) {
  const c = hit(e, '.apre');
  const p = c ? ALARM_PRESETS[Number(c.dataset.i)] : null;
  if (!p) return;
  const na = {
    id: 'a' + Date.now(), time: p.time, on: true, days: p.days.slice(), label: p.label,
    sn: globalSet.snoozeMin, sc: globalSet.snoozeMax, last: lateGuard(p.time)
  };
  arm(na);
  alarms.push(na);
  sortAlarms();
  refreshAlarms();
  haptic(10);
  maybeAskNotifications();
  toast('Alarm added \u00b7 ' + fmtClock(p.time, alarmFmt()), { action: { label: 'Edit', fn: function () { openAlarmSheet(na); } } });
}

function onAlarmListClick(e) {
  const c = hit(e, '.acard');
  if (!c) return;
  const a = alarms.find(function (x) { return x.id === c.dataset.id; });
  if (!a) return;
  const t = hit(e, '.tg');
  if (!t) { openAlarmSheet(a, pt(e)); return; }
  a.on = !a.on;
  if (a.on) a.last = lateGuard(a.time);
  arm(a);
  saveAlarms();
  t.classList.toggle('on', a.on);
  c.classList.toggle('off', !a.on);
  renderAlarmSub();
  haptic(10);
  if (a.on) maybeAskNotifications();
}

function wheelsHtml(fmt, h, m) {
  const hours = [], mins = [];
  let i;
  if (fmt === '24') for (i = 0; i < 24; i++) hours.push(pad(i));
  else for (i = 1; i <= 12; i++) hours.push(String(i));
  for (i = 0; i < 60; i++) mins.push(pad(i));
  const hi = fmt === '24' ? h : ((h % 12) || 12) - 1;
  return '<div class="aw"><div class="awband"></div>' + wheelCol('awH', hours, hi) + '<div class="awsep">:</div>' + wheelCol('awM', mins, m) +
    (fmt === '24' ? '' : wheelCol('awP', ['AM', 'PM'], h >= 12 ? 1 : 0)) + '</div>';
}
function readWheelTime(fmt) {
  const hi = wpos($('awH'));
  const m = wpos($('awM'));
  if (fmt === '24') return { h: hi, m: m };
  return { h: ((hi + 1) % 12) + (wpos($('awP')) === 1 ? 12 : 0), m: m };
}

// new alarm (a = null) or edit an existing one
function openAlarmSheet(a, origin) {
  const isNew = !a;
  const fmt = alarmFmt();
  const days = (a ? a.days : ALL_DAYS).slice();
  const t = parseTime(a ? a.time : '07:00');
  const sn = a && a.sn != null ? a.sn : globalSet.snoozeMin;
  const sc = a && a.sc != null ? a.sc : globalSet.snoozeMax;

  const h = head(isNew ? 'New alarm' : 'Edit alarm') +
    '<div id="awBox">' + wheelsHtml(fmt, t.h, t.m) + '</div>' +
    sec('Details',
      '<div class="li"><span class="k">Label</span><input type="text" id="asLabel" class="inp" placeholder="Alarm" maxlength="30" value="' + esc(a ? a.label || '' : '') + '"></div>' +
      '<div class="li"><span class="k">Type time</span><input type="text" id="asType" class="inp" placeholder="7:30 pm or 19:45" maxlength="10" autocomplete="off"></div>') +
    sec('Repeat', '<div class="days" id="asDays">' + DAYS.map(function (n, i) {
      return '<button class="dchip' + (days.indexOf(i) > -1 ? ' on' : '') + '" data-d="' + i + '">' + n + '</button>';
    }).join('') + '</div>') +
    '<div class="sn mid" id="asRep"></div>' + snoozeHtml(sn, sc) +
    '<div class="acts"><button class="bt" id="asCancel">Cancel</button>' +
    (isNew ? '' : '<button class="bt dng" id="asDel">Delete</button>') + '<button class="bt pri" id="asSave">Save</button></div>';
  openSheet(h, 'alarm', origin);
  initWheels($('awBox'));
  bindSnooze();

  function drawRep() { $('asRep').textContent = repeatText(days); }
  drawRep();

  $('asDays').onclick = function (e) {
    const b = hit(e, '[data-d]');
    if (!b) return;
    const d = Number(b.dataset.d);
    const i = days.indexOf(d);
    if (i > -1) days.splice(i, 1); else days.push(d);
    b.classList.toggle('on', i < 0);
    drawRep(); haptic(6);
  };

  function applyTyped() {
    const v = $('asType').value.trim();
    if (!v) return true;
    const p = parseTyped(v);
    if (!p) { toast('Try 7:30 pm or 19:45'); return false; }
    $('awBox').innerHTML = wheelsHtml(fmt, p.h, p.m);
    initWheels($('awBox'));
    $('asType').value = '';
    haptic(8);
    return true;
  }
  $('asType').onchange = applyTyped;
  $('asType').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); applyTyped(); $('asType').blur(); } };

  $('asSave').onclick = function () {
    if (!applyTyped()) return;
    const x = readWheelTime(fmt);
    const s = readSnooze();
    const time = pad(x.h) + ':' + pad(x.m);
    const label = $('asLabel').value.trim();
    if (isNew) {
      const na = { id: 'a' + Date.now(), time: time, on: true, days: days.slice(), label: label, sn: s.sn, sc: s.sc, last: lateGuard(time) };
      arm(na);
      alarms.push(na);
    } else {
      a.time = time; a.label = label; a.days = days.slice(); a.sn = s.sn; a.sc = s.sc; a.on = true; a.last = lateGuard(time);
      arm(a);
    }
    sortAlarms(); refreshAlarms(); closeSheet();
    maybeAskNotifications();
  };
  const del = $('asDel');
  if (del) del.onclick = function () {
    alarms = alarms.filter(function (x) { return x !== a; });
    refreshAlarms(); closeSheet();
  };
  $('asCancel').onclick = closeSheet;
}

function alarmOff(id) {
  const a = alarms.find(function (x) { return x.id === id; });
  if (!a) return;
  a.on = false;
  refreshAlarms();
  toast('Alarm turned off');
}

// "Notify before ringing": 15 minutes before an alarm, once per ring time
function checkPre() {
  if (!globalSet.preNotify) return;
  const now = Date.now();
  alarms.forEach(function (a) {
    if (!a.on) return;
    const t = nextAlarmTime(a);
    const left = t - now;
    if (!t || left <= 0 || left > PRE_MS || preSent[a.id] === t) return;
    preSent[a.id] = t;
    const title = (a.label || 'Alarm') + ' ' + fmtClock(a.time, alarmFmt());
    const min = Math.ceil(left / 60000);
    toast(title + ' rings in ' + min + ' min', { ms: 9000, action: { label: 'Turn off', fn: function () { alarmOff(a.id); } } });
    if (document.hidden) {
      notify('Alarm in ' + min + ' min', title, 'pre-' + a.id, {
        requireInteraction: false, actions: [{ action: 'alarmoff', title: 'Turn off' }], data: { kind: 'pre', id: a.id }
      });
    }
  });
}

function checkAlarms() {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const dk = dayKey(now);
  const dow = now.getDay();
  alarms.forEach(function (a) {
    if (a.on && !a.days.length && a.at && Date.now() > a.at + 180000) {
      a.on = false;
      refreshAlarms();
      return;
    }
    const x = parseTime(a.time);
    const late = nowMin - (x.h * 60 + x.m);
    const today = !a.days.length || a.days.indexOf(dow) > -1;
    if (a.on && today && late >= 0 && late <= 2 && a.last !== dk + a.time) {
      a.last = dk + a.time;
      if (!a.days.length) a.on = false;
      refreshAlarms();
      startRing(alarmCtx(a, 0));
    }
  });
  if (snz && Date.now() >= snz.at) {
    const c = snz.ctx;
    setSnooze(null);
    startRing(c);
  }
  checkPre();
  renderAlarmSub();
}

/* ==========================================================================
   7. STOPWATCH
   Analog dial. Layout inside the face (300 x 300 units):
     - outer ring: seconds arc + ticks + numbers (every 5 s)
     - middle: digital time and the current lap
     - lower half: small 30-minute dial
   Page layout: dial (or small time) on top, lap header, then the lap list which
   fills ALL the remaining height down to the bottom edge of the screen. The play
   buttons and tab bar float above it. Swipe up: the dial folds into a small
   digital time so more laps fit. Swipe down / tap the small time / tap the lap
   header: back.
   ========================================================================== */
function swMs() { return sw.elapsed + (sw.running ? Date.now() - sw.start : 0); }

function fmtFull(ms) {
  const t = Math.floor(ms / 10);
  const h = Math.floor(t / 360000);
  return (h ? pad(h) + ':' : '') + pad(Math.floor(t / 6000) % 60) + ':' + pad(Math.floor(t / 100) % 60) + '.' + pad(t % 100);
}

const SUB_CY = 200;                       // centre of the small 30-minute dial
const SUB_R = 36;                         // its radius
function buildDial() {
  const g = $('dialTicks');
  if (!g) return;
  let s = '';
  for (let i = 0; i < 60; i++) {
    const big = i % 5 === 0;
    s += '<line x1="150" y1="15" x2="150" y2="' + (big ? 29 : 22) + '" stroke="currentColor" stroke-opacity="' + (big ? .9 : .25) +
      '" stroke-width="' + (big ? 3 : 1.8) + '" stroke-linecap="round" transform="rotate(' + (i * 6) + ' 150 150)"/>';
  }
  for (let k = 1; k <= 12; k++) {
    const a = k * 30 * Math.PI / 180;
    s += '<text x="' + (150 + 103 * Math.sin(a)).toFixed(1) + '" y="' + (150 - 103 * Math.cos(a) + 5.2).toFixed(1) +
      '" text-anchor="middle" font-size="15" font-weight="500" fill="currentColor" fill-opacity=".85">' + (k === 12 ? 60 : k * 5) + '</text>';
  }
  g.innerHTML = s;

  const cx = 150, cy = SUB_CY, r = SUB_R;
  let u = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="currentColor" stroke-opacity=".28" stroke-width="1"/>';
  for (let i = 0; i < 60; i++) {
    u += '<line x1="' + cx + '" y1="' + (cy - r + 1.5) + '" x2="' + cx + '" y2="' + (cy - r + (i % 5 === 0 ? 5.5 : 3.5)) + '" stroke="currentColor" stroke-opacity="' + (i % 5 === 0 ? .75 : .35) +
      '" stroke-width="1" transform="rotate(' + (i * 6) + ' ' + cx + ' ' + cy + ')"/>';
  }
  [[30, 0], [5, 60], [10, 120], [15, 180], [20, 240], [25, 300]].forEach(function (p) {
    const a = p[1] * Math.PI / 180;
    u += '<text x="' + (cx + 22 * Math.sin(a)).toFixed(1) + '" y="' + (cy - 22 * Math.cos(a) + 3).toFixed(1) +
      '" text-anchor="middle" font-size="8.5" font-weight="500" fill="currentColor" fill-opacity=".8">' + p[0] + '</text>';
  });
  $('dialSub').innerHTML = u;
}

function setGoIcon(id, running) {
  const go = $(id);
  if (!go) return;
  const k = running ? 'pause' : 'play';
  if (go.dataset.k !== k) {
    go.dataset.k = k;
    go.innerHTML = ICON[k];
    go.setAttribute('aria-label', running ? 'Pause' : 'Start');
  }
}

function renderSw() {
  const ms = swMs();
  const s = fmtFull(ms);
  if (s !== lastSw) {
    lastSw = s;
    const i = s.lastIndexOf(':') + 1;
    const a = s.slice(0, i), b = s.slice(i);
    const big = $('swBig');
    big.innerHTML = '<tspan>' + a + '</tspan><tspan style="fill:var(--accent)">' + b + '</tspan>';
    big.setAttribute('font-size', s.length > 8 ? 25 : 31);
    $('swMini').innerHTML = '<span>' + a + '</span><b>' + b + '</b>';
  }
  const n = sw.laps.length;
  const lt = fmtFull(ms - (n ? sw.laps[n - 1] : 0));
  const key = n + '|' + lt;
  if (key !== lastLapTxt) {
    lastLapTxt = key;
    $('swLapNow').textContent = lt;
    $('swLapTxt').textContent = n ? 'Lap ' + pad(n + 1) + '  ' + lt : '';
  }
  setGoIcon('swGo', sw.running);

  // seconds: blue arc grows around the ring and a dot marks the current second
  const frac = (ms % 60000) / 60000;
  const arc = $('dialArc');
  arc.style.strokeDashoffset = (ARC_LEN * (1 - frac)).toFixed(1);
  arc.style.opacity = ms > 0 ? 1 : 0;
  $('swHand').setAttribute('transform', 'rotate(' + (frac * 360).toFixed(2) + ' 150 150)');
  $('swMinHand').setAttribute('transform', 'rotate(' + ((ms % 1800000) / 1800000 * 360).toFixed(2) + ' 150 ' + SUB_CY + ')');
}

function setCompact(on) {
  if (on === swCompact || (on && !sw.laps.length)) return;
  swCompact = on;
  $('p-stopwatch').classList.toggle('compact', on);
  if (!on) $('lpList').scrollTop = 0;
  haptic(8);
}

// Lap | Lap time | Total. Newest on top. Shortest = red, longest = blue (2+ laps).
function renderLaps(fresh) {
  const list = $('lpList');
  const page = $('p-stopwatch');
  const n = sw.laps.length;
  page.classList.toggle('empty', n === 0);
  if (!n) {
    list.innerHTML = '';
    swCompact = false;
    page.classList.remove('compact');
    return;
  }
  const split = sw.laps.map(function (t, i) { return t - (i ? sw.laps[i - 1] : 0); });
  let lo = 0, hi = 0;
  split.forEach(function (v, i) {
    if (v < split[lo]) lo = i;
    if (v > split[hi]) hi = i;
  });
  let html = '';
  for (let i = n - 1; i >= 0; i--) {
    const cls = (n > 1 ? (i === lo ? ' fast' : (i === hi ? ' slow' : '')) : '') + (fresh && i === n - 1 ? ' new' : '');
    html += '<div class="lpr' + cls + '"><span>' + pad(i + 1) + '</span><span>+' + fmtFull(split[i]) + '</span><span>' + fmtFull(sw.laps[i]) + '</span></div>';
  }
  list.innerHTML = html;
  list.scrollTop = 0;
}

function lapNow() {
  if (swMs() <= 0) return;
  sw.laps.push(swMs());
  renderLaps(true); renderSw();
  haptic(10);
  if (globalSet.swTone !== 'off' && !ringOn) playTone(globalSet.swTone, false);
}

function initStopwatchGestures() {
  const page = $('p-stopwatch');
  const list = $('lpList');
  let y0 = 0, inList = false;

  page.addEventListener('touchstart', function (e) {
    y0 = e.touches[0].clientY;
    inList = !!hit(e, '#lpList');
  }, { passive: true });
  page.addEventListener('touchmove', function (e) {
    const dy = e.touches[0].clientY - y0;
    if (dy < -28) { setCompact(true); y0 = e.touches[0].clientY; }
    // swipe down: outside the lap list it always works, inside the list only at the very top
    else if (dy > 28 && (!inList || list.scrollTop <= 0)) { setCompact(false); y0 = e.touches[0].clientY; }
  }, { passive: true });
  page.addEventListener('wheel', function (e) {
    if (e.deltaY > 12) setCompact(true);
    else if (e.deltaY < -12 && list.scrollTop <= 0) setCompact(false);
  }, { passive: true });

  $('swMiniBox').onclick = function () { setCompact(false); };
  $('lpHead').onclick = function () { setCompact(!swCompact); };
  $('dialWrap').onclick = function () { setCompact(true); };
}

/* ==========================================================================
   8. TIMER, PRESETS & TYPED TIME
   ========================================================================== */
function tmLeft() { return tm.running ? Math.max(0, tm.endAt - Date.now()) : tm.remaining; }

function fmtTimer(ms) {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return (h ? pad(h) + ':' : '') + pad(m) + ':' + pad(s % 60);
}
function fmtHMS(s) { return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor((s % 3600) / 60)) + ':' + pad(s % 60); }

// typed timer: "1h 30m", "90s", "5:30" (min:sec), "1:30:00", "10" (minutes)
function parseDur(s) {
  s = bnDigits(s).toLowerCase().trim();
  let m = /^(\d{1,2}):(\d{1,2}):(\d{1,2})$/.exec(s);
  let sec = null;
  if (m) sec = +m[1] * 3600 + +m[2] * 60 + +m[3];
  else if ((m = /^(\d{1,3}):(\d{1,2})$/.exec(s))) sec = +m[1] * 60 + +m[2];
  else if (/^\d+$/.test(s)) sec = +s * 60;
  else {
    let t = 0;
    s.replace(/(\d+(?:\.\d+)?)\s*(h|m|s)[a-z]*/g, function (x, n, u) {
      t += n * { h: 3600, m: 60, s: 1 }[u];
      sec = t;
      return '';
    });
    if (sec != null) sec = Math.round(sec);
  }
  return sec == null ? null : Math.min(sec, 86399);
}

function wheelMs() { return (wpos($('tH')) * 3600 + wpos($('tM')) * 60 + wpos($('tS'))) * 1000; }

// the wheels changed: remember the chosen time
function readWheels() {
  if (tm.running || tm.remaining !== tm.total) return;
  const ms = wheelMs();
  tm.total = ms;
  tm.remaining = ms;
  saveTm();
}

function buildTimerWheels() {
  const num = function (n) { const a = []; for (let i = 0; i < n; i++) a.push(pad(i)); return a; };
  const total = Math.round(tm.total / 1000);
  $('tmPicker').innerHTML =
    wheelCol('tH', num(24), Math.floor(total / 3600) % 24, TW_H) + '<div class="awsep">:</div>' +
    wheelCol('tM', num(60), Math.floor((total % 3600) / 60), TW_H) + '<div class="awsep">:</div>' +
    wheelCol('tS', num(60), total % 60, TW_H);
  initWheels($('tmPicker'), readWheels);
}

function syncWheels() {
  const total = Math.round(tm.total / 1000);
  setWheel($('tH'), Math.floor(total / 3600) % 24);
  setWheel($('tM'), Math.floor((total % 3600) / 60));
  setWheel($('tS'), total % 60);
}

function renderTm() {
  const ms = tmLeft();
  const inRun = tm.running || tm.remaining !== tm.total;
  show('tmPicker', !inRun, 'flex');
  show('tmType', !inRun, 'flex');
  show('presetBox', !inRun);
  show('tmRun', inRun, 'flex');
  show('tmReset', inRun, 'flex');
  if (lastRun && !inRun) setTimeout(syncWheels, 30);
  lastRun = inRun;

  if (inRun) {
    const str = fmtTimer(ms);
    if (str !== lastTm) { lastTm = str; $('tmTime').textContent = str; }
    $('tmRing').style.strokeDashoffset = (RING_LEN * (1 - (tm.total ? ms / tm.total : 0))).toFixed(1);
  }
  const sub = tm.running ? 'Ends at ' + new Date(tm.endAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : (inRun ? 'Paused' : 'Set a time');
  if (sub !== lastTmSub) { lastTmSub = sub; $('tmSub').textContent = sub; }
  setGoIcon('tmGo', tm.running);

  if (tm.running && ms <= 0) {
    tm.running = false;
    tm.remaining = tm.total;
    saveTm(); renderTm();
    startRing({ kind: 'timer', id: '', title: 'Timer finished', tone: globalSet.timerTone, sn: 0, sc: 0, used: 0 });
  }
}

function timerGo() {
  unlockAudio();
  if (tm.running) {
    tm.remaining = tmLeft();
    tm.running = false;
  } else {
    if (tm.remaining === tm.total) {
      const ms = wheelMs();
      tm.total = ms;
      tm.remaining = ms;
    }
    if (tm.remaining <= 0) return;
    tm.endAt = Date.now() + tm.remaining;
    tm.running = true;
  }
  saveTm(); renderTm();
  if (tm.running) maybeAskNotifications();
}

function timerReset() {
  tm.running = false;
  tm.remaining = tm.total;
  saveTm(); renderTm();
}

function pickPreset(ms) {
  tm.running = false;
  tm.total = ms;
  tm.remaining = ms;
  saveTm(); renderTm(); syncWheels();
}

function timerTyped() {
  const input = $('tmTypeIn');
  const v = input.value.trim();
  if (!v) return;
  const s = parseDur(v);
  if (!s) { toast('Try 1h 30m, 90s or 5:30'); return; }
  pickPreset(s * 1000);
  input.value = '';
  input.blur();
  toast('Timer set \u00b7 ' + fmtHMS(s));
}

function renderPresets() {
  const box = $('presetList');
  if (!box) return;
  box.innerHTML = presets.map(function (p) {
    return '<div class="pcard2" data-id="' + esc(p.id) + '"><span class="pn">' + esc(p.name) + '</span><span class="pd">' + fmtHMS(p.s) +
      '</span><button class="px" aria-label="Delete">&times;</button></div>';
  }).join('');
}

function onPresetClick(e) {
  const c = hit(e, '.pcard2');
  if (!c) return;
  const p = presets.find(function (x) { return x.id === c.dataset.id; });
  if (!p) return;
  if (hit(e, '.px')) { presets = presets.filter(function (x) { return x !== p; }); savePresets(); renderPresets(); }
  else pickPreset(p.s * 1000);
}

function openPresetSheet(origin) {
  function col(id, n, label, sel) {
    let o = '';
    for (let i = 0; i < n; i++) o += '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + pad(i) + '</option>';
    return '<div><select id="' + id + '">' + o + '</select><i>' + label + '</i></div>';
  }
  const h = head('New timer') +
    sec('', '<div class="li"><span class="k">Name</span><input type="text" id="ptName" class="inp" placeholder="For example Tea" maxlength="24"></div>' +
      '<div class="li"><span class="k">Type time</span><input type="text" id="ptType" class="inp" placeholder="1h 30m or 5:30" maxlength="14" autocomplete="off"></div>') +
    sec('Duration', '<div class="trip">' + col('ptH', 24, 'hours', 0) + col('ptM', 60, 'minutes', 5) + col('ptS', 60, 'seconds', 0) + '</div>') +
    '<div class="acts"><button class="bt" id="ptCancel">Cancel</button><button class="bt pri" id="ptSave">Save</button></div>';
  openSheet(h, 'preset', origin);

  $('ptType').onchange = function () {
    const s = parseDur($('ptType').value);
    if (!s) { toast('Try 1h 30m, 90s or 5:30'); return; }
    $('ptH').value = Math.floor(s / 3600);
    $('ptM').value = Math.floor((s % 3600) / 60);
    $('ptS').value = s % 60;
  };
  $('ptSave').onclick = function () {
    if ($('ptType').value.trim()) $('ptType').onchange();
    const s = Number($('ptH').value) * 3600 + Number($('ptM').value) * 60 + Number($('ptS').value);
    if (s <= 0) return;
    presets.push({ id: 'p' + Date.now(), name: $('ptName').value.trim() || 'Timer', s: s });
    savePresets(); renderPresets(); closeSheet();
  };
  $('ptCancel').onclick = closeSheet;
}

/* ==========================================================================
   9. WIDGETS TAB  (designs come from designs.js: WG list and WGM map)
   ========================================================================== */
function wgList() { return typeof WG !== 'undefined' ? WG : []; }
function wgDesign(id) { return typeof WGM !== 'undefined' ? WGM[id] : null; }

function wgtHtml(id) {
  const d = wgDesign(id);
  return '<div class="wgt' + (d && d.w2 ? ' w2' : '') + (d && d.tall ? ' tall' : '') + '" data-wg="' + id + '"></div>';
}

// repaints every visible design tile only when its HTML really changed.
// A broken design can no longer stop the rest of the code (try/catch).
function paintAll(now) {
  now = now || new Date();
  each(document.querySelectorAll('.wgt[data-wg]'), function (el) {
    const d = wgDesign(el.dataset.wg);
    if (!d || !el.getClientRects().length) return;
    let s;
    try { s = d.h(now); } catch (err) { s = '<div class="wcol" style="font-size:14px;opacity:.6">Design error</div>'; }
    if (el._s !== s) { el._s = s; el.innerHTML = s; }
  });
}

// extra designs added here (designs.js stays untouched)
function addExtraDesigns() {
  if (typeof WG === 'undefined' || typeof WGM === 'undefined' || WGM.tall) return;
  const d = {
    id: 'tall', n: 'Tall clock', tall: 1,
    h: function (n) {
      const t = wh(n) + ':' + pad(n.getMinutes());
      const date = wd(n, { month: 'short' }) + ' ' + n.getDate() + ' ' + wd(n, { weekday: 'short' });
      return '<svg viewBox="0 0 125 100" preserveAspectRatio="none" style="position:absolute;top:0;left:0;width:100%;height:100%">' +
        '<text x="62.5" y="10" text-anchor="middle" font-size="5.5" fill="#fff">' + date + '</text>' +
        '<text x="12" y="94" font-size="62" fill="#fff" font-weight="300" textLength="101" lengthAdjust="spacingAndGlyphs" ' +
        'font-family="\'Bebas Neue\',\'Oswald\',\'Arial Narrow\',sans-serif" transform="translate(0 94) scale(1 1.45) translate(0 -94)">' + t + '</text></svg>';
    }
  };
  WG.push(d);
  WGM.tall = d;
}

function initWidgetsTab() {
  const v = $('p-widgets');
  const list = wgList();
  v.innerHTML = '<div class="vhead"><h1 class="vtitle">Widgets</h1><div class="vsub" style="display:flex">' +
    seg('wgFmt', [['24', '24h'], ['12', '12h']], globalSet.wgFmt) + '</div></div>' +
    '<div class="vscroll">' + (list.length
      ? '<div class="wgg">' + list.map(function (d) { return wgtHtml(d.id); }).join('') + '</div>'
      : '<div class="none">No widget designs found.<br>Add designs.js before main.js.</div>') + '</div>';

  pick('wgFmt', function (x) { globalSet.wgFmt = x; saveGlobal(); paintAll(); syncWidgetData(); });
  v.addEventListener('click', function (e) {
    const el = hit(e, '.wgt[data-wg]');
    if (el) openWidgetSheet(el.dataset.wg, pt(e));
  });
}

// widget popup. Buttons are connected FIRST, the preview is painted after,
// so the buttons always work.
function openWidgetSheet(id, origin) {
  const d = wgDesign(id);
  if (!d) return;
  const h = head(d.n) + '<div>' + wgtHtml(id) + '</div>' +
    (CW
      ? sec('', toggleRow('wgTr', 'Transparent background', !!d.tall, 'No card behind the widget, so your wallpaper shows through.')) +
        '<div class="acts"><button class="bt pri" id="wgPhone">Add to phone home screen</button></div>'
      : '<div class="acts"><button class="bt pri" id="wgPhone">Phone home screen</button></div>') +
    '<div class="acts"><button class="bt" id="wgFs">Full screen</button><button class="bt" id="done">Close</button></div>';
  openSheet(h, 'widget', origin);

  let tr = !!d.tall;
  $('wgFs').onclick = function () { closeSheet(); openFull(id); };
  if (CW) {
    bindToggle('wgTr', !!d.tall, function (on) {
      tr = on;
      const t = sheet.querySelector('.wgt');
      if (t) t.style.background = on ? 'transparent' : '';
    });
    $('wgPhone').onclick = function () { pinWidget(id, tr); };
  } else {
    $('wgPhone').onclick = function () { openPhoneSheet(id); };
  }
  finishSheet();

  paintAll();
  setTimeout(paintAll, 60);
  if (CW && tr) { const t0 = sheet.querySelector('.wgt'); if (t0) t0.style.background = 'transparent'; }
}

function openFull(id) {
  let f = $('wgFull');
  if (!f) {
    f = document.createElement('div');
    f.id = 'wgFull';
    f.onclick = function () {
      f.classList.remove('open');
      if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
    };
    document.body.appendChild(f);
  }
  f.innerHTML = wgtHtml(id);
  f.classList.add('open');
  paintAll();
  setTimeout(paintAll, 60);
  if (f.requestFullscreen) f.requestFullscreen().catch(function () {});
}

/* ---- real launcher widgets (Android APK only) ---- */
const WIDGET_HELP = 'Long-press the home screen, tap Widgets, choose Clock.';
let lastWgSync = '';

function syncWidgetData() {
  if (!CW) return;
  const data = { fmt: globalSet.wgFmt };
  const sig = JSON.stringify(data);
  if (sig === lastWgSync) return;
  lastWgSync = sig;
  try { CW.sync(data).catch(function () {}); } catch (e) {}
}

function pinWidget(id, transparent) {
  lastWgSync = '';
  syncWidgetData();
  const d = wgDesign(id);
  CW.pin({ type: id, transparent: !!transparent, wide: !!(d && d.w2), shape: d && d.tall ? 'tall' : (d && d.w2 ? 'wide' : 'square'), fmt: globalSet.wgFmt }).then(function (r) {
    toast(r && r.requested ? 'Confirm on the screen to place the widget' : WIDGET_HELP, { ms: 6000 });
  }).catch(function () { toast(WIDGET_HELP, { ms: 6000 }); });
}

function openPhoneSheet(id) {
  const standalone = window.matchMedia && matchMedia('(display-mode: standalone)').matches;
  const h = head('Phone home screen', 'phBack') +
    '<div class="sn mid" style="line-height:1.55;text-align:left">A web page cannot put a live widget on the home screen. ' +
    'Install the Android APK (from GitHub Actions) and open this screen inside the app: then the button adds a real widget, with an optional transparent background. ' +
    'Meanwhile use <b>Full screen</b> to turn the phone into a desk clock.</div>' +
    (installEvt && !standalone ? '<div class="acts"><button class="bt pri" id="phInstall">Install app</button></div>' : '') +
    '<div class="acts"><button class="bt" id="done">Close</button></div>';
  openSheet(h, 'widget');
  const i = $('phInstall');
  if (i) i.onclick = function () {
    installEvt.prompt();
    installEvt.userChoice.then(function () { installEvt = null; closeSheet(); });
  };
  finishSheet('phBack', function () { openWidgetSheet(id); });
}

/* ==========================================================================
   10. RINGING: alarm, snooze, timer
   ctx = { kind 'alarm'|'timer', id, title, tone, sn, sc, used }
   ========================================================================== */
function alarmCtx(a, used) {
  return {
    kind: 'alarm', id: a.id, used: used || 0,
    title: (a.label || 'Alarm') + ' ' + fmtClock(a.time, alarmFmt()),
    tone: globalSet.alarmTone,
    sn: a.sn == null ? globalSet.snoozeMin : a.sn,
    sc: a.sc == null ? globalSet.snoozeMax : a.sc
  };
}

function ringActionFor(c) {
  if (c.kind === 'timer') return { label: 'Restart', fn: restartTimer };
  if (c.sn > 0 && (!c.sc || c.used < c.sc)) {
    return { label: 'Snooze ' + c.sn + ' min' + (c.sc ? ' \u00b7 ' + (c.sc - c.used) + ' left' : ''), fn: snoozeNow };
  }
  return null;
}

function holdStop(c) { return !!c && c.kind === 'alarm' && globalSet.stopWith === 'hold'; }

function setSnooze(s) {
  snz = s;
  writeJson(SKEY, s);
  schedSoon();
}

function snoozeNow() {
  const c = ringCtx;
  if (!c) return;
  const next = Object.assign({}, c, { used: c.used + 1 });
  stopRing();
  setSnooze({ at: Date.now() + c.sn * 60000, ctx: next });
  toast('Snoozed for ' + c.sn + ' min');
}

function restartTimer() {
  stopRing();
  tm.remaining = tm.total;
  tm.endAt = Date.now() + tm.total;
  tm.running = tm.total > 0;
  saveTm(); renderTm();
}

// lock-screen media controls while ringing
function setMedia(on, title) {
  if (!('mediaSession' in navigator)) return;
  try {
    const ms = navigator.mediaSession;
    if (on) {
      ms.metadata = new MediaMetadata({ title: title, artist: 'Clock' });
      ms.setActionHandler('pause', function () { stopRing(); });
      ms.setActionHandler('stop', function () { stopRing(); });
      ms.setActionHandler('nexttrack', ringAction ? function () { ringAction.fn(); } : null);
    } else {
      ms.metadata = null;
      ['pause', 'stop', 'nexttrack'].forEach(function (a) { ms.setActionHandler(a, null); });
    }
  } catch (e) {}
}

async function setAwake(on) {
  try {
    if (on) {
      if ('wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', function () { wakeLock = null; });
      }
    } else if (wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch (e) {}
}

function startRing(c) {
  stopRing();
  ringCtx = c;
  ringOn = true;
  ringAction = ringActionFor(c);
  const title = c.used ? c.title + ' \u00b7 snoozed' : c.title;

  $('ringTitle').textContent = title;
  $('ringClock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  $('ringStop').textContent = holdStop(c) ? 'Hold to stop' : 'Stop';
  const b = $('ringSnooze');
  b.style.display = ringAction ? 'block' : 'none';
  if (ringAction) b.textContent = ringAction.label;
  $('alert').classList.add('open');

  const acts = [{ action: 'stop', title: 'Stop' }];
  if (ringAction) acts.unshift({ action: c.kind === 'timer' ? 'again' : 'snooze', title: c.kind === 'timer' ? 'Restart' : 'Snooze' });
  if (document.hidden || !document.hasFocus()) {
    notify(title, 'Tap to open the clock', 'clock-ring', { silent: true, actions: acts, data: { kind: c.kind, id: c.id || '' } });
  }

  const gradual = c.kind === 'alarm' && !!globalSet.gradual;
  playTone(c.tone || TONES[0].id, true, gradual).then(function (ok) { if (ok && gradual && ringOn) rampVolume(); });
  haptic(300, c.kind);
  ringTimer = setInterval(function () { haptic(300, c.kind); }, 900);
  if (c.kind === 'alarm' && globalSet.ringMin > 0) {
    ringStopTimer = setTimeout(function () {
      if (ringOn) { stopRing(); toast('Alarm stopped automatically'); }
    }, globalSet.ringMin * 60000);
  }
  setAwake(true);
  setMedia(true, title);
  if (LN && !document.hidden) setTimeout(function () { LN.removeAllDeliveredNotifications().catch(function () {}); }, 1500);
}

function stopRing() {
  ringOn = false;
  ringCtx = null;
  ringAction = null;
  closeNotifs();
  if (ringTimer) { clearInterval(ringTimer); ringTimer = null; }
  clearTimeout(ringStopTimer);
  clearInterval(rampTimer);
  stopTone();
  setMedia(false);
  const r = $('alert');
  if (r) r.classList.remove('open');
  if (!globalSet.awake) setAwake(false);
}

// buttons on the notification (lock screen / notification centre) come here
function handleRingAction(action, kind, id) {
  if (kind === 'pre') {
    if (action === 'alarmoff') alarmOff(id);
    return;
  }
  if (ringOn && ringCtx) {
    if (action === 'stop') stopRing();
    else if (action && ringAction) ringAction.fn();
    return;
  }
  const a = kind === 'alarm' ? alarms.find(function (x) { return x.id === id; }) : null;
  // the alarm already rang (from the notification): do not ring it again when the app opens
  function done() {
    a.last = dayKey(new Date()) + a.time;
    if (!a.days.length) a.on = false;
    refreshAlarms();
  }
  if (action === 'stop') {
    if (a) { done(); if (snz && snz.ctx.id === id) setSnooze(null); }
    else if (kind === 'timer') { tm.running = false; tm.remaining = tm.total; saveTm(); renderTm(); }
  } else if (action === 'snooze' && a) {
    const c = alarmCtx(a, 1);
    done();
    if (c.sn > 0) setSnooze({ at: Date.now() + c.sn * 60000, ctx: c });
  } else if (action === 'again' && kind === 'timer' && tm.total > 0) {
    restartTimer();
  }
}

/* ==========================================================================
   11. SETTINGS
   ========================================================================== */
function applyTheme() {
  const light = globalSet.theme === 'light';
  const bg = light ? (globalSet.bgLight || '#f2f2f7') : (globalSet.bg || '#000000');
  document.documentElement.style.setProperty('--bg', bg);
  document.body.classList.toggle('light', light);
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', bg);
}

function snoozeSummary() {
  return globalSet.snoozeMin > 0 ? globalSet.snoozeMin + ' min \u00b7 ' + (globalSet.snoozeMax ? globalSet.snoozeMax + '\u00d7' : '\u221e') : 'Off';
}
function stopWithLabel() { return globalSet.stopWith === 'hold' ? 'Hold button' : 'Button'; }

// origin (optional) = the 3-dot button: the menu grows out of it
function openSettings(origin) {
  const light = globalSet.theme === 'light';
  let h = head('Settings');

  h += sec('Appearance',
    '<div class="li"><span class="k">Theme</span>' + seg('themeSeg', [['dark', 'Dark'], ['light', 'Light']], globalSet.theme) + '</div>' +
    '<div class="li"><span class="k">Background</span>' + swatches('bgSw', light ? BGS_LIGHT : BGS_DARK, light ? globalSet.bgLight : globalSet.bg) + '</div>');

  h += sec('Alarms',
    '<div class="li"><span class="k">Ring duration</span><select class="r" id="ringDur">' +
    RING_MIN.map(function (m) {
      return '<option value="' + m + '"' + (m === globalSet.ringMin ? ' selected' : '') + '>' + m + (m === 1 ? ' minute' : ' minutes') + '</option>';
    }).join('') + '</select></div>' +
    navRow('id="stbtn"', 'Stop alarm with', stopWithLabel()) +
    navRow('data-tone="alarm"', 'Default alarm sound', esc(toneName(globalSet.alarmTone))) +
    navRow('id="snbtn"', 'Snooze', snoozeSummary()) +
    '<div class="li"><span class="k">Alarm time</span>' + seg('alFmt', [['12', '12-hour'], ['24', '24-hour']], alarmFmt()) + '</div>' +
    toggleRow('preN', 'Notify before ringing', globalSet.preNotify, 'Get a notification 15 minutes before an alarm goes off so you can turn it off first.') +
    toggleRow('grad', 'Gradual alarm volume', globalSet.gradual, 'The alarm starts quiet and slowly reaches full volume.'));

  h += sec('Other sounds', ['timer', 'sw'].map(function (k) {
    return navRow('data-tone="' + k + '"', TONE_KINDS[k].label, esc(toneName(globalSet[TONE_KINDS[k].key])));
  }).join(''));

  h += sec('Haptics',
    toggleRow('hapUi', 'Touch & UI', globalSet.hapUi !== false, 'Vibrate on taps, wheels and buttons.') +
    toggleRow('hapAlarm', 'Alarm', globalSet.hapAlarm !== false, 'Vibrate while an alarm is ringing.') +
    toggleRow('hapTimer', 'Timer', globalSet.hapTimer !== false, 'Vibrate when a timer finishes.'));

  h += sec('General',
    toggleRow('awake', 'Keep screen awake', globalSet.awake) +
    navRow('id="fs"', 'Fullscreen', '') +
    navRow('id="permbtn"', 'Permissions', ''));
  h += '<div class="acts"><button class="bt pri" id="done">Done</button></div>';
  openSheet(h, 'settings', origin && origin.x != null ? origin : null);

  pick('themeSeg', function (v) { globalSet.theme = v; saveGlobal(); applyTheme(); openSettings(); });
  pick('bgSw', function (v) {
    if (globalSet.theme === 'light') globalSet.bgLight = v; else globalSet.bg = v;
    saveGlobal(); applyTheme();
  });
  pick('alFmt', function (v) { globalSet.alarmFmt = v; saveGlobal(); renderAlarms(); });

  $('ringDur').onchange = function (e) { globalSet.ringMin = clampN(e.target.value, 1, 60); saveGlobal(); };
  $('stbtn').onclick = openStopSettings;
  $('snbtn').onclick = openSnoozeSettings;
  $('permbtn').onclick = openPermissions;
  each(sheet.querySelectorAll('[data-tone]'), function (b) { b.onclick = function () { openToneSheet(b.dataset.tone); }; });

  bindToggle('preN', globalSet.preNotify, function (on) {
    globalSet.preNotify = on; saveGlobal();
    if (on) maybeAskNotifications();
    schedSoon();
  });
  bindToggle('grad', globalSet.gradual, function (on) { globalSet.gradual = on; saveGlobal(); });
  [['hapUi', 'ui'], ['hapAlarm', 'alarm'], ['hapTimer', 'timer']].forEach(function (p) {
    bindToggle(p[0], globalSet[p[0]] !== false, function (on) {
      globalSet[p[0]] = on;
      saveGlobal();
      if (on) haptic(40, p[1]);
    });
  });
  bindToggle('awake', globalSet.awake, function (on) { globalSet.awake = on; saveGlobal(); setAwake(on); });
  $('fs').onclick = function () {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
  };
  finishSheet();
}

function openStopSettings() {
  const opts = [
    ['button', 'Button', 'Tap Stop on the ringing screen.'],
    ['hold', 'Hold button', 'Hold Stop for 1.5 seconds, so it cannot be stopped by accident.']
  ];
  const h = head('Stop alarm with', 'spBack') + sec('', opts.map(function (o) {
    return '<button class="li' + (globalSet.stopWith === o[0] ? ' sel' : '') + '" data-v="' + o[0] + '"><div class="kk"><div class="k">' + o[1] +
      '</div><div class="d">' + o[2] + '</div></div><span class="chk">&#10003;</span></button>';
  }).join('')) + '<div class="acts"><button class="bt pri" id="done">Done</button></div>';
  openSheet(h, 'settings');
  each(sheet.querySelectorAll('.li[data-v]'), function (b) {
    b.onclick = function () {
      globalSet.stopWith = b.dataset.v;
      saveGlobal();
      each(sheet.querySelectorAll('.li[data-v]'), function (x) { x.classList.toggle('sel', x === b); });
      haptic(8);
    };
  });
  finishSheet('spBack', function () { openSettings(); });
}

function openSnoozeSettings() {
  const h = head('Snooze', 'snBack') + snoozeHtml(globalSet.snoozeMin, globalSet.snoozeMax) +
    '<div class="sn mid">These are the defaults for new alarms. Every alarm can have its own values.</div>' +
    '<div class="acts"><button class="bt pri" id="done">Done</button></div>';
  openSheet(h, 'settings');
  bindSnooze(function (v) { globalSet.snoozeMin = v.sn; globalSet.snoozeMax = v.sc; saveGlobal(); });
  finishSheet('snBack', function () { openSettings(); });
}

/* ---- permission status ---- */
function notifSupported() { return 'Notification' in window; }

function notifState() {
  if (LN) return LN.checkPermissions().then(function (r) { return r.display === 'granted' ? 'granted' : (r.display === 'denied' ? 'denied' : 'prompt'); }).catch(function () { return 'unknown'; });
  if (!notifSupported()) return 'unsupported';
  return Notification.permission === 'default' ? 'prompt' : Notification.permission;
}
function storageState() {
  if (!(navigator.storage && navigator.storage.persisted)) return 'unsupported';
  return navigator.storage.persisted().then(function (p) { return p ? 'granted' : 'prompt'; }).catch(function () { return 'unknown'; });
}
function permLabel(st) {
  return { granted: 'Allowed', denied: 'Blocked', prompt: 'Not allowed yet', unknown: 'Not allowed yet', unsupported: 'Not supported' }[st] || st;
}

function openPermissions() {
  Promise.all([notifState(), storageState()]).then(function (r) {
    const rows = [
      ['notif', 'Notifications', 'Alarm and timer alerts with Snooze / Stop buttons on the lock screen.', r[0]],
      ['store', 'Keep my data', 'Stops the browser from deleting your alarms and settings.', r[1]]
    ];
    let h = head('Permissions', 'pback');
    h += sec('App access', rows.map(function (x) {
      const st = x[3];
      const cls = st === 'granted' ? 'ok' : (st === 'denied' ? 'bad' : '');
      const note = st === 'denied' ? 'Blocked. Allow it in the site settings, then open this page again.' : x[2];
      return '<div class="li"><div class="kk"><div class="k">' + x[1] + '</div><div class="d">' + note + '</div></div>' +
        ((st === 'prompt' || st === 'unknown') ? '<button class="mini" data-p="' + x[0] + '">Allow</button>'
          : '<span class="v"><span class="dot ' + cls + '"></span>' + permLabel(st) + '</span>') + '</div>';
    }).join('') +
      '<div class="li"><span class="k">Keep screen awake</span><span class="v">' + (('wakeLock' in navigator) ? 'Supported' : 'Not supported') + '</span></div>' +
      '<div class="li"><span class="k">Alerts when app is closed</span><span class="v">' + (window.TimestampTrigger || LN ? 'Supported' : 'Not supported') + '</span></div>');
    h += '<div class="acts"><button class="bt pri" id="done">Done</button></div>';
    openSheet(h, 'settings');
    each(sheet.querySelectorAll('[data-p]'), function (b) {
      b.onclick = function () {
        Promise.resolve(b.dataset.p === 'notif' ? requestNotifications() : requestPersistentStorage()).then(openPermissions);
      };
    });
    finishSheet('pback', function () { openSettings(); });
  });
}

/* ==========================================================================
   12. TOAST, NOTIFICATIONS, NATIVE ALARMS & SERVICE WORKER
   ========================================================================== */
function hideToast() { const el = $('toast'); if (el) el.classList.remove('show'); }

function toast(text, opt) {
  opt = opt || {};
  let el = $('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<span class="tmsg"></span><button class="tact" type="button"></button>';
    document.body.appendChild(el);
  }
  el.querySelector('.tmsg').textContent = text;
  const btn = el.querySelector('.tact');
  if (opt.action) {
    btn.textContent = opt.action.label;
    btn.style.display = '';
    btn.onclick = function () { hideToast(); opt.action.fn(); };
  } else {
    btn.style.display = 'none';
  }
  el.classList.add('show');
  clearTimeout(toastTimer);
  if (!opt.sticky) toastTimer = setTimeout(hideToast, opt.ms || 3500);
}

function requestNotifications() {
  if (LN) return LN.requestPermissions().then(function (r) { exactCheck(); return r.display; }).catch(function () { return 'denied'; });
  if (!notifSupported()) return Promise.resolve('unsupported');
  if (Notification.permission !== 'default') return Promise.resolve(Notification.permission);
  return new Promise(function (resolve) {
    try {
      const r = Notification.requestPermission(resolve);
      if (r && r.then) r.then(resolve);
    } catch (e) { resolve(Notification.permission); }
  });
}

function maybeAskNotifications() {
  if (LN) {
    LN.checkPermissions().then(function (r) {
      if (r.display === 'granted') exactCheck();
      else if (r.display !== 'denied') requestNotifications();
    }).catch(function () {});
    return;
  }
  if (!notifSupported() || Notification.permission !== 'default') return;
  let asked = false;
  try { asked = !!localStorage.getItem(NOTIF_ASKED); } catch (e) {}
  if (asked) return;
  try { localStorage.setItem(NOTIF_ASKED, '1'); } catch (e) {}
  requestNotifications();
}

function notify(title, body, tag, extra) {
  if (LN) return;
  if (!notifSupported() || Notification.permission !== 'granted') return;
  const opts = Object.assign({ body: body, tag: tag || 'clock', renotify: true, requireInteraction: true, vibrate: [300, 150, 300, 150, 300] }, extra || {});
  function plain() { try { delete opts.actions; new Notification(title, opts); } catch (e) {} }
  if (swReg && swReg.showNotification) swReg.showNotification(title, opts).catch(plain);
  else plain();
}

function closeNotifs() {
  if (LN) { LN.removeAllDeliveredNotifications().catch(function () {}); return; }
  try {
    if (swReg && swReg.getNotifications) {
      swReg.getNotifications().then(function (list) {
        list.forEach(function (n) { if (n.tag === 'clock-ring' || n.tag.indexOf('sch-') === 0) n.close(); });
      });
    }
  } catch (e) {}
}

function schedSoon() {
  clearTimeout(schedTimer);
  schedTimer = setTimeout(syncSchedule, 500);
}

// browsers with scheduled notifications (TimestampTrigger): the next alarm can show even if the page is closed
function syncSchedule() {
  if (LN) { nativeSync(); return; }
  if (!swReg || !window.TimestampTrigger || !notifSupported() || Notification.permission !== 'granted') return;
  const A = [{ action: 'snooze', title: 'Snooze' }, { action: 'stop', title: 'Stop' }];
  const T = [{ action: 'again', title: 'Restart' }, { action: 'stop', title: 'Stop' }];

  function add(tag, ts, title, kind, id, acts) {
    if (!ts || ts <= Date.now()) return;
    swReg.showNotification(title, {
      tag: tag, showTrigger: new TimestampTrigger(ts), requireInteraction: true,
      vibrate: [300, 150, 300, 150, 300], actions: acts, data: { kind: kind, id: id }
    }).catch(function () {});
  }
  swReg.getNotifications({ includeTriggered: true }).then(function (list) {
    list.forEach(function (n) { if (n.tag.indexOf('sch-') === 0) n.close(); });
    alarms.forEach(function (a) {
      if (a.on) add('sch-a' + a.id, nextAlarmTime(a), (a.label || 'Alarm') + ' ' + fmtClock(a.time, alarmFmt()), 'alarm', a.id, A);
    });
    if (tm.running) add('sch-timer', tm.endAt, 'Timer finished', 'timer', '', T);
    if (snz) add('sch-snz', snz.at, snz.ctx.title, 'alarm', snz.ctx.id || '', A);
  }).catch(function () {});
}

/* ---- Android app (Capacitor Local Notifications) ---- */
function hashId(s) {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9000000;
  return (h + 100) * 10;
}

function nativeSync() {
  LN.getPending().then(function (r) {
    const ids = (r.notifications || []).map(function (n) { return { id: n.id }; });
    return ids.length ? LN.cancel({ notifications: ids }) : null;
  }).then(function () {
    const list = [];
    function item(id, title, body, kind, rid, schedule) {
      schedule.allowWhileIdle = true;
      return {
        id: id, title: title, body: body, schedule: schedule, channelId: 'alarm',
        actionTypeId: kind === 'timer' ? 'TIMER' : (kind === 'pre' ? 'PRE' : 'ALARM'),
        extra: { kind: kind, id: rid }, autoCancel: true
      };
    }
    alarms.forEach(function (a) {
      if (!a.on) return;
      const x = parseTime(a.time);
      const title = a.label || 'Alarm';
      const body = fmtClock(a.time, alarmFmt());
      const base = hashId(a.id);
      const next = nextAlarmTime(a);
      if (!a.days.length) {
        if (next) list.push(item(base + 7, title, body, 'alarm', a.id, { at: new Date(next) }));
      } else {
        a.days.forEach(function (d) {
          list.push(item(base + d, title, body, 'alarm', a.id, { on: { weekday: d + 1, hour: x.h, minute: x.m } }));
        });
      }
      if (globalSet.preNotify && next && next - PRE_MS > Date.now()) {
        list.push(item(base + 8, 'Alarm in 15 min', title + ' ' + body, 'pre', a.id, { at: new Date(next - PRE_MS) }));
      }
    });
    if (tm.running && tm.endAt > Date.now()) list.push(item(1, 'Timer finished', 'Tap to open', 'timer', '', { at: new Date(tm.endAt) }));
    if (snz && snz.at > Date.now()) list.push(item(2, snz.ctx.title, 'Snoozed alarm', 'alarm', snz.ctx.id || '', { at: new Date(snz.at) }));
    return list.length ? LN.schedule({ notifications: list }) : null;
  }).catch(function () {});
}

// Android 12+: alarms are only exact when "Alarms & reminders" is allowed
function exactCheck() {
  if (!LN || !LN.checkExactNotificationSetting) return;
  LN.checkExactNotificationSetting().then(function (r) {
    if (r && r.exact_alarm === 'denied') {
      toast('Allow "Alarms & reminders" so alarms ring on time', {
        ms: 7000, action: { label: 'Open', fn: function () { LN.changeExactNotificationSetting().catch(function () {}); } }
      });
    }
  }).catch(function () {});
}

function initNative() {
  if (!LN) return;
  LN.createChannel({ id: 'alarm', name: 'Alarms and timers', description: 'Alarm and timer alerts', importance: 5, visibility: 1, vibration: true, lights: true }).catch(function () {});
  LN.registerActionTypes({ types: [
    { id: 'ALARM', actions: [{ id: 'snooze', title: 'Snooze' }, { id: 'stop', title: 'Stop', destructive: true }] },
    { id: 'TIMER', actions: [{ id: 'again', title: 'Restart' }, { id: 'stop', title: 'Stop', destructive: true }] },
    { id: 'PRE', actions: [{ id: 'alarmoff', title: 'Turn off', destructive: true }] }
  ] }).catch(function () {});
  LN.addListener('localNotificationActionPerformed', function (ev) {
    const x = (ev.notification && ev.notification.extra) || {};
    const act = ev.actionId === 'tap' ? '' : ev.actionId;
    handleRingAction(act, x.kind || 'alarm', x.id || '');
    if (!act && x.kind !== 'pre') checkAlarms();   // tapping the notification opens the app and lets it ring
  });
  nativeSync();
}

// the app was opened by a notification button while it was closed (?ring=snooze&kind=alarm&id=...)
function readRingParam() {
  const p = new URLSearchParams(location.search);
  const r = p.get('ring');
  if (!r) return;
  try { history.replaceState(null, '', location.pathname); } catch (e) {}
  handleRingAction(r === 'open' ? '' : r, p.get('kind') || 'alarm', p.get('id') || '');
}

function requestPersistentStorage() {
  if (!(navigator.storage && navigator.storage.persist && navigator.storage.persisted)) return Promise.resolve(false);
  return navigator.storage.persisted().then(function (p) { return p || navigator.storage.persist(); }).catch(function () { return false; });
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  // a new version takes over by itself; reload only when nothing is running
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!ringOn && !tm.running && !sw.running) location.reload();
  });
  // Snooze / Stop / Restart pressed on a notification
  navigator.serviceWorker.addEventListener('message', function (e) {
    const d = e.data || {};
    if (d.type === 'ring-action') handleRingAction(d.action, d.kind, d.id);
  });
  navigator.serviceWorker.register('sw.js')
    .then(function (reg) {
      swReg = reg;
      if (reg.waiting && navigator.serviceWorker.controller) reg.waiting.postMessage('SKIP_WAITING');
      reg.addEventListener('updatefound', function () {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', function () {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) nw.postMessage('SKIP_WAITING');
        });
      });
      setInterval(function () { reg.update().catch(function () {}); }, 60 * 60 * 1000);
      return navigator.serviceWorker.ready;
    })
    .then(function (reg) { if (reg) { swReg = reg; schedSoon(); } })
    .catch(function () {});
}

/* ==========================================================================
   13. BUILD UI & INIT
   ========================================================================== */
function buildUI() {
  // remove everything an older index.html drew (scripts stay)
  Array.prototype.slice.call(document.body.children).forEach(function (n) {
    if (n.tagName !== 'SCRIPT') n.remove();
  });

  const ring = '<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="92" fill="none" stroke="currentColor" stroke-opacity=".14" stroke-width="8"/>' +
    '<circle id="tmRing" cx="100" cy="100" r="92" fill="none" stroke="var(--accent)" stroke-width="8" stroke-linecap="round" stroke-dasharray="' + RING_LEN + '" stroke-dashoffset="0"/></svg>';

  // stopwatch dial: face, seconds arc, ticks + numbers, small dial, digital time, lap, small hand, seconds dot
  const dial = '<svg id="dial" viewBox="0 0 300 300"><defs><radialGradient id="dfg" cx="50%" cy="28%" r="80%">' +
    '<stop offset="0" style="stop-color:var(--face1)"/><stop offset="1" style="stop-color:var(--face2)"/></radialGradient></defs>' +
    '<circle class="dface" cx="150" cy="150" r="148"/>' +
    '<circle id="dialArc" cx="150" cy="150" r="143" fill="none" stroke-width="3" stroke-linecap="round" stroke-dasharray="' + ARC_LEN + '" stroke-dashoffset="' + ARC_LEN +
    '" transform="rotate(-90 150 150)" style="stroke:var(--accent);opacity:0"/>' +
    '<g id="dialTicks"></g><g id="dialSub"></g>' +
    '<text id="swBig" x="150" y="122" text-anchor="middle" font-size="31" font-weight="700" fill="currentColor"></text>' +
    '<text id="swLapTxt" x="150" y="144" text-anchor="middle" font-size="12" font-weight="500" fill="currentColor" fill-opacity=".5"></text>' +
    '<g id="swMinHand"><line x1="150" y1="' + (SUB_CY + 8) + '" x2="150" y2="' + (SUB_CY - 29) + '" stroke="currentColor" stroke-opacity=".85" stroke-width="2.6" stroke-linecap="round"/>' +
    '<circle cx="150" cy="' + SUB_CY + '" r="4.8" fill="currentColor" fill-opacity=".9"/><circle cx="150" cy="' + SUB_CY + '" r="1.5" style="fill:var(--face1)"/></g>' +
    '<g id="swHand"><circle cx="150" cy="7" r="5.5" style="fill:var(--accent);stroke:var(--face1)" stroke-width="2.5"/></g></svg>';

  document.body.insertAdjacentHTML('afterbegin',
    /* Alarm */
    '<section class="pg" id="p-alarm"><div class="vhead"><h1 class="vtitle">Alarm</h1><div class="vsub" id="aSub"></div></div>' +
    '<div class="vscroll"><div id="alarmList"></div>' +
    '<div class="slh"><span>Quick alarms</span></div><div id="aPresetList"></div></div></section>' +

    /* Timer */
    '<section class="pg" id="p-timer"><div class="vhead"><h1 class="vtitle">Timer</h1><div class="vsub" id="tmSub"></div></div>' +
    '<div class="vscroll"><div class="aw tw" id="tmPicker"></div>' +
    '<div class="tmtype" id="tmType"><input type="text" id="tmTypeIn" placeholder="Type: 1h 30m \u00b7 90s \u00b7 5:30" maxlength="14" autocomplete="off"><button type="button" id="tmTypeGo">Set</button></div>' +
    '<div id="tmRun">' + ring + '<div id="tmTime"></div></div>' +
    '<div id="presetBox"><div class="slh"><span>Frequently used timers</span><button type="button" id="tmAdd">Add</button></div><div id="presetList"></div></div></div>' +
    '<div class="ctrl"><button class="rb" id="tmReset" aria-label="Cancel">' + ICON.reset + '</button><button class="rb main" id="tmGo" aria-label="Start"></button></div></section>' +

    /* Stopwatch: [dial] [small time] [lap header + lap list (fills the rest, down to the screen bottom)] [buttons] */
    '<section class="pg empty" id="p-stopwatch">' +
    '<div class="swhero"><div><div class="dialwrap" id="dialWrap">' + dial + '</div></div></div>' +
    '<div class="swmini"><div><div class="swminiin" id="swMiniBox"><div id="swMini" class="swd"></div><div id="swLapNow"></div></div></div></div>' +
    '<div id="lpPane"><div class="lph" id="lpHead"><span>Lap</span><span>Lap time</span><span>Total</span></div><div id="lpList"></div></div>' +
    '<div class="ctrl"><button class="rb" id="swLap" aria-label="Lap">' + ICON.lap + '</button><button class="rb main" id="swGo" aria-label="Start"></button>' +
    '<button class="rb" id="swReset" aria-label="Reset">' + ICON.reset + '</button></div></section>' +

    /* Widgets */
    '<section class="pg" id="p-widgets"></section>' +

    /* menu, bottom bar */
    '<button id="menu" aria-label="Settings"><i></i><i></i><i></i></button>' +
    '<div id="bar"><nav id="tabs">' +
    '<button data-tab="alarm" aria-label="Alarm">' + ICON.alarm + '</button>' +
    '<button data-tab="timer" aria-label="Timer">' + ICON.timer + '</button>' +
    '<button data-tab="stopwatch" aria-label="Stopwatch">' + ICON.stopwatch + '</button>' +
    '<button data-tab="widgets" aria-label="Widgets">' + ICON.widgets + '</button></nav>' +
    '<button id="fab" aria-label="Add">' + ICON.plus + '</button></div>' +

    /* ringing screen, popup */
    '<div id="alert"><div class="ico">' + ICON.alarm + '</div><div id="ringTitle"></div><div id="ringClock"></div>' +
    '<button id="ringSnooze"></button><button id="ringStop">Stop</button></div>' +
    '<div id="scrim"></div><div id="sheet"></div>');

  sheet = $('sheet');
  overlay = $('scrim');
}

function showTab(name) {
  const from = TABS.indexOf(tab);
  const to = TABS.indexOf(name);
  tab = name;
  const dir = from === to ? '' : (to > from ? 'fromR' : 'fromL');
  TABS.forEach(function (t) {
    const v = $('p-' + t);
    const b = document.querySelector('#tabs [data-tab="' + t + '"]');
    if (v) {
      v.classList.remove('fromR', 'fromL');
      if (t === name && dir) v.classList.add(dir);
      v.classList.toggle('active', t === name);
    }
    if (b) b.classList.toggle('active', t === name);
  });
  // the plus button melts away on the Widgets tab and comes back on the others
  $('fab').classList.toggle('hide', name === 'widgets');
  $('fab').setAttribute('aria-label', name === 'alarm' ? 'Add alarm' : name === 'timer' ? 'Add timer' : 'Add lap');
  closeSheet();
  if (name === 'timer') setTimeout(syncWheels, 50);
  if (name === 'widgets') setTimeout(paintAll, 30);
}

// swipe left / right anywhere to go to the next / previous tab
function initTabSwipe() {
  let x0 = 0, y0 = 0, t0 = 0, ok = false;
  document.addEventListener('touchstart', function (e) {
    ok = e.touches.length === 1 && !hit(e, '#sheet,#scrim,#alert,#wgFull,.awc,input,select,textarea');
    if (ok) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); }
  }, { passive: true });
  document.addEventListener('touchcancel', function () { ok = false; }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (!ok) return;
    ok = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - x0, dy = t.clientY - y0;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - t0 > 700) return;
    const i = TABS.indexOf(tab) + (dx < 0 ? 1 : -1);
    if (i >= 0 && i < TABS.length) { haptic(8); showTab(TABS[i]); }
  }, { passive: true });
}

function bindEvents() {
  overlay.onclick = closeSheet;
  $('menu').onclick = function () {
    const r = $('menu').getBoundingClientRect();
    openSettings({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  };

  $('tabs').addEventListener('click', function (e) {
    const b = hit(e, '[data-tab]');
    if (b && b.dataset.tab !== tab) showTab(b.dataset.tab);
  });
  $('fab').onclick = function (e) {
    if (tab === 'alarm') openAlarmSheet(null, pt(e));
    else if (tab === 'timer') openPresetSheet(pt(e));
    else if (tab === 'stopwatch') lapNow();
  };

  $('alarmList').onclick = onAlarmListClick;
  $('aPresetList').onclick = onAlarmPresetClick;
  $('presetList').onclick = onPresetClick;
  $('tmAdd').onclick = function (e) { openPresetSheet(pt(e)); };

  // stopwatch
  $('swGo').onclick = function () {
    unlockAudio();
    if (sw.running) { sw.elapsed += Date.now() - sw.start; sw.running = false; }
    else { sw.start = Date.now(); sw.running = true; }
    renderSw();
  };
  $('swLap').onclick = lapNow;
  $('swReset').onclick = function () {
    sw = { running: false, start: 0, elapsed: 0, laps: [] };
    lastSw = ''; lastLapTxt = '';
    renderSw(); renderLaps();
  };
  initStopwatchGestures();
  initTabSwipe();

  // timer
  $('tmGo').onclick = timerGo;
  $('tmReset').onclick = timerReset;
  $('tmTypeGo').onclick = timerTyped;
  $('tmTypeIn').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); timerTyped(); } };

  // ringing: Stop = one tap, or (Settings > Stop alarm with > Hold button) hold for 1.5 seconds
  const rs = $('ringStop');
  let holdT = null;
  rs.onclick = function () { if (!holdStop(ringCtx)) stopRing(); };
  rs.addEventListener('pointerdown', function () {
    if (!holdStop(ringCtx)) return;
    clearTimeout(holdT);
    rs.classList.add('holding');
    holdT = setTimeout(function () { rs.classList.remove('holding'); stopRing(); }, 1500);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
    rs.addEventListener(ev, function () { clearTimeout(holdT); rs.classList.remove('holding'); });
  });
  $('ringSnooze').onclick = function () { if (ringAction) ringAction.fn(); };

  // a light buzz on button presses
  document.addEventListener('pointerdown', function (e) {
    const t = hit(e, '.rb,#fab,#tabs button,#menu');
    if (t) haptic(t.id === 'swGo' || t.id === 'tmGo' ? 16 : 8);
  }, true);

  ['click', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, unlockAudio, { passive: true, once: true }); });
  document.addEventListener('click', function () { if (globalSet.awake && !wakeLock) setAwake(true); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    if (globalSet.awake) setAwake(true);
    checkAlarms();
    if (tm.running) renderTm();
    schedSoon();
  });
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; });
}

function initApp() {
  injectStyles();
  buildUI();
  applyTheme();
  bindEvents();
  buildDial();
  buildTimerWheels();
  addExtraDesigns();
  initWidgetsTab();
  renderAlarms();
  renderPresets();
  renderLaps();
  renderSw();
  renderTm();
  if (globalSet.awake) setAwake(true);
  registerSW();
  initNative();
  syncWidgetData();
  requestPersistentStorage();

  setInterval(checkAlarms, 1000);
  setInterval(function () { if (tab === 'widgets') paintAll(); }, 1000);
  setInterval(function () { if (sw.running) renderSw(); }, 50);
  setInterval(function () { if (tm.running) renderTm(); }, 200);

  showTab('alarm');   // the app always opens on Alarm
  readRingParam();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initApp);
else initApp();
