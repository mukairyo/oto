'use strict';
/* Oto — YouTube ambient light.
 *
 * A soft glow in the video's own colours spreads out around the player and over the page, and follows the picture as
 * it changes. Written for Oto (not taken from any extension).
 *
 * How: a small canvas behind the page gets the current video frame drawn into it, and the browser stretches and
 * blurs it far past the player's edges. The picture only goes from the video onto the screen; the one thing read
 * back is a tiny copy, about once a second, to find black bars inside the picture (films), and nothing leaves the
 * page. No permissions, and it works with Shield's fingerprint protection.
 *
 * otoYtAmbient(opts) is run in YouTube pages by the renderer (src/v1j.js, wv.executeJavaScript): it installs once
 * per page, and later calls change the settings or switch it off. Settings (Shield › YouTube › Ambient light):
 *   on          switched on
 *   strength    0–100   how strongly the glow shows
 *   blur        0–100   how soft, as a share of the picture's height (so it looks the same in any player size)
 *   spread      0–400   how far past the picture it reaches: 100% = half the picture's width past every edge
 *   step        1–60    edge size: the light is the picture drawn several times, each copy this much (% of the
 *               picture) bigger than the last, smaller copies on top. Just outside the picture you then see its own
 *               edge colours carried outward, ring by ring, instead of colours from further inside the picture.
 *   fadeStart   -50–100 where the fade-out starts, in % of the spread (0 = right at the picture's edge)
 *   fadeCurve   1–100   how the fade-out runs: low = light fades early and gently, high = it stays strong longer
 * (The way the light is built, with stacked copies, an even reach on all sides and a fade curve, follows the
 * approach of the MIT-licensed "Ambient light for YouTube" extension by Wessel Kroos; the code is Oto's own.)
 *   brightness  50–150  glow brightness (100 = the video's own)
 *   colors      0–200   glow colour strength (100 = the video's own)
 *   fade        ms      how long the glow takes to appear and go
 *   layouts     'all' | 'normal' | 'theater' | 'fullscreen' (1.9.9: in fullscreen the glow fills the screen around the
 *               video, a wide film's or an old 4:3 video's empty sides)
 *   light       also on YouTube's light theme (normally only the dark theme, where a glow reads best)
 *   res         'low' | 'normal' | 'high'   detail of the glow (128, 256 or 512 points across)
 *   fps         15 | 30 | 60               most glow updates per second
 *   bars        ignore black bars inside the picture
 *   edge        0–100   shadow around the video's edges
 *   text        0–100   shadow behind the page's text, for reading over the glow
 *   boxes       0–200   how solid YouTube's buttons and boxes are (100 = as YouTube draws them)
 *   thumbs      20–100  thumbnail brightness
 *   barsFill    0–100   films with black bars in the picture: how strongly the glow fills the bars, 100 normally (0 = they stay
 *                       black, 50 = half, 100 = fully) (1.9.9)
 *   header      YouTube's top bar lets the light through: its frosted-glass and background layers (which blur
 *               the colourful light into flat grey) are switched off, with a soft dark shade so its buttons stay readable
 *   immersive   theatre mode: the top bar and the page below fade away until you scroll or point at them
 *   key         the G key switches the glow off and on in this tab
 *   frame       Oto's own window (sidebar, top bar, edges around the page) glows too: Oto asks the page for the
 *               glow's tiny picture (frame(), below) several times a second and continues the glow around the page.
 *   button      an ambient light button in the player's controls, next to captions and settings. It opens a small
 *               panel with the main settings; changes there are collected by Oto (take(), below), checked and saved.
 * Only on watch pages. Hidden in fullscreen (the video fills the screen), in the mini-player, for videos with copy
 * protection (they draw black) and while the tab is in the background. YouTube's own, much smaller "ambient mode"
 * glow is hidden while Oto's is on.
 */
const OTO_AMBIENT_DEFAULTS = { on: true, strength: 85, blur: 30, spread: 100, step: 12, fadeStart: 15, fadeCurve: 35, brightness: 100, colors: 135, fade: 600, layouts: 'all', light: false, res: 'normal', fps: 30, bars: true, edge: 0, text: 0, boxes: 100, thumbs: 100, immersive: false, key: true, button: true, frame: true, header: true, barsFill: 100 };
function otoYtAmbient(opts) {
  // = OTO_AMBIENT_DEFAULTS (this function runs inside the page on its own)
  const D = { on: true, strength: 85, blur: 30, spread: 100, step: 12, fadeStart: 15, fadeCurve: 35, brightness: 100, colors: 135, fade: 600, layouts: 'all', light: false, res: 'normal', fps: 30, bars: true, edge: 0, text: 0, boxes: 100, thumbs: 100, immersive: false, key: true, button: true, frame: true, header: true, barsFill: 100 };
  const A = window.__otoAmbient;
  if (A) { A.set(opts); return 'updated'; }
  const o0 = { ...D, ...(opts || {}) };
  if (!o0.on && !o0.button) return 'off';
  const doc = document, root = doc.documentElement;
  const layer = doc.createElement('div'), cv = doc.createElement('canvas'); // cv: the current frame, not on the page
  layer.id = 'oto-ambient';
  layer.setAttribute('aria-hidden', 'true');
  // two fades on two elements (one mask each always multiplies correctly): left/right on wrap, top/bottom on mid
  const wrap = doc.createElement('div'), mid = doc.createElement('div');
  wrap.className = 'oa-wrap'; mid.className = 'oa-mid';
  wrap.appendChild(mid); layer.appendChild(wrap);
  // Normal canvases, not low-latency ("desynchronized") ones: Chromium may put those straight on the screen and skip
  // the blur, which shows as sharp stretched stripes (seen on Windows in 1.6.1).
  const ctx = cv.getContext('2d', { alpha: false });
  // (1.9.10) One small picture instead of many big ones. The light used to be the frame drawn on up to 47 full-size
  // canvases, each scaled up, with the whole area blurred by CSS every frame: a lot of drawing for the computer (and the
  // lag on Hyprland). Now every copy is drawn into one small canvas, blurred there (the blur needs little detail, so the
  // canvas is only as fine as the blur: about a third of it per point), and that one picture is stretched to size.
  // The same light, many times less work. `work` gets the copies, `out` (on the page) the blurred result.
  const out = doc.createElement('canvas'), octx = out.getContext('2d');
  const work = doc.createElement('canvas'), wctx = work.getContext('2d');
  out.className = 'oa-out'; mid.appendChild(out);
  let levels = []; // the copies' sizes, from the biggest (bottom) to the smallest (top): [{ pos }]
  let plan = null, planKey = ''; // where each copy goes in the small canvas, the blur and colours
  const style = doc.createElement('style'), look = doc.createElement('style');
  style.id = 'oto-ambient-css'; look.id = 'oto-ambient-look';
  const IMM = 'html[oto-ambient][oto-immersive][oto-theater]:not([oto-scrolled])';
  // The glow sits under the whole page (z-index -1: above the page's own dark background, below everything else) and
  // YouTube's own layout is left alone. (Until 1.6.6 YouTube's app element was moved up a layer instead, which made
  // YouTube place its hover previews too low, under the thumbnail they belong to.)
  style.textContent = `
html[oto-ambient] body,html[oto-ambient] ytd-app{background:transparent!important}
html[oto-ambient] #cinematics,html[oto-ambient] #cinematics-container{display:none!important}
/* (1.9.12) Black bars: the bars are cut off the video, so the light behind the player shows there: the same rays as on
   the sides, going on up and down from the picture. (Fullscreen keeps a drawn fill: nothing behind the player shows.) */
html[oto-ambient][oto-bars-clear] video.html5-main-video{clip-path:inset(var(--oab-t,0) var(--oab-r,0) var(--oab-b,0) var(--oab-l,0))!important;transition:clip-path var(--oab-tr,.14s) linear}
#oto-ambient{position:absolute;left:0;top:0;width:0;height:0;z-index:-1;pointer-events:none;opacity:0;transition:opacity var(--oa-fade,600ms) ease;contain:layout style size}
#oto-ambient.on{opacity:var(--oa-strength,.85)}
#oto-ambient .oa-wrap{position:absolute}
#oto-ambient .oa-mid{position:absolute;inset:0}
#oto-ambient .oa-out{position:absolute;left:0;top:0;width:100%;height:100%}
.oto-amb-bars{position:absolute;pointer-events:none;overflow:hidden;opacity:0;transition:opacity var(--oa-fade,600ms) ease}
.oto-amb-bars canvas{position:absolute;left:0;top:0;width:100%;height:100%}
#oto-ambient::after{content:'';position:absolute;inset:0;box-shadow:0 0 var(--oa-edge,0px) calc(var(--oa-edge,0px)/5) rgba(0,0,0,.85)}
html[oto-ambient] #movie_player,html[oto-ambient] .html5-video-player,html[oto-ambient] #full-bleed-container,html[oto-ambient] #player-full-bleed-container,html[oto-ambient] #player-container-outer,html[oto-ambient] #player-container-inner,html[oto-ambient] #ytd-player,html[oto-ambient] #container.ytd-player{background:transparent!important}
html[oto-ambient] ytd-watch-flexy :is(#columns,#primary,#primary-inner,#secondary,#secondary-inner,#below,#related,ytd-watch-next-secondary-results-renderer,ytd-watch-next-secondary-results-renderer #items,ytd-item-section-renderer,ytd-item-section-renderer #contents,ytd-rich-grid-renderer,ytd-rich-grid-renderer #contents,ytd-rich-item-renderer,yt-related-chip-cloud-renderer,yt-chip-cloud-renderer,#chips-wrapper,#header,ytd-comments #sections,ytd-merch-shelf-renderer,ytd-watch-metadata,#above-the-fold,#top-row,#bottom-row,ytd-compact-video-renderer,yt-lockup-view-model,ytd-continuation-item-renderer){background:transparent!important;background-color:transparent!important;backdrop-filter:none!important}
html[oto-ambient][oto-header] #masthead-container #frosted-glass,html[oto-ambient][oto-header] ytd-masthead #background{background:transparent!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;opacity:0!important}
html[oto-ambient][oto-header][dark] #masthead-container{background:linear-gradient(rgba(0,0,0,.42),rgba(0,0,0,.18) 70%,rgba(0,0,0,0))!important}
html[oto-ambient][oto-immersive] #masthead-container,html[oto-ambient][oto-immersive] ytd-watch-flexy #columns{transition:opacity .45s ease}
${IMM} #masthead-container:not(:hover),${IMM} ytd-watch-flexy[theater] #columns:not(:hover){opacity:0}
.oto-amb-btn{display:inline-flex!important;align-items:center;justify-content:center}
.oto-amb-btn svg{width:100%;height:100%;pointer-events:none}
.oto-amb-btn .ray{transition:opacity .2s;transform-box:view-box;transform-origin:18px 18px}
.oto-amb-btn[aria-pressed=false] .ray{opacity:.25}
/* (1.9.9) the rays shine: while the glow is on they pulse outward one after another, going round the little screen like
   light leaving it; switched on they start with a burst; on hover they reach out further. Still for "reduce motion". */
.oto-amb-btn[aria-pressed=true] .ray{animation:oab-shine 2.4s ease-in-out infinite}
.oto-amb-btn .ray:nth-of-type(1){animation-delay:0.00s}.oto-amb-btn .ray:nth-of-type(2){animation-delay:0.18s}.oto-amb-btn .ray:nth-of-type(3){animation-delay:0.36s}.oto-amb-btn .ray:nth-of-type(4){animation-delay:0.54s}.oto-amb-btn .ray:nth-of-type(5){animation-delay:0.72s}.oto-amb-btn .ray:nth-of-type(6){animation-delay:0.90s}.oto-amb-btn .ray:nth-of-type(7){animation-delay:1.08s}.oto-amb-btn .ray:nth-of-type(8){animation-delay:1.26s}
.oto-amb-btn[aria-pressed=true]:hover .ray{animation-duration:1.2s}
.oto-amb-btn rect{transition:fill .3s}
.oto-amb-btn[aria-pressed=true] rect{fill:rgba(255,255,255,.18)}
@keyframes oab-shine{0%,100%{transform:scale(1);opacity:1}45%{transform:scale(1.18);opacity:.45}}
@media (prefers-reduced-motion:reduce){.oto-amb-btn .ray{animation:none!important}}
.oto-amb-pop{position:absolute;right:12px;bottom:60px;z-index:72;width:280px;padding:10px 0 8px;border-radius:12px;background:rgba(28,28,28,.92);color:#eee;font:500 13px/1.3 Roboto,Arial,sans-serif;text-shadow:none;box-shadow:0 6px 24px rgba(0,0,0,.45);backdrop-filter:blur(8px)}
.oto-amb-pop[hidden]{display:none}
.oto-amb-pop .h{display:flex;align-items:center;justify-content:space-between;padding:2px 16px 8px;font-weight:600;font-size:14px}
.oto-amb-pop .sw{position:relative;width:36px;height:20px;border:0;border-radius:10px;background:#555;cursor:pointer;padding:0}
.oto-amb-pop .sw::after{content:'';position:absolute;left:3px;top:3px;width:14px;height:14px;border-radius:50%;background:#ccc;transition:transform .18s}
.oto-amb-pop .sw[aria-checked=true]{background:#e7dfd1}
.oto-amb-pop .sw[aria-checked=true]::after{transform:translateX(16px);background:#131313}
.oto-amb-pop .r{display:grid;grid-template-columns:76px 1fr 40px;align-items:center;gap:8px;padding:5px 16px}
.oto-amb-pop .r span:last-child{text-align:right;font-size:12px;color:#bbb}
.oto-amb-pop input[type=range]{width:100%;accent-color:#e7dfd1;margin:0}
.oto-amb-pop .r.ls{grid-template-columns:1fr auto;row-gap:2px;padding-top:7px}
.oto-amb-pop .r.ls>span:nth-child(2){text-align:right;font-size:12px;color:#e7dfd1}
.oto-amb-pop .lt{grid-column:1/-1;position:relative;padding:0 7px 20px}
.oto-amb-pop .tk{position:absolute;left:15px;right:15px;top:19px;height:4px;pointer-events:none}
.oto-amb-pop .tk i{position:absolute;top:0;width:1px;height:4px;background:rgba(255,255,255,.45);transform:translateX(-.5px)}
.oto-amb-pop .ln{position:absolute;left:15px;right:15px;bottom:0;height:14px}
.oto-amb-pop .ln button{position:absolute;transform:translateX(-50%);border:0;background:transparent;color:#999;font:500 10.5px Roboto,Arial,sans-serif;padding:0;cursor:pointer;white-space:nowrap}
.oto-amb-pop .ln button:hover{color:#eee}
.oto-amb-pop .f{display:flex;justify-content:space-between;align-items:center;padding:8px 16px 2px;border-top:1px solid rgba(255,255,255,.1);margin-top:6px;font-size:11px;color:#999}
.oto-amb-pop .f button{border:0;background:transparent;color:#e7dfd1;font:600 12px Roboto,Arial,sans-serif;cursor:pointer;padding:4px 0}
.oto-amb-pop.off .r{opacity:.45;pointer-events:none}`;
  let drawn = 0; // frames drawn: Oto's window glow only takes a new one (1.9.10)
  let o = o0, enabled = false, userOff = false, timer = 0, lastDraw = 0, lastProbe = 0, video = null, rvfc = 0, shown = false, gone = 0;
  // 256 points across (enough that stretched copies don't look blocky, and small enough to draw several of them)
  let W = 256, H = 144, crop = { x: 0, y: 0, w: 1, h: 1 }, sc = crop, lastEase = 0, cropSeen = null, barsMoved = 0, geo = null, shape = '';
  cv.width = W; cv.height = H;
  const n = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };

  const player = () => doc.querySelector('ytd-watch-flexy:not([hidden]) #movie_player');
  const theaterNow = () => !!doc.querySelector('ytd-watch-flexy[theater]:not([hidden]), ytd-watch-flexy[full-bleed-player]:not([hidden])');
  const usable = () => {
    if (!enabled || userOff || doc.hidden) return false;
    // (1.9.9) fullscreen too, when Player sizes is All or Fullscreen: there the glow fills the screen around the video
    if (doc.fullscreenElement && !(o.layouts === 'all' || o.layouts === 'fullscreen')) return false;
    if (!/^\/watch/.test(location.pathname) || (!o.light && !root.hasAttribute('dark'))) return false;
    const p = player();
    if (!p || p.classList.contains('ytp-player-minimized')) return false;
    // (1.9.16) no light when there's no picture to light from (cases the "Ambient light for YouTube" extension handles,
    // checked against Oto's own): the video has ended and YouTube's end screen sits over it; autoplay is off and the
    // video hasn't started (its thumbnail covers it); the video plays in a picture-in-picture window instead; a 360° video
    if (p.classList.contains('ended-mode')) return false;
    if (p.classList.contains('ytp-webgl-spherical')) return false; // a 360° video: what shows is a view drawn from the frame, not the frame
    if (p.classList.contains('unstarted-mode')) { const th = p.querySelector('.ytp-cued-thumbnail-overlay'); if (th && getComputedStyle(th).display !== 'none') return false; }
    if (doc.pictureInPictureElement && doc.pictureInPictureElement === p.querySelector('video.html5-main-video')) return false;
    const mode = doc.fullscreenElement ? 'fullscreen' : theaterNow() ? 'theater' : 'normal';
    if (o.layouts !== 'all' && o.layouts !== mode) return false;
    const v = p.querySelector('video.html5-main-video');
    return v && v.videoWidth > 0 ? v : false;
  };
  // A fade-out along one direction: the picture starts at `a` (px, inside the element) and is `len` long; the light
  // reaches `e` px past each end. Light is full up to the fade start, then falls along the curve to nothing.
  // (1.9.10) the same fade as stops [px, strength], put straight into the small canvas: two CSS masks over the big area
  // cost more every frame than the whole light
  const fadeStops = (a, len, e) => {
    if (e < 1) return null;
    const f = n(o.fadeStart, -50, 100, 15) / 100 * e, curve = 16 / (n(o.fadeCurve, 1, 100, 35) * 0.64), pts = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12, d = f + (e - f) * t; if (d >= 0) pts.push([d, 1 - Math.pow(t, curve)]); }
    const first = pts.length ? pts[0][1] : 1;
    return [...pts.slice().reverse().map(([d, al]) => [a - d, al]), [a, first], [a + len, first], ...pts.map(([d, al]) => [a + len + d, al])];
  };
  const fadeGrad = (g, stops, k, vertical) => {
    const lo = stops[0][0] / k, hi = stops[stops.length - 1][0] / k, span = Math.max(1e-3, hi - lo);
    const gr = vertical ? g.createLinearGradient(0, lo, 0, hi) : g.createLinearGradient(lo, 0, hi, 0);
    let last = -1;
    for (const [px, al] of stops) { const at = Math.min(1, Math.max(last, (px / k - lo) / span)); gr.addColorStop(at, `rgba(0,0,0,${al.toFixed(3)})`); last = at; }
    return gr;
  };
  // (1.9.9) Black bars filled with the glow: a blurred copy of the picture, stretched over the whole video and cut out
  // where the picture is, laid over the bars (above the video, under YouTube's controls and captions).
  const bars = doc.createElement('div'), bcv = doc.createElement('canvas'), bctx = bcv.getContext('2d');
  bars.className = 'oto-amb-bars'; bcv.width = 192; bcv.height = 108; bars.appendChild(bcv);
  const bwork = doc.createElement('canvas'), bwctx = bwork.getContext('2d'); let bfilt = 'none', bpad = 0; // (1.9.10) blurred in the small canvas, not by CSS at full size
  // (1.9.16) Black bars: Off · Middle · Fill (Fill normally), a stepped slider in the panel on the player (not in Oto's
  // settings); the bars are always looked for
  const fillAmt = () => n(o.barsFill, 0, 100, 100) / 100;
  const useCrop = () => true;
  const hasBars = () => sc.w < 0.995 || sc.h < 0.995; // (sc: the crop on screen, gliding to what the finder found)
  // In fullscreen the same layer covers the whole screen: the empty space around the video gets the full glow, the
  // bars inside the picture as much as Black bars says. bgeo: the video and the picture inside the layer, as fractions.
  let bgeo = null;
  const placeBars = (full, pr) => {
    const box = video && video.parentElement, fs = !!doc.fullscreenElement;
    const area = fs ? pr : full;
    const sides = fs && (full.width < pr.width - 4 || full.height < pr.height - 4);
    // in the page: cut the bars off the video and let the light behind show (dimmed for less than Fill, below)
    const clear = !fs && shown && !!video && fillAmt() > 0 && hasBars();
    if (clear) {
      const E = video.getBoundingClientRect(), rs = root.style;
      const P = { left: full.left + full.width * sc.x, top: full.top + full.height * sc.y, width: full.width * sc.w, height: full.height * sc.h };
      rs.setProperty('--oab-t', `${Math.max(0, P.top - E.top).toFixed(1)}px`); rs.setProperty('--oab-b', `${Math.max(0, E.bottom - P.top - P.height).toFixed(1)}px`);
      rs.setProperty('--oab-l', `${Math.max(0, P.left - E.left).toFixed(1)}px`); rs.setProperty('--oab-r', `${Math.max(0, E.right - P.left - P.width).toFixed(1)}px`);
    }
    if (clear !== root.hasAttribute('oto-bars-clear')) root.toggleAttribute('oto-bars-clear', clear);
    const dim = clear && fillAmt() < 1;
    if (!shown || !box || !(sides || dim)) { bars.style.opacity = '0'; bgeo = null; return; }
    if (bars.parentElement !== box) box.appendChild(bars);
    const br = box.getBoundingClientRect(), s = bars.style;
    s.left = `${area.left - br.left}px`; s.top = `${area.top - br.top}px`; s.width = `${area.width}px`; s.height = `${area.height}px`;
    const bb = Math.max(8, Math.round(Math.min(area.width, area.height) * 0.035)), kb = bb / (area.width / bcv.width);
    bpad = Math.ceil(kb * 2); if (bwork.width !== bcv.width + 2 * bpad) { bwork.width = bcv.width + 2 * bpad; bwork.height = bcv.height + 2 * bpad; }
    bfilt = `blur(${kb.toFixed(2)}px) saturate(${n(o.colors, 0, 200, 135) / 100}) brightness(${n(o.brightness, 50, 150, 100) / 100})`;
    s.opacity = dim ? '1' : String(n(o.strength, 0, 100, 85) / 100);
    const fx = (v, a, len) => (v - a) / len;
    const vid = { x: fx(full.left, area.left, area.width), y: fx(full.top, area.top, area.height), w: full.width / area.width, h: full.height / area.height };
    bgeo = { dim, vid, pic: { x: vid.x + vid.w * sc.x, y: vid.y + vid.h * sc.y, w: vid.w * sc.w, h: vid.h * sc.h } };
    drawBars();
  };
  const drawBars = () => {
    if (!bgeo) return;
    const BW = bcv.width, BH = bcv.height, { vid, pic } = bgeo, amt = hasBars() ? fillAmt() : 0;
    if (bgeo.dim) { // in the page, less than Fill: the bars darkened over the light (drawn once, it doesn't move)
      if (bgeo.done === amt) return;
      bctx.clearRect(0, 0, BW, BH); bctx.fillStyle = `rgba(0,0,0,${(1 - amt).toFixed(3)})`; bctx.fillRect(0, 0, BW, BH); bctx.clearRect(BW * pic.x, BH * pic.y, BW * pic.w, BH * pic.h);
      bgeo.done = amt; return;
    }
    try {
      // the picture stretched over everything (and a little past, so the blur stays even at the edges), blurred
      bwctx.clearRect(0, 0, bwork.width, bwork.height); bwctx.drawImage(cv, 0, 0, W, H, 0, 0, bwork.width, bwork.height);
      bctx.globalCompositeOperation = 'source-over'; bctx.clearRect(0, 0, BW, BH);
      bctx.filter = bfilt; bctx.drawImage(bwork, -bpad, -bpad); bctx.filter = 'none';
      bctx.globalCompositeOperation = 'destination-out';
      if (amt < 1) { bctx.fillStyle = `rgba(0,0,0,${(1 - amt).toFixed(3)})`; bctx.fillRect(BW * vid.x, BH * vid.y, BW * vid.w, BH * vid.h); } // the bars in the picture: as much as Black bars says
      bctx.fillStyle = '#000'; bctx.fillRect(BW * pic.x, BH * pic.y, BW * pic.w, BH * pic.h); // never over the picture
      bctx.globalCompositeOperation = 'source-over';
    } catch (e) {}
  };
  const drawLevels = () => {
    if (!plan) return;
    const { pad, rects, filt } = plan;
    try {
      wctx.clearRect(0, 0, work.width, work.height); wctx.imageSmoothingQuality = 'high'; // (a new canvas size resets it)
      for (const [x, y, w, h, rr] of rects) {
        if (rr > 0.6 && wctx.roundRect) { wctx.save(); wctx.beginPath(); wctx.roundRect(x + pad, y + pad, w, h, rr); wctx.clip(); wctx.drawImage(cv, x + pad, y + pad, w, h); wctx.restore(); }
        else wctx.drawImage(cv, x + pad, y + pad, w, h);
      }
      octx.clearRect(0, 0, out.width, out.height);
      octx.filter = filt; octx.drawImage(work, -pad, -pad); octx.filter = 'none'; // the margin keeps the blur even at the window's edge
      if (plan.gx || plan.gy) { // the fade-out at the light's ends
        octx.globalCompositeOperation = 'destination-in';
        if (plan.gx) { octx.fillStyle = plan.gx; octx.fillRect(0, 0, out.width, out.height); }
        if (plan.gy) { octx.fillStyle = plan.gy; octx.fillRect(0, 0, out.width, out.height); }
        octx.globalCompositeOperation = 'source-over';
      }
    } catch (e) {}
  };
  // the glow follows the picture itself: in theatre mode the player is wider than the video (the bars at the sides
  // are made see-through above, so the glow fills them), and black bars inside the picture are left out
  const place = () => {
    const p = player();
    if (!p) return;
    const pr = p.getBoundingClientRect();
    let r = { left: pr.left, top: pr.top, width: pr.width, height: pr.height };
    if (video && video.videoWidth && video.videoHeight) {
      const k = Math.min(pr.width / video.videoWidth, pr.height / video.videoHeight), w = video.videoWidth * k, h = video.videoHeight * k;
      r = { left: pr.left + (pr.width - w) / 2, top: pr.top + (pr.height - h) / 2, width: w, height: h };
    }
    const full = r;
    placeBars(full, pr);
    // (1.9.18) Black bars Off: the bars stay black, and the light is laid around the whole video, bars and all, so it still
    // spreads out past them on every side (made from the picture only, so the bars don't darken it). It used to stop
    // hard at the bars' outer edge, leaving the space beside them dark.
    const keepBars = !fillAmt() && hasBars() && !doc.fullscreenElement;
    if (!keepBars) r = { left: r.left + r.width * sc.x, top: r.top + r.height * sc.y, width: r.width * sc.w, height: r.height * sc.h };
    const s = layer.style;
    s.left = `${r.left + scrollX}px`; s.top = `${r.top + scrollY}px`; s.width = `${r.width}px`; s.height = `${r.height}px`;
    // The copies: how many and how big. Each is `step` % of the picture bigger than the last; widths grow by that much
    // of the picture's width and heights by the same number of pixels, so the light reaches equally far on every side.
    // Two smaller copies sit under the picture: blurred, they make the light right at its edge as strong as the picture.
    // Spread up to 100%: more copies, each one `step` bigger. (1.9.16) Above 100%: the same copies, set further apart.
    // Adding more copies the same distance apart changed nothing that could be seen: each spot shows the nearest copy, so
    // the light beside the picture looked the same at 400% as at 100%, only reaching past the window. Copies further
    // apart are bigger zooms of the picture, so its colours reach further out.
    const step0 = n(o.step, 1, 60, 12) / 100, sp = n(o.spread, 0, 400, 100) / 100, INNER = 2;
    let outer = Math.min(46, Math.round(Math.min(sp, 1) / step0)), step = step0;
    if (sp > 1 && outer) { step = step0 * sp; if (step > 0.6) { outer = Math.min(46, Math.ceil((outer * step) / 0.6)); step = (step0 * sp * Math.round(1 / step0)) / outer; } }
    const istep = step0; // the copies inside the picture keep the small step
    // (1.9.19) Black bars Off: one big copy of the whole video instead of the stack, the way the "Ambient light for
    // YouTube" extension lays its light. Every copy in the stack had its own edge between picture and bar, and all those
    // edges showed as blocks and streaks around the video.
    const single = keepBars && outer > 0;
    const want = `${outer}|${step}|${W}x${H}|${single}`;
    if (want !== shape) {
      shape = want;
      levels = [];
      if (single) levels.push({ pos: outer });
      else for (let pos = outer; pos >= -INNER; pos--) levels.push({ pos }); // biggest first: later (smaller) copies are drawn on top
    }
    const ex = (r.width * step * outer) / 2, ey = ex;
    // The light stays inside the page: a blurred layer cut off by the window's edge shows a hard bright line there.
    const pageW = root.clientWidth, x0 = Math.max(r.left - ex, 0), x1 = Math.min(r.left + r.width + ex, pageW);
    const y0 = Math.max(r.top + scrollY - ey, 0) - scrollY, y1 = r.top + r.height + ey;
    const w = wrap.style, WW = Math.max(1, x1 - x0), WH = Math.max(1, y1 - y0);
    w.left = `${x0 - r.left}px`; w.top = `${y0 - r.top}px`; w.width = `${WW}px`; w.height = `${WH}px`;
    // The copies get the player's rounded corners: square ones peeked out past the picture's round corners as little
    // bright tips, seen with little blur (1.7.7).
    let rad = 0;
    // (YouTube rounds and clips a box a few levels above the player, #ytd-player, so look up to the watch page itself)
    for (let e = video || p, k = 0; e && k < 10 && !rad && e.tagName !== 'YTD-WATCH-FLEXY'; e = e.parentElement, k++) { try { rad = parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0; } catch (err) {} }
    // However low Blur is set, there's always enough to melt the copies into one glow: with too little, each copy's
    // edge showed as a hard frame around the video (1.7.7). The floor is a third of the gap between two copies.
    const blurPx = Math.max(Math.round(r.height * 0.0025 * n(o.blur, 0, 100, 30)), single ? Math.round(r.height * 0.2) : outer ? Math.round((r.width * step) / 2 * 0.34) : 0); // (no copies around the picture: nothing to melt; one big copy: blurred enough that no detail of the picture shows)
    layer.style.setProperty('--oa-blur', `${blurPx}px`);
    // the small canvas: one point for every `k` pixels on screen, k about a third of the blur (finer shows nothing
    // more once blurred); never more than 768 x 1600 points. (1.9.12) A sixth of the blur, not a third: with little
    // blur the copies' edges showed as blocky lines once the picture was stretched.
    let k = Math.max(1.5, blurPx / 6);
    k = Math.max(k, WW / 768, WH / 1600);
    const gw = Math.max(1, Math.round(WW / k)), gh = Math.max(1, Math.round(WH / k)), kb = blurPx / k, pad = Math.ceil(kb * 3);
    const colors = n(o.colors, 0, 200, 135) / 100, bright = n(o.brightness, 50, 150, 100) / 100;
    const key = [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), x0 | 0, y0 | 0, WW | 0, WH | 0, outer, step, blurPx, rad, colors, bright, n(o.fadeStart, -50, 100, 15), n(o.fadeCurve, 1, 100, 35), fillAmt() > 0, hasBars(), !!doc.fullscreenElement, Math.round(full.top), Math.round(full.height)].join('|');
    if (key !== planKey) {
      planKey = key;
      if (out.width !== gw || out.height !== gh) { out.width = gw; out.height = gh; }
      if (work.width !== gw + 2 * pad || work.height !== gh + 2 * pad) { work.width = gw + 2 * pad; work.height = gh + 2 * pad; }
      const cx = r.left - x0 + r.width / 2, cy = r.top - y0 + r.height / 2;
      const rects = levels.map(({ pos }) => {
        const st = pos > 0 ? step : istep, sx = Math.max(0.02, 1 + st * pos), sy = Math.max(0.02, 1 + st * pos * (r.width / r.height)), cw = r.width * sx, ch = r.height * sy;
        return [(cx - cw / 2) / k, (cy - ch / 2) / k, cw / k, ch / k, rad ? (rad * Math.min(sx, sy)) / k : 0];
      });
      const sx0 = fadeStops(r.left - x0, r.width, ex), sy0 = fadeStops(r.top - y0, r.height, ey);
      plan = { info: { copies: rects.length, step: Math.round(step * 1000) / 1000, blur: `blur(${blurPx}px) saturate(${colors}) brightness(${bright})`, radius: rad, k }, pad, rects, filt: `blur(${kb.toFixed(2)}px) saturate(${colors}) brightness(${bright})`, gx: sx0 && fadeGrad(octx, sx0, k, false), gy: sy0 && fadeGrad(octx, sy0, k, true) };
      if (shown) drawLevels();
    }
    // The fade-out: full light up to `fadeStart` % of the spread, then fading along a curve to nothing at its end.
    geo = { pic: [r.left, r.top, r.width, r.height], ex, ey, step, istep, outer, inner: INNER, single, cut: null, cutX: false, cutY: false };
  };
  // Black bars: about once a second a tiny copy of the frame is checked for dark rows and columns at its edges. A
  // change is only used once it has been seen twice in a row, so a dark scene doesn't make the glow jump.
  const rcv = doc.createElement('canvas'), rctx = rcv.getContext('2d', { willReadFrequently: true });
  // (1.9.18) each end on its own: [first, last] as fractions of the frame, null where the fine look finds no edge near
  // the guess (or no guess was given)
  const refine = (vertical, gA, gZ) => {
    const L = 480, S = 48; // along the bars' direction: L points; across: S samples
    rcv.width = vertical ? S : L; rcv.height = vertical ? L : S;
    let d;
    try { rctx.drawImage(video, 0, 0, rcv.width, rcv.height); d = rctx.getImageData(0, 0, rcv.width, rcv.height).data; } catch (e) { return [null, null]; }
    const dk = (i) => d[i] < 26 && d[i + 1] < 26 && d[i + 2] < 26;
    const lineDark = (k) => { let light = 0; for (let j = 1; j < S - 1; j++) { const i = vertical ? (k * S + j) * 4 : (j * L + k) * 4; if (!dk(i) && ++light > 4) return false; } return true; };
    const max = Math.round(L * 0.38);
    const end = (g, fromEnd) => {
      if (g === null || g === undefined) return null;
      let k = 0; while (k < max && lineDark(fromEnd ? L - 1 - k : k)) k++;
      const v = (k + 0.6) / L; // (+0.6: the line where bar and picture blend counts as bar)
      return Math.abs(v - g) < 0.025 ? (v < 0.004 ? 0 : v) : null;
    };
    return [end(gA, false), end(gZ, true)];
  };
  // (1.9.16) Oto's black-bar finder, second version. Ideas learned from how the open-source "Ambient light for
  // YouTube" extension looks for bars (Ryo pointed at it); the code is Oto's own:
  //  - the bars' colour is read from the outermost lines of the frame (their middle half by brightness, so a logo or a
  //    stray light point doesn't count); only a black-ish grey counts as a bar
  //  - seven lines across the frame (moved a little every look, so the same logo isn't met every time) are followed
  //    from each edge inwards to where the picture starts; a spot that isn't bar-coloured only counts as picture when
  //    the next lines aren't either (a letter or a logo in the bar is stepped over)
  //  - most of the lines must agree, and the two ends (top and bottom, or left and right) with each other; when they
  //    don't (a title or an animation over one bar), that look says nothing
  //  - looks are kept for a moment: the size most of them agree on is taken, bars that keep moving the same way are
  //    followed at once, and a dark scene can't make the bars bigger (its dark edges look like bar)
  const FW = 192, FH = 108;
  const fcv = doc.createElement('canvas'); fcv.width = FW; fcv.height = FH;
  const fctx = fcv.getContext('2d', { willReadFrequently: true });
  const barLooks = { t: [], b: [], l: [], r: [] };
  let shift = 0, lastRefine = 0;
  const at = (axis, k, j) => (axis === 'y' ? (k * FW + j) * 4 : (j * FW + k) * 4); // k: across the bars, j: along them
  const barTone = (d, axis, end) => { // one end's outermost two lines
    const along = axis === 'y' ? FW : FH, across = axis === 'y' ? FH : FW, pts = [];
    for (const k of end ? [across - 3, across - 2] : [1, 2]) for (let j = 4; j < along - 4; j += 3) { const i = at(axis, k, j); pts.push([d[i], d[i + 1], d[i + 2]]); }
    pts.sort((p, q) => p[0] + p[1] + p[2] - (q[0] + q[1] + q[2]));
    const mid = pts.slice(pts.length >> 2, pts.length - (pts.length >> 2));
    const c = [0, 1, 2].map((ch) => mid.reduce((sum, p) => sum + p[ch], 0) / mid.length);
    return c[0] + c[1] + c[2] <= 60 && Math.max(...c) - Math.min(...c) <= 10 ? c : null;
  };
  const like = (d, axis, k, j, c) => { // five points along the line around j, averaged: still the bar's colour?
    const along = axis === 'y' ? FW : FH;
    let r = 0, g = 0, b = 0;
    for (let o = -2; o <= 2; o++) { const i = at(axis, k, Math.min(along - 1, Math.max(0, j + o))); r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    r /= 5; g /= 5; b /= 5;
    return Math.abs(r + g + b - (c[0] + c[1] + c[2])) <= 30 && Math.abs(r - c[0]) <= 16 && Math.abs(g - c[1]) <= 16 && Math.abs(b - c[2]) <= 16;
  };
  const edgeAt = (d, axis, j, c, fromEnd) => {
    const across = axis === 'y' ? FH : FW, max = Math.round(across * 0.38);
    for (let st = 0; st < max; st++) {
      const k = fromEnd ? across - 1 - st : st, dir = fromEnd ? -1 : 1;
      if (like(d, axis, k, j, c)) continue;
      if (!like(d, axis, k + dir, j, c) && !like(d, axis, k + 2 * dir, j, c)) return st;
    }
    return max;
  };
  // (1.9.18) each end on its own: [first, last] in points, null for an end that says nothing. The two ends no longer have
  // to match: bars moving up or down together, or only one of them sliding, were ignored until they matched again
  // (the fill waited, then jumped).
  const readAxis = (d, axis) => {
    const c0 = barTone(d, axis, false), c1 = barTone(d, axis, true);
    if (!c0 && !c1) return [0, 0]; // neither end's outermost lines are black: no bars that way
    const along = axis === 'y' ? FW : FH, across = axis === 'y' ? FH : FW, a = [], z = [];
    for (let n = 0; n < 7; n++) { const j = Math.round(along * (0.13 + 0.12 * n + 0.03 * shift)); if (c0) a.push(edgeAt(d, axis, j, c0, false)); if (c1) z.push(edgeAt(d, axis, j, c1, true)); }
    const agree = (v) => { if (!v.length) return null; const m = [...v].sort((p, q) => p - q)[3], ok = v.filter((x) => Math.abs(x - m) <= 1); return ok.length >= 4 ? Math.min(...ok) : null; };
    const max = Math.round(across * 0.38);
    let A = agree(a), Z = agree(z); // an end whose outermost lines aren't black (something over that bar) says nothing
    if (A !== null && Z !== null && A >= max && Z >= max) return [null, null]; // (nearly) all black: says nothing
    if (A !== null && A >= max) A = null; if (Z !== null && Z >= max) Z = null;
    const thin = (v) => (v !== null && v < 2 ? 0 : v); // a hair-thin dark edge isn't a bar
    return [thin(A), thin(Z)];
  };
  const darkPicture = (d, ty, lx) => { // the middle of the picture, inside the bars: is the scene dark?
    let sum = 0, n = 0;
    for (let y = Math.max(ty + 2, 4); y < FH - Math.max(ty + 2, 4); y += 4) for (let x = Math.max(lx + 2, 6); x < FW - Math.max(lx + 2, 6); x += 6) { const i = (y * FW + x) * 4; sum += d[i] + d[i + 1] + d[i + 2]; n++; }
    return n > 0 && sum / n < 90;
  };
  const decide = (axis, v, cur) => {
    const h = barLooks[axis];
    if (v === null) return cur;
    h.push(v); if (h.length > 6) h.shift();
    // (1.9.17) follow quickly, so bars sliding in or out are filled smoothly instead of in late jumps: while bars are
    // moving, each look a little away is taken at once; otherwise two looks in a row agreeing on a new size are enough,
    // when the fine look (refine) finds an edge right there too
    if (v !== cur && Math.abs(v - cur) <= 8) {
      const prev = h.length >= 2 ? h[h.length - 2] : null;
      const moving = performance.now() - barsMoved < 1500, twice = prev !== null && Math.abs(prev - v) <= 1 && Math.abs(prev - cur) > 0;
      if (moving || twice) return v; // (the fine look then checks the edge is really there)
    }
    if (h.length >= 3) { // moving the same way, a little each look: follow now (bars sliding in or out)
      const [p, q, r] = h.slice(-3);
      if (r !== p && (r - q) * (q - p) >= 0 && Math.abs(r - q) <= 8 && Math.abs(q - p) <= 8) return r;
    }
    let best = cur, bc = 0;
    for (const x of h) { const c = h.filter((y) => Math.abs(y - x) <= 1).length; if (c > bc || (c === bc && x < best)) { best = x; bc = c; } }
    return bc >= 2 && bc * 2 >= h.length ? best : cur;
  };
  const findBars = () => {
    let d;
    try { fctx.drawImage(video, 0, 0, FW, FH); d = fctx.getImageData(0, 0, FW, FH).data; } catch (e) { return; } // protected video: keep as is
    shift = (shift + 1) % 3;
    // the crop as four ends, in points: top, bottom, left, right
    const cur = { t: Math.round(crop.y * FH), b: Math.round((1 - crop.y - crop.h) * FH), l: Math.round(crop.x * FW), r: Math.round((1 - crop.x - crop.w) * FW) };
    const fr = { t: crop.y, b: 1 - crop.y - crop.h, l: crop.x, r: 1 - crop.x - crop.w };
    const [t0, b0] = readAxis(d, 'y'), [l0, r0] = readAxis(d, 'x'), look = { t: t0, b: b0, l: l0, r: r0 };
    const lo = (p, q) => (p === null ? q : q === null ? p : Math.min(p, q));
    const ty = lo(t0, b0), lx = lo(l0, r0);
    if (darkPicture(d, ty || 0, lx || 0)) for (const k in look) if (look[k] !== null && look[k] > cur[k] + 1) look[k] = null; // a dark scene can't grow them
    const nx = {}; let moved = false;
    for (const k of ['t', 'b', 'l', 'r']) { nx[k] = decide(k, look[k], cur[k]); if (Math.abs(nx[k] - cur[k]) > 1 || (nx[k] === 0) !== (fr[k] < 0.004)) moved = true; }
    const now = performance.now();
    if (!moved) { // settled: once a second, check the exact edges (after a slide the last look can be a point short)
      // (1.9.18) right after bars moved, every look: a slow slide changes less than a point between looks, so it was only
      // caught up in steps, and could end a point short for a second
      if ((crop.x || crop.y || crop.w < 1 || crop.h < 1) && now - lastRefine > (now - barsMoved < 1500 ? 0 : 1000)) {
        lastRefine = now;
        const [ft, fb] = refine(true, fr.t || null, fr.b || null), [fl, frr] = refine(false, fr.l || null, fr.r || null);
        const got = { t: ft ?? fr.t, b: fb ?? fr.b, l: fl ?? fr.l, r: frr ?? fr.r };
        if (['t', 'b', 'l', 'r'].some((k) => Math.abs(got[k] - fr[k]) > 0.002)) { barsMoved = now; setCrop(got); }
      }
      return;
    }
    // the frame's edges to within one point; one finer look finds them to the pixel, so the fill leaves no thin black
    // line along the picture and cuts none of it off. An end the fine look can't find there stays as it was.
    const want = (k, D) => (nx[k] ? nx[k] / D : 0);
    const [ft, fb] = refine(true, want('t', FH), want('b', FH)), [fl, frr] = refine(false, want('l', FW), want('r', FW));
    const pick = (f, k, D) => (f !== null ? f : nx[k] === 0 ? 0 : (Math.abs(nx[k] - cur[k]) <= 1 ? fr[k] : nx[k] / D));
    const got = { t: pick(ft, 't', FH), b: pick(fb, 'b', FH), l: pick(fl, 'l', FW), r: pick(frr, 'r', FW) };
    if (['t', 'b', 'l', 'r'].every((k) => Math.abs(got[k] - fr[k]) < 1e-4)) return;
    barsMoved = now;
    // while the bars move the cut glides between looks over one frame's time (so it moves as smoothly as the bars)
    root.style.setProperty('--oab-tr', `${Math.round(1000 / n(o.fps, 5, 60, 30))}ms`);
    setCrop(got);
  };
  const setCrop = (e) => { crop = { x: e.l, y: e.t, w: Math.max(0.05, 1 - e.l - e.r), h: Math.max(0.05, 1 - e.t - e.b) }; place(); };

  const draw = () => {
    if (!video) return;
    const now = performance.now();
    if (useCrop() && now - lastProbe > (now - barsMoved < 1500 ? 0 : 60)) { lastProbe = now; findBars(); } // every frame while bars move (1.9.18: every 60 ms otherwise, so a slide is caught at once)
    // (1.9.17) the crop on screen glides to the one found (about 40 ms to close most of the gap), so the fill and the
    // light follow sliding bars smoothly instead of stepping from look to look
    if (sc !== crop) {
      const a = 1 - Math.exp(-Math.min(200, now - (lastEase || now - 33)) / 40), g = (p, q) => (Math.abs(q - p) < 0.0008 ? q : p + (q - p) * a);
      const e = { x: g(sc.x, crop.x), y: g(sc.y, crop.y), w: g(sc.w, crop.w), h: g(sc.h, crop.h) };
      sc = e.x === crop.x && e.y === crop.y && e.w === crop.w && e.h === crop.h ? crop : e;
      place();
    }
    lastEase = now;
    try {
      const vw = video.videoWidth, vh = video.videoHeight;
      if (!fillAmt() && hasBars() && !doc.fullscreenElement) {
        // (1.9.18) Black bars Off, like the "Ambient light for YouTube" extension but softer: the light is made from the
        // whole video, bars and all, so it comes from where the picture is and the space beside the bars stays dim.
        // Where the bars are, a quarter-bright stretch of the picture instead of pure black, so the light fades into
        // those sides gently (pure black left hard dark wedges beside the light).
        const px = vw * sc.x, py = vh * sc.y, pw = vw * sc.w, ph = vh * sc.h;
        ctx.drawImage(video, px, py, pw, ph, 0, 0, W, H);
        ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(0, 0, W, H);
        ctx.drawImage(video, px, py, pw, ph, W * sc.x, H * sc.y, W * sc.w, H * sc.h);
      } else ctx.drawImage(video, vw * sc.x, vh * sc.y, vw * sc.w, vh * sc.h, 0, 0, W, H);
    } catch (e) {}
    if (!doc.fullscreenElement) drawLevels();
    drawBars();
    lastDraw = now;
    drawn++;
  };
  const onFrame = () => {
    rvfc = 0;
    if (!video || !shown) return;
    if (performance.now() - lastDraw >= 1000 / n(o.fps, 5, 60, 30) - 2) draw();
    rvfc = video.requestVideoFrameCallback(onFrame);
  };

  // the settings that only change how things look
  const looks = () => {
    const s = layer.style;
    s.setProperty('--oa-strength', String(n(o.strength, 0, 100, 85) / 100));
    s.setProperty('--oa-fade', `${n(o.fade, 0, 5000, 600)}ms`);
    s.setProperty('--oa-bright', String(n(o.brightness, 50, 150, 100) / 100));
    s.setProperty('--oa-colors', String(n(o.colors, 0, 200, 135) / 100));
    s.setProperty('--oa-edge', `${Math.round(n(o.edge, 0, 100, 0) * 0.9)}px`);
    for (const k of ['--oa-fade', '--oa-bright', '--oa-colors']) bars.style.setProperty(k, s.getPropertyValue(k)); // (the bar fill isn't inside the layer)
    const res = { low: [128, 72], high: [512, 288] }[o.res] || [256, 144];
    if (res[0] !== W) { W = res[0]; H = res[1]; cv.width = W; cv.height = H; shape = ''; if (shown) { place(); draw(); } }
    if (!useCrop() && (crop.w !== 1 || crop.h !== 1)) { crop = sc = { x: 0, y: 0, w: 1, h: 1 }; cropSeen = null; if (shown) { place(); draw(); } }
    // page look: text shadows, buttons and boxes, thumbnails (only what differs from YouTube's own)
    const text = n(o.text, 0, 100, 0), boxes = n(o.boxes, 0, 200, 100) / 100, thumbs = n(o.thumbs, 20, 100, 100) / 100;
    let css = '';
    if (text) { const a = (text / 100).toFixed(2); css += `html[oto-ambient] ytd-watch-flexy{text-shadow:0 0 ${(text * 0.06).toFixed(1)}px rgba(0,0,0,${a}),0 1px ${(text * 0.03).toFixed(1)}px rgba(0,0,0,${a})}`; }
    if (boxes !== 1) {
      const d = Math.min(1, 0.1 * boxes).toFixed(3), l = Math.min(1, 0.05 * boxes).toFixed(3);
      css += `html[oto-ambient][dark]{--yt-spec-badge-chip-background:rgba(255,255,255,${d});--yt-spec-10-percent-layer:rgba(255,255,255,${d})}html[oto-ambient]:not([dark]){--yt-spec-badge-chip-background:rgba(0,0,0,${l});--yt-spec-10-percent-layer:rgba(0,0,0,${l})}`;
    }
    if (thumbs !== 1) css += `html[oto-ambient] ytd-watch-flexy ytd-thumbnail img,html[oto-ambient] ytd-watch-flexy yt-thumbnail-view-model img,html[oto-ambient] ytd-watch-flexy .yt-lockup-view-model img{filter:brightness(${thumbs})}`;
    look.textContent = css;
    root.toggleAttribute('oto-immersive', !!(o.on && o.immersive));
    root.toggleAttribute('oto-header', !!(o.on && o.header !== false));
    if (shown) place();
  };
  const show = (v) => {
    if (video !== v) {
      if (video && rvfc) { video.cancelVideoFrameCallback(rvfc); rvfc = 0; }
      video = v; crop = sc = { x: 0, y: 0, w: 1, h: 1 }; cropSeen = null; for (const k in barLooks) barLooks[k].length = 0; lastProbe = 0;
    }
    if (!layer.isConnected) doc.body.prepend(layer);
    if (!style.isConnected) doc.head.appendChild(style);
    if (!look.isConnected) doc.head.appendChild(look);
    clearTimeout(gone);
    root.setAttribute('oto-ambient', '');
    root.toggleAttribute('oto-theater', theaterNow());
    place();
    if (!shown) { shown = true; draw(); layer.classList.add('on'); }
    if (!rvfc && video.requestVideoFrameCallback) rvfc = video.requestVideoFrameCallback(onFrame);
  };
  // the glow fades out first; YouTube's own look comes back once it has gone
  const hide = () => {
    if (!shown) return;
    shown = false;
    layer.classList.remove('on');
    bars.style.opacity = '0';
    root.removeAttribute('oto-bars-clear');
    if (video && rvfc) { video.cancelVideoFrameCallback(rvfc); rvfc = 0; }
    clearTimeout(gone);
    gone = setTimeout(() => { if (!shown) { root.removeAttribute('oto-ambient'); root.removeAttribute('oto-theater'); } }, n(o.fade, 0, 5000, 600));
  };
  const check = () => { const v = usable(); if (v) show(v); else hide(); }; // show() also re-places the glow
  // a still picture (paused, seeking) still needs a fresh frame
  const still = (e) => { if (shown && e.target === video) draw(); };
  // (1.9.16) YouTube keeps the same <video> for the next video, an ad, or a jump to elsewhere in this one. The bars
  // found for what played before were kept until new looks changed them (the new video could be cut wrongly for a
  // moment), and the light showed the old picture until the first new frame. Now they start over.
  const fresh = (e) => {
    if (e.target !== video) return;
    for (const k in barLooks) barLooks[k].length = 0; cropSeen = null; lastProbe = 0;
    if (e.type !== 'seeked' && (crop.x || crop.y)) { crop = sc = { x: 0, y: 0, w: 1, h: 1 }; if (shown) place(); }
    if (e.type === 'emptied') { try { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); } catch (er) {} check(); }
  };
  const scrolled = () => root.toggleAttribute('oto-scrolled', scrollY > 40);
  // G switches the glow off and on in this tab (not while typing, and not with Ctrl/Alt/Cmd)
  const keyG = (e) => {
    if (!o.key || e.repeat || e.ctrlKey || e.altKey || e.metaKey || String(e.key).toLowerCase() !== 'g') return;
    const t = e.target, tag = t && t.tagName;
    if (t && (t.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT')) return;
    if (!/^\/watch/.test(location.pathname)) return;
    userOff = !userOff; check();
    btn.setAttribute('aria-pressed', String(!!o.on && !userOff));
  };
  const tick = () => { check(); timer = setTimeout(tick, 700); }; // the page changes without telling (theatre mode, layout, new video)
  const events = [['resize', () => shown && place()], ['yt-navigate-finish', check], ['fullscreenchange', check], ['visibilitychange', check], ['scroll', scrolled], ['keydown', keyG]];
  const add = () => { for (const [e, f] of events) addEventListener(e, f, { capture: true, passive: e !== 'keydown' }); doc.addEventListener('seeked', still, true); doc.addEventListener('loadeddata', still, true); for (const ev of ['emptied', 'loadstart', 'seeked']) doc.addEventListener(ev, fresh, true); for (const ev of ['ended', 'enterpictureinpicture', 'leavepictureinpicture']) doc.addEventListener(ev, check, true); scrolled(); tick(); };
  const remove = () => { for (const [e, f] of events) removeEventListener(e, f, { capture: true }); doc.removeEventListener('seeked', still, true); doc.removeEventListener('loadeddata', still, true); for (const ev of ['emptied', 'loadstart', 'seeked']) doc.removeEventListener(ev, fresh, true); for (const ev of ['ended', 'enterpictureinpicture', 'leavepictureinpicture']) doc.removeEventListener(ev, check, true); clearTimeout(timer); hide(); root.removeAttribute('oto-scrolled'); };
  // ---- the button in the player's controls and its small panel (built with the DOM: YouTube allows no HTML strings)
  const SVG = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, at) => { const e = doc.createElementNS(SVG, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
  const btn = doc.createElement('button');
  btn.className = 'ytp-button oto-amb-btn';
  btn.setAttribute('aria-label', 'Ambient light'); btn.setAttribute('title', 'Ambient light (g)'); btn.setAttribute('aria-haspopup', 'true');
  const icon = svgEl('svg', { viewBox: '0 0 36 36', fill: 'none', stroke: '#fff', 'stroke-width': '2', 'stroke-linecap': 'round' });
  icon.appendChild(svgEl('rect', { x: '11', y: '13', width: '14', height: '10', rx: '2' }));
  for (const [x1, y1, x2, y2] of [[18, 7, 18, 9.5], [6, 18, 8.5, 18], [27.5, 18, 30, 18], [9.5, 9.5, 11.2, 11.2], [26.5, 9.5, 24.8, 11.2], [9.5, 26.5, 11.2, 24.8], [26.5, 26.5, 24.8, 24.8], [18, 26.5, 18, 29]]) icon.appendChild(svgEl('line', { x1, y1, x2, y2, class: 'ray' }));
  btn.appendChild(icon);
  const pop = doc.createElement('div');
  pop.className = 'oto-amb-pop'; pop.hidden = true; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Ambient light');
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const head = el('div', 'h'), swB = el('button', 'sw');
  swB.setAttribute('role', 'switch'); swB.setAttribute('aria-label', 'Ambient light');
  head.append(el('span', '', 'Ambient light'), swB);
  pop.appendChild(head);
  const changes = {}; let wantOpen = false;
  const change = (k, v) => { o = { ...o, [k]: v }; changes[k] = v; looks(); const on = !!o.on; if (on !== enabled) { enabled = on; if (on) add(); else remove(); } else if (on) check(); paintPop(); };
  const ranges = {};
  for (const [k, label, min, max] of [['strength', 'Strength', 10, 100], ['blur', 'Blur', 0, 100], ['spread', 'Spread', 0, 400], ['brightness', 'Brightness', 50, 150]]) {
    const row = el('div', 'r'), r = el('input'), out = el('span');
    r.type = 'range'; r.min = String(min); r.max = String(max); r.step = '1'; r.setAttribute('aria-label', label);
    r.addEventListener('input', () => { out.textContent = `${r.value}%`; change(k, +r.value); });
    row.append(el('span', '', label), r, out);
    ranges[k] = [r, out];
    pop.appendChild(row);
  }
  // (1.9.9) Player sizes, a slider with four stops (also in Oto's settings)
  const LAYOUTS = [['all', 'All'], ['normal', 'Normal'], ['theater', 'Theatre'], ['fullscreen', 'Fullscreen']];
  const lay = el('div', 'r ls'), layR = el('input'), layOut = el('span'), layNames = el('div', 'ln');
  layR.type = 'range'; layR.min = '0'; layR.max = '3'; layR.step = '1'; layR.setAttribute('aria-label', 'Player sizes');
  const layIdx = () => Math.max(0, LAYOUTS.findIndex(([k]) => k === o.layouts));
  layR.addEventListener('input', () => { const [k, nm] = LAYOUTS[+layR.value]; layOut.textContent = nm; layR.setAttribute('aria-valuetext', nm); change('layouts', k); });
  for (const [i, [, nm]] of LAYOUTS.entries()) { const b = el('button', '', nm); b.type = 'button'; b.style.left = `${(i / 3) * 100}%`; b.addEventListener('click', () => { layR.value = String(i); layR.dispatchEvent(new Event('input')); }); layNames.appendChild(b); }
  // stop marks under the track, each right under where the knob stops (the knob's centre runs 8px in from each end)
  const layTicks = el('div', 'tk'); for (let i = 0; i < 4; i++) { const t = el('i'); t.style.left = `${(i / 3) * 100}%`; layTicks.appendChild(t); }
  const layTrack = el('div', 'lt'); layTrack.append(layR, layTicks, layNames);
  lay.append(el('span', '', 'Player sizes'), layOut, layTrack);
  pop.appendChild(lay);
  // (1.9.16) Black bars, a slider with three stops like Player sizes: Off (the bars stay black, the light beside them),
  // Middle (darkened by half over the light), Fill (the light shows through them)
  const BARS = [[0, 'Off'], [50, 'Middle'], [100, 'Fill']];
  const bs = el('div', 'r ls'), bsR = el('input'), bsOut = el('span'), bsNames = el('div', 'ln');
  bsR.type = 'range'; bsR.min = '0'; bsR.max = '2'; bsR.step = '1'; bsR.setAttribute('aria-label', 'Black bars');
  const bsIdx = () => { const v = n(o.barsFill, 0, 100, 100); let best = 0; BARS.forEach(([x], i) => { if (Math.abs(x - v) < Math.abs(BARS[best][0] - v)) best = i; }); return best; };
  bsR.addEventListener('input', () => { const [v, nm] = BARS[+bsR.value]; bsOut.textContent = nm; bsR.setAttribute('aria-valuetext', nm); change('barsFill', v); });
  for (const [i, [, nm]] of BARS.entries()) { const b = el('button', '', nm); b.type = 'button'; b.style.left = `${(i / 2) * 100}%`; b.addEventListener('click', () => { bsR.value = String(i); bsR.dispatchEvent(new Event('input')); }); bsNames.appendChild(b); }
  const bsTicks = el('div', 'tk'); for (let i = 0; i < 3; i++) { const t = el('i'); t.style.left = `${(i / 2) * 100}%`; bsTicks.appendChild(t); }
  const bsTrack = el('div', 'lt'); bsTrack.append(bsR, bsTicks, bsNames);
  bs.append(el('span', '', 'Black bars'), bsOut, bsTrack);
  pop.appendChild(bs);
  const foot = el('div', 'f'), all = el('button', '', 'All settings');
  foot.append(el('span', '', 'Saved in Oto'), all);
  pop.appendChild(foot);
  const paintPop = () => {
    swB.setAttribute('aria-checked', String(!!o.on));
    btn.setAttribute('aria-pressed', String(!!o.on && !userOff));
    pop.classList.toggle('off', !o.on);
    for (const k in ranges) { const [r, out] = ranges[k]; if (doc.activeElement !== r) r.value = String(o[k]); out.textContent = `${o[k]}%`; }
    if (doc.activeElement !== layR) layR.value = String(layIdx());
    layOut.textContent = LAYOUTS[layIdx()][1]; layR.setAttribute('aria-valuetext', LAYOUTS[layIdx()][1]);
    if (doc.activeElement !== bsR) bsR.value = String(bsIdx());
    bsOut.textContent = BARS[bsIdx()][1]; bsR.setAttribute('aria-valuetext', BARS[bsIdx()][1]);
  };
  swB.addEventListener('click', () => change('on', !o.on));
  all.addEventListener('click', () => { wantOpen = true; pop.hidden = true; });
  const openPop = (v) => { pop.hidden = !v; btn.setAttribute('aria-expanded', String(v)); if (v) paintPop(); };
  btn.addEventListener('click', (e) => { e.stopPropagation(); openPop(pop.hidden); });
  // inside the panel, clicks and keys stay in the panel (YouTube would pause, seek or change the volume)
  for (const t of ['click', 'mousedown', 'mouseup', 'dblclick', 'keydown', 'keyup', 'wheel', 'pointerdown']) pop.addEventListener(t, (e) => { e.stopPropagation(); if (t === 'keydown' && e.key === 'Escape') { openPop(false); btn.focus(); } });
  doc.addEventListener('mousedown', (e) => { if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) openPop(false); }, true);
  // YouTube rebuilds its controls now and then: put the button back when it goes
  const mountButton = () => {
    const p = player();
    const bar = p && p.querySelector('.ytp-right-controls');
    if (!o.button || !bar || !/^\/watch/.test(location.pathname)) { btn.remove(); pop.remove(); return; }
    const gear = bar.querySelector('.ytp-settings-button');
    const where = gear && gear.parentNode ? gear.parentNode : bar; // YouTube sometimes groups its buttons
    if (btn.parentNode !== where) where.insertBefore(btn, gear && gear.parentNode === where ? gear : where.firstChild);
    if (pop.parentNode !== p) p.appendChild(pop);
    if (!style.isConnected) doc.head.appendChild(style);
    btn.setAttribute('aria-pressed', String(!!o.on && !userOff));
  };
  let mountT = 0;
  const mountTick = () => { mountButton(); mountT = setTimeout(mountTick, 1000); };

  const set = (next) => {
    o = { ...D, ...(next || {}) };
    looks();
    const v = !!o.on;
    if (v !== enabled) { enabled = v; if (v) add(); else remove(); } else if (v) check();
    clearTimeout(mountT); if (o.button) mountTick(); else { btn.remove(); pop.remove(); }
    if (!pop.hidden) paintPop();
  };
  // Oto collects what was changed in the panel (and whether "All settings" was pressed), checks it and saves it
  const take = () => {
    const r = { changes: { ...changes }, open: wantOpen };
    for (const k in changes) delete changes[k];
    wantOpen = false;
    return Object.keys(r.changes).length || r.open ? r : null;
  };
  // For the glow around Oto's own window: a small copy of the current frame (128 x 72 colour points, nothing else),
  // where the picture sits in the page, and how the light is built (copies, reach, blur, fade). Oto builds the same
  // light around the page, so it carries on into Oto's sidebar and bars. null while there is no glow.
  const small = doc.createElement('canvas'); small.width = 128; small.height = 72;
  const sctx = small.getContext('2d', { willReadFrequently: true });
  const frame = (seen) => {
    if (!shown || !enabled || !geo) return null;
    const tok = `${drawn}|${planKey}`; // a new picture, or the light moved (scrolling, a new size)
    if (seen === tok) return { same: true, n: tok }; // nothing new since Oto last asked (a paused video, or fps above the video's)
    let d;
    try { sctx.drawImage(cv, 0, 0, 128, 72); d = sctx.getImageData(0, 0, 128, 72).data; } catch (e) { return null; }
    let bin = '';
    for (let i = 0; i < d.length; i += 4) bin += String.fromCharCode(d[i], d[i + 1], d[i + 2]);
    return { n: tok, w: 128, h: 72, rgb: btoa(bin), pic: geo.pic.map((v) => Math.round(v)), cut: geo.cut ? geo.cut.map((v) => Math.round(v)) : null, cutX: !!geo.cutX, cutY: !!geo.cutY, ex: Math.round(geo.ex), step: geo.step, istep: geo.istep, single: !!geo.single, outer: geo.outer, inner: geo.inner,
      blur: Math.max(Math.round(geo.pic[3] * 0.0025 * n(o.blur, 0, 100, 30)), geo.outer ? Math.round((geo.pic[2] * geo.step) / 2 * 0.34) : 0), fadeStart: n(o.fadeStart, -50, 100, 15), fadeCurve: n(o.fadeCurve, 1, 100, 35),
      strength: n(o.strength, 0, 100, 85) / 100, bright: n(o.brightness, 50, 150, 100) / 100, colors: n(o.colors, 0, 200, 135) / 100 };
  };
  // what the light is made of right now, for Oto's tests: how many copies, the blur on screen, the picture's colour
  const info = () => { let px = null; try { const d = ctx.getImageData(W >> 1, H >> 1, 1, 1).data; px = [d[0], d[1], d[2]]; } catch (e) {} return plan ? { ...plan.info, detail: W, px, size: [out.width, out.height] } : { copies: 0, detail: W, px }; };
  window.__otoAmbient = { set, take, frame, info };
  set(o0);
  return 'installed';
}
