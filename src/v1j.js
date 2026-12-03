'use strict';
/* Oto — the Oto Shield page: privacy dashboard, blocking levels, YouTube switches and every site's permissions.
   Stats are counted in main.js (privacy-stats.json) and never leave this PC. */

const SHP = { open: null, tab: 'overview', stats: null, st: null, perms: {}, q: '', exp: null, busy: false };
const SHP_TABS = [['overview', 'Overview'], ['blocking', 'Blocking'], ['youtube', 'YouTube'], ['permissions', 'Permissions']];
const SHP_ICONS = {
  chev: '<path d="m9.5 6 6 6-6 6"/>',
  cookie: '<path d="M20.5 12.5a8.5 8.5 0 1 1-9-9 3 3 0 0 0 3.5 3.5 3 3 0 0 0 3 3 2.5 2.5 0 0 0 2.5 2.5z"/><path d="M8.5 9.5h.01M8 14.5h.01M12.5 16.5h.01M12 12h.01"/>',
  autoplay: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M10.5 9.5v5l4-2.5z"/>',
  ytube: '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10 9.3v5.4l4.6-2.7z"/>',
};

// ---------------------------------------------------------------- YouTube switches (CSS put into youtube.com)
const YT_SW = [
  ['FEED', [
    ['shorts', 'Hide Shorts', 'Shorts shelves, Shorts in search and subscriptions, and the Shorts button',
      'ytd-reel-shelf-renderer,ytd-rich-shelf-renderer[is-shorts],ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts]),ytd-rich-section-renderer:has(ytm-shorts-lockup-view-model),ytd-rich-section-renderer:has(ytm-shorts-lockup-view-model-v2),grid-shelf-view-model:has(ytm-shorts-lockup-view-model),grid-shelf-view-model:has(ytm-shorts-lockup-view-model-v2),ytd-guide-entry-renderer:has(a[title="Shorts"]),ytd-mini-guide-entry-renderer[aria-label="Shorts"],ytd-video-renderer:has(a[href^="/shorts/"]),ytd-grid-video-renderer:has(a[href^="/shorts/"]),ytd-rich-item-renderer:has(a[href^="/shorts/"]),yt-tab-shape[tab-title="Shorts"],ytd-notification-renderer:has(a[href^="/shorts/"]),yt-chip-cloud-chip-renderer:has([title="Shorts"])'],
    ['shortsPlayer', 'Open Shorts in the normal player', 'A Shorts link opens as a regular video you can scrub and pause', ''],
    ['home', 'Hide the home feed', 'No recommendations on the start page. Search and Subscriptions still work',
      'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer,ytd-browse[page-subtype="home"] #chips-wrapper'],
    ['previews', 'No video previews on hover', 'Thumbnails stay still when the mouse is over them',
      'ytd-video-preview,#video-preview,#mouseover-overlay,ytd-thumbnail-overlay-loading-preview-renderer'],
  ]],
  ['WATCH PAGE', [
    ['comments', 'Hide comments', '', 'ytd-comments#comments,#comments,ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"],ytd-comments-entry-point-header-renderer'],
    ['related', 'Hide suggested videos', 'The list of videos next to and under the one you watch',
      '#related,ytd-watch-next-secondary-results-renderer,ytd-watch-flexy ytd-compact-autoplay-renderer'],
    ['endscreen', 'Hide end screens & cards', 'The video wall and pop-up cards at the end of a video',
      '.ytp-ce-element,.ytp-endscreen-content,.ytp-autonav-endscreen-countdown-overlay,.ytp-autonav-endscreen-upnext-container,.ytp-fullscreen-grid,.ytp-fullscreen-grid-stills-container,.ytp-cards-teaser,.ytp-cards-button,.iv-branding,.videowall-endscreen,.ytp-pause-overlay,.ytp-suggestion-set'],
    ['chat', 'Hide live chat', '', 'ytd-live-chat-frame,#chat,#chat-container'],
    ['promos', 'Hide promos & shelves', 'Merch, tickets, fundraisers, product lists and banners',
      'ytd-merch-shelf-renderer,ytd-ticket-shelf-renderer,ytd-donation-shelf-renderer,ytd-offer-module-renderer,ytd-product-list-renderer,ytd-statement-banner-renderer,ytd-banner-promo-renderer,#masthead-ad,ytd-ad-slot-renderer,ytd-brand-video-singleton-renderer,ytd-primetime-promo-renderer'],
  ]],
  ['EVERYWHERE', [
    ['explore', 'Hide Explore & More from YouTube', 'Trending, gaming, music and the other YouTube apps in the menu',
      'ytd-guide-section-renderer:has(a[href="/feed/trending"]),ytd-guide-section-renderer:has(a[href^="/feed/explore"]),ytd-guide-section-renderer:has(a[href="/gaming"]),ytd-guide-section-renderer:has(a[href*="music.youtube.com"]),ytd-guide-section-renderer:has(a[href*="kids.youtube.com"])'],
    ['bell', 'Hide the notification bell', '', 'ytd-notification-topbar-button-renderer'],
  ]],
];
const YT_ALL = YT_SW.flatMap(([, list]) => list);
const ytOn = (k) => !!(S.settings.yt && S.settings.yt[k]);
const isYT = (u) => /^https?:\/\/([a-z0-9-]+\.)*youtube\.com\//i.test(u || '');
function ytCss() {
  const sel = YT_ALL.filter(([k, , , css]) => css && ytOn(k)).map(([, , , css]) => css);
  if (!sel.length) return '';
  let css = `${sel.join(',')}{display:none!important}`;
  if (ytOn('home')) css += 'ytd-browse[page-subtype="home"] #primary::before{content:"Home feed hidden by Oto. Search, or open Subscriptions.";display:block;margin:72px auto;text-align:center;font:400 15px/1.5 Roboto,Arial,sans-serif;color:var(--yt-spec-text-secondary,#aaa)}';
  if (ytOn('related')) css += 'ytd-watch-flexy[flexy]:not([theater]) #secondary:not(:has(ytd-playlist-panel-renderer:not([hidden]))):not(:has(#chat:not([collapsed]))){min-width:0!important;width:0!important;padding:0!important}';
  return css;
}
// Ambient light (src/yt-ambient.js): a glow in the video's colours around the player. On unless switched off.
// (1.9.17) Black bars came back as a setting in 1.9.16 with Fill as the normal one, but 1.9.9–1.9.15 saved Off (0) as
// their default with every other ambient change, so it read as a choice and the bars went black with no light beside
// them. Saved settings from before 1.9.16's fix get Fill once (barsV marks them done).
const ytAmb = () => {
  const a = S.settings.ytAmbient;
  if (a && typeof a === 'object' && a.barsV !== 2) { a.barsFill = 100; a.barsV = 2; }
  return { ...OTO_AMBIENT_DEFAULTS, ...(a || {}) };
};
async function ytApply(v) {
  if (!v || !v.wv) return;
  let url = '';
  try { url = v.wv.getURL(); } catch { return; }
  if (v.ytKey) { try { await v.wv.removeInsertedCSS(v.ytKey); } catch {} v.ytKey = null; }
  if (!isYT(url)) return;
  const css = ytCss();
  if (css) { try { v.ytKey = await v.wv.insertCSS(css); } catch {} }
  // the page's own code, run once per page (it follows YouTube's in-page navigation itself); later runs only change
  // its settings. No Oto API is given to the page.
  await ytAmbApply(v, url);
}
async function ytAmbApply(v, url) {
  if (!isYT(url)) return;
  const amb = ytAmb();
  // (1.9.5) With YouTube in Oto's look the page is dark whatever YouTube's own theme is, so the glow shows on YouTube's
  // light theme too (on Linux, which tells sites "light" unless the desktop is dark, the glow never came on).
  if (typeof ytsOn === 'function' && ytsOn() && typeof YTS_HOST !== 'undefined' && YTS_HOST.test(url)) amb.light = true;
  if (amb.on || amb.button || v.ytAmbient) { try { await v.wv.executeJavaScript(`(${otoYtAmbient})(${JSON.stringify(amb)})`); v.ytAmbient = true; } catch {} }
}
// Changes made in the small panel of the player button. The page can't reach Oto: Oto asks the YouTube tab you are
// looking at for them, keeps only known settings with sensible values, saves them and passes them to other tabs.
const YT_AMB_RANGES = { strength: [10, 100], blur: [0, 100], spread: [0, 400], step: [1, 60], fadeStart: [-50, 100], fadeCurve: [1, 100], brightness: [50, 150], colors: [0, 200], fade: [0, 5000], fps: [5, 60], edge: [0, 100], barsFill: [0, 100], text: [0, 100], boxes: [0, 200], thumbs: [20, 100] };
const YT_AMB_CHOICES = { layouts: ['all', 'normal', 'theater', 'fullscreen'], res: ['low', 'normal', 'high'] };
function ytAmbClean(c) {
  const out = {};
  if (!c || typeof c !== 'object') return out;
  for (const k of Object.keys(OTO_AMBIENT_DEFAULTS)) {
    if (!Object.prototype.hasOwnProperty.call(c, k)) continue;
    const v = c[k];
    if (YT_AMB_RANGES[k]) { if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.round(Math.min(YT_AMB_RANGES[k][1], Math.max(YT_AMB_RANGES[k][0], v))); }
    else if (YT_AMB_CHOICES[k]) { if (YT_AMB_CHOICES[k].includes(v)) out[k] = v; }
    else if (typeof v === 'boolean') out[k] = v;
  }
  return out;
}
async function ytAmbCollect() {
  const t = typeof activeTab === 'function' && activeTab(), v = t && V.get(t.id);
  if (!v || !v.ready || !v.ytAmbient || !v.wv) return;
  try { if (!isYT(v.wv.getURL())) return; } catch { return; }
  await ytAmbTakeFrom(v);
}
async function ytAmbTakeFrom(v) {
  let r = null;
  try { r = await v.wv.executeJavaScript('window.__otoAmbient && window.__otoAmbient.take ? window.__otoAmbient.take() : null'); } catch { return; }
  if (!r || typeof r !== 'object') return;
  const c = ytAmbClean(r.changes);
  if (Object.keys(c).length) {
    S.settings.ytAmbient = { ...ytAmb(), ...c };
    save();
    for (const o of V.values()) if (o && o !== v && o.ready && o.wv) { try { ytAmbApply(o, o.wv.getURL()); } catch {} }
    if (typeof SHP !== 'undefined' && SHP.tab === 'youtube' && document.querySelector('.v1-shp')) shpPaint();
  }
  if (r.open === true) v1ShieldPage('youtube');
}
setInterval(ytAmbCollect, 1200);

// The glow around Oto itself: while the YouTube tab you are looking at has ambient light, the glow carries on past
// the page into Oto's sidebar, top bar and edges. Oto asks the page for the glow's tiny picture (at most 128 x 72
// colour points) and where it sits, checks every value (ambFrameValid), and draws the same picture, lined up with the
// video and blurred the same, around the page. It never covers the page itself, never catches the mouse, and is
// always blurred at least 24 px, so nothing sharp from a page can be drawn over Oto. Gone at once in fullscreen, on
// other tabs, or when "Glow around Oto" is off.
const AMBF = { el: null, wash: null, src: null, sctx: null, work: null, wctx: null, stacks: [], key: '', busy: false, on: false, hold: false }; // hold: the tests draw it themselves
// One light: wrap > one small canvas, stretched to size. (1.9.10) The copies of the frame are drawn into a small canvas
// and blurred and faded there, as in the page (yt-ambient.js): before, each light was up to 47 full-size canvases
// under a full-window CSS blur, twice, up to 60 times a second.
const ambStack = (parent) => { const out = h('canvas', { class: 'af-out', width: 1, height: 1 }), wrap = h('div', { class: 'af-wrap' }, out); parent.appendChild(wrap); return { wrap, out, octx: out.getContext('2d') }; };
function ambFrameEl() {
  if (AMBF.el) return AMBF.el;
  AMBF.src = document.createElement('canvas'); AMBF.src.width = 128; AMBF.src.height = 72;
  AMBF.sctx = AMBF.src.getContext('2d');
  AMBF.work = document.createElement('canvas'); AMBF.wctx = AMBF.work.getContext('2d');
  AMBF.el = h('div', { id: 'amb-frame', 'aria-hidden': 'true' });
  // Where the light reaches, Oto's window also takes its colour (its colour only: Oto's own light and dark, and so
  // every text and icon, stay as they are): the same light in the same place, strong near the video, fading with it.
  AMBF.wash = h('div', { id: 'amb-wash', 'aria-hidden': 'true' });
  AMBF.stacks = [ambStack(AMBF.el), ambStack(AMBF.wash)];
  document.body.append(AMBF.wash, AMBF.el);
  return AMBF.el;
}
function ambFrameOff() { AMBF.n = ''; AMBF.last = null; if (AMBF.on && AMBF.el) { AMBF.el.classList.remove('on'); AMBF.wash.classList.remove('on'); AMBF.on = false; } }
const ambNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
function ambFrameValid(f) {
  if (!f || typeof f !== 'object' || f.w !== 128 || f.h !== 72) return false;
  if (typeof f.rgb !== 'string' || f.rgb.length !== f.w * f.h * 4 || !/^[A-Za-z0-9+/]+=*$/.test(f.rgb)) return false;
  if (!Array.isArray(f.pic) || f.pic.length !== 4 || !f.pic.every((v) => ambNum(v, -20000, 20000)) || f.pic[2] < 1 || f.pic[3] < 1) return false;
  if (!Number.isInteger(f.outer) || f.outer < 0 || f.outer > 46 || !Number.isInteger(f.inner) || f.inner < 0 || f.inner > 4) return false;
  // (1.9.21) the optional hard-cut box and flags too: everything the page hands back is checked
  if (f.cut != null && (!Array.isArray(f.cut) || f.cut.length !== 4 || !f.cut.every((v) => ambNum(v, -20000, 40000)))) return false;
  if ((f.cutX !== undefined && typeof f.cutX !== 'boolean') || (f.cutY !== undefined && typeof f.cutY !== 'boolean') || (f.single !== undefined && typeof f.single !== 'boolean')) return false;
  return ambNum(f.ex, 0, 40000) && ambNum(f.step, 0.01, 0.6) && (f.istep === undefined || ambNum(f.istep, 0.01, 0.6)) && ambNum(f.blur, 0, 400) && ambNum(f.fadeStart, -50, 100) && ambNum(f.fadeCurve, 1, 100)
    && ambNum(f.strength, 0, 1) && ambNum(f.bright, 0.5, 1.5) && ambNum(f.colors, 0, 2);
}
// the same fade as stops [px, strength], for a canvas gradient (1.9.10)
function ambFadeStops(a, len, e, fadeStart, fadeCurve) {
  if (e < 1) return null;
  const f = (fadeStart / 100) * e, curve = 16 / (fadeCurve * 0.64), pts = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12, d = f + (e - f) * t; if (d >= 0) pts.push([d, 1 - Math.pow(t, curve)]); }
  const first = pts.length ? pts[0][1] : 1;
  return [...pts.slice().reverse().map(([d, al]) => [a - d, al]), [a, first], [a + len, first], ...pts.map(([d, al]) => [a + len + d, al])];
}
function ambFadeGrad(g, stops, k, vertical) {
  const lo = stops[0][0] / k, hi = stops[stops.length - 1][0] / k, span = Math.max(1e-3, hi - lo);
  const gr = vertical ? g.createLinearGradient(0, lo, 0, hi) : g.createLinearGradient(lo, 0, hi, 0);
  let last = -1;
  for (const [px, al] of stops) { const at = Math.min(1, Math.max(last, (px / k - lo) / span)); gr.addColorStop(at, `rgba(0,0,0,${al.toFixed(3)})`); last = at; }
  return gr;
}
async function ambFrameTick() {
  if (AMBF.busy || AMBF.hold) return;
  const amb = ytAmb();
  const t = typeof activeTab === 'function' && activeTab(), v = t && V.get(t.id);
  if (!amb.on || amb.frame === false || !v || !v.ready || !v.ytAmbient || !v.wv || document.fullscreenElement || document.hidden) return ambFrameOff();
  let url = '';
  try { url = v.wv.getURL(); } catch { return ambFrameOff(); }
  if (!isYT(url)) return ambFrameOff();
  AMBF.busy = true;
  let f = null, zoom = 1;
  const seen = typeof AMBF.n === 'string' && AMBF.n.length < 400 ? AMBF.n : '';
  try { f = await v.wv.executeJavaScript(`window.__otoAmbient && window.__otoAmbient.frame ? window.__otoAmbient.frame(${JSON.stringify(seen)}) : null`); zoom = v.wv.getZoomFactor() || 1; } catch {}
  AMBF.busy = false;
  // (1.9.10) the page had no new picture since last time: nothing to redraw (only where the page sits may have moved)
  if (f && f.same === true && typeof f.n === 'string' && AMBF.on && AMBF.last) { const b = v.wv.getBoundingClientRect(); if (AMBF.box && b.left === AMBF.box.left && b.top === AMBF.box.top && b.width === AMBF.box.width && b.height === AMBF.box.height && zoom === AMBF.zoom) return; f = AMBF.last; }
  if (f && typeof f.n === 'string' && f.n.length < 400) AMBF.n = f.n;
  if (f && !f.same) AMBF.last = f;
  AMBF.box = v.wv.getBoundingClientRect(); AMBF.zoom = zoom;
  ambFrameShow(f, v.wv.getBoundingClientRect(), zoom);
}
function ambFrameShow(f, box, zoom = 1) {
  if (!ambFrameValid(f) || !box) return ambFrameOff();
  const el = ambFrameEl();
  let bin;
  try { bin = atob(f.rgb); } catch { return ambFrameOff(); }
  const img = AMBF.sctx.createImageData(f.w, f.h);
  for (let i = 0, j = 0; i < bin.length; i += 3, j += 4) { img.data[j] = bin.charCodeAt(i); img.data[j + 1] = bin.charCodeAt(i + 1); img.data[j + 2] = bin.charCodeAt(i + 2); img.data[j + 3] = 255; }
  AMBF.sctx.putImageData(img, 0, 0);
  // where: the video's rectangle in Oto's window, and the light built around it exactly as in the page
  const z = ambNum(zoom, 0.25, 5) ? zoom : 1;
  const px = box.left + f.pic[0] * z, py = box.top + f.pic[1] * z, pw = f.pic[2] * z, ph = f.pic[3] * z, e = f.ex * z;
  const gw = pw + 2 * e, gh = ph + 2 * e;
  const blur = Math.max(24, f.blur * z); // never sharp over Oto
  let k = Math.max(1.5, blur / 6); // (1.9.12) finer: no blocky lines with little blur
  k = Math.max(k, gw / 768, gh / 1600);
  const cw = Math.max(1, Math.round(gw / k)), ch = Math.max(1, Math.round(gh / k)), kb = blur / k, pad = Math.ceil(kb * 3);
  const [s0, s1] = AMBF.stacks;
  // (1.9.12) black bars left black (Black bars Off): no light past the video's bars, as in the page
  const cut = Array.isArray(f.cut) && f.cut.length === 4 && f.cut.every((v) => ambNum(v, -20000, 20000)) ? f.cut : null;
  const cx0 = cut ? box.left + cut[0] * z : 0, cy0 = cut ? box.top + cut[1] * z : 0, cw0 = cut ? cut[2] * z : 0, ch0 = cut ? cut[3] * z : 0;
  const cutX = !!(cut && f.cutX === true), cutY = !!(cut && f.cutY === true);
  const key = [px, py, pw, ph, e, f.outer, f.inner, f.single ? 1 : 0, f.step, f.istep || 0, blur, f.colors, f.bright, f.fadeStart, f.fadeCurve, cutX, cutY, cx0, cy0, cw0, ch0].map((x) => Math.round(Number(x) * 100) / 100).join('|');
  if (key !== AMBF.key) {
    AMBF.key = key;
    for (const st of AMBF.stacks) {
      const w = st.wrap.style;
      w.left = `${px - e}px`; w.top = `${py - e}px`; w.width = `${gw}px`; w.height = `${gh}px`;
      if (st.out.width !== cw || st.out.height !== ch) { st.out.width = cw; st.out.height = ch; }
    }
    if (AMBF.work.width !== cw + 2 * pad || AMBF.work.height !== ch + 2 * pad) { AMBF.work.width = cw + 2 * pad; AMBF.work.height = ch + 2 * pad; }
    const rects = [];
    for (let pos = f.outer; pos >= (f.single ? f.outer : -f.inner); pos--) { // biggest first, smaller copies on top ((1.9.19) Black bars Off: only the biggest)
      const st = pos > 0 ? f.step : (f.istep || f.step), sx = Math.max(0.02, 1 + st * pos), sy = Math.max(0.02, 1 + st * pos * (pw / ph)), rw = pw * sx, rh = ph * sy;
      rects.push([(e + pw / 2 - rw / 2) / k, (e + ph / 2 - rh / 2) / k, rw / k, rh / k]);
    }
    const hard = (a, len) => [[a - 3, 0], [a, 1], [a + len, 1], [a + len + 3, 0]];
    const sx0 = cutX ? hard(cx0 - (px - e), cw0) : ambFadeStops(e, pw, e, f.fadeStart, f.fadeCurve);
    const sy0 = cutY ? hard(cy0 - (py - e), ch0) : ambFadeStops(e, ph, e, f.fadeStart, f.fadeCurve);
    AMBF.plan = { info: { copies: rects.length, blur: `blur(${Math.round(blur)}px)` }, pad, rects, filt: `blur(${kb.toFixed(2)}px) saturate(${f.colors}) brightness(${f.bright})`, gx: sx0 && ambFadeGrad(s0.octx, sx0, k, false), gy: sy0 && ambFadeGrad(s0.octx, sy0, k, true) };
  }
  const P = AMBF.plan, W = AMBF.wctx, O = s0.octx;
  W.clearRect(0, 0, AMBF.work.width, AMBF.work.height);
  for (const [x, y, rw, rh] of P.rects) W.drawImage(AMBF.src, x + P.pad, y + P.pad, rw, rh);
  O.clearRect(0, 0, s0.out.width, s0.out.height);
  O.filter = P.filt; O.drawImage(AMBF.work, -P.pad, -P.pad); O.filter = 'none';
  if (P.gx || P.gy) { O.globalCompositeOperation = 'destination-in'; if (P.gx) { O.fillStyle = P.gx; O.fillRect(0, 0, cw, ch); } if (P.gy) { O.fillStyle = P.gy; O.fillRect(0, 0, cw, ch); } O.globalCompositeOperation = 'source-over'; }
  s1.octx.clearRect(0, 0, s1.out.width, s1.out.height); s1.octx.drawImage(s0.out, 0, 0); // the wash: the same light
  // everything except the page area (a frame with a hole)
  // the hole has the page's own rounded corners, so the light runs right into them (a square hole left dark wedges)
  const content = document.getElementById('content');
  const rad = Math.max(0, Math.min(40, parseFloat(content ? getComputedStyle(content).borderTopLeftRadius : '0') || 0));
  const L = box.left, T = box.top, R = box.right, B = box.bottom, r = Math.min(rad, (R - L) / 2, (B - T) / 2);
  const hole = `path(evenodd, 'M0 0H${innerWidth}V${innerHeight}H0Z M${L + r} ${T}H${R - r}A${r} ${r} 0 0 1 ${R} ${T + r}V${B - r}A${r} ${r} 0 0 1 ${R - r} ${B}H${L + r}A${r} ${r} 0 0 1 ${L} ${B - r}V${T + r}A${r} ${r} 0 0 1 ${L + r} ${T}Z')`;
  el.style.clipPath = hole; AMBF.wash.style.clipPath = hole;
  el.style.setProperty('--af-a', String(f.strength * 0.9));
  AMBF.wash.style.setProperty('--af-a', String(f.strength * 0.85));
  if (!AMBF.on) {
    el.classList.add('on'); AMBF.wash.classList.add('on'); AMBF.on = true;
    // Oto's older even glow around a playing page steps aside (see v1AmbientTick)
    const content = document.getElementById('content');
    if (content) { content.classList.remove('v1-amb'); content.style.removeProperty('--v1-amb'); }
  }
}
// (1.9.7) as often as the glow in the page (its "fps" setting, 5–60 a second) while it shows; it looked choppy next to
// the page's glow at a fixed 8 a second. While there's no glow, it only looks about 8 times a second.
function ambFrameLoop() {
  const t0 = performance.now();
  let fps = 30; try { fps = Math.max(5, Math.min(60, Number(ytAmb().fps) || 30)); } catch {} // (S may not be read yet at start-up)
  Promise.resolve().then(ambFrameTick).catch(() => {}).finally(() => setTimeout(ambFrameLoop, Math.max(4, (AMBF.on ? 1000 / fps : 120) - (performance.now() - t0))));
}
ambFrameLoop();
// while a slider moves: only the glow's settings change, the YouTube switches' CSS stays as it is
function ytAmbRefresh() { for (const v of V.values()) if (v && v.ready && v.wv) { try { ytAmbApply(v, v.wv.getURL()); } catch {} } }
function ytRefresh() { for (const v of V.values()) if (v && v.ready) ytApply(v); }
function ytShorts(v, url) {
  if (!ytOn('shortsPlayer')) return;
  const m = /^https?:\/\/(?:www\.|m\.)?youtube\.com\/shorts\/([\w-]{6,})/i.exec(url || '');
  if (m) wv(v, (w) => w.executeJavaScript(`location.replace(${JSON.stringify(`https://www.youtube.com/watch?v=${m[1]}`)})`).catch(() => {}));
}

// ---------------------------------------------------------------- numbers
const shpN = (n) => (n || 0).toLocaleString();
function shpDays(days, back) {
  const out = [];
  for (let i = back - 1; i >= 0; i--) {
    const t = new Date(Date.now() - i * 864e5);
    const k = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    const d = (days || {})[k] || { a: 0, t: 0 };
    out.push({ k, t, a: d.a || 0, tr: d.t || 0, r: d.r || 0 });
  }
  return out;
}
const shpSum = (list) => list.reduce((s, d) => ({ a: s.a + d.a, tr: s.tr + d.tr, r: s.r + (d.r || 0) }), { a: 0, tr: 0, r: 0 });
function shpAgo(t) {
  if (!t) return 'not yet';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
const shpLetter = (host) => h('span', { class: 'lt' }, (host || '?').replace(/^www\./, '').slice(0, 1).toUpperCase());

// ---------------------------------------------------------------- small building blocks
const shpCrumb = (txt, n) => h('div', { class: 'sh-crumb' }, h('i', {}), h('b', {}, '音'), h('span', {}, txt), h('em', {}), h('span', {}, n));
const shpLbl = (txt, extra) => h('div', { class: 'sh-lbl' }, h('span', {}, txt), h('em', {}), extra || null);
function shpSwitch(on, onchange) {
  const b = h('button', { class: `sh-sw${on ? ' on' : ''}`, role: 'switch', 'aria-checked': String(!!on), onclick: () => { const v = !b.classList.contains('on'); b.classList.toggle('on', v); b.setAttribute('aria-checked', String(v)); onchange(v); } });
  return b;
}
function shpSeg(opts, cur, onpick) {
  const box = h('div', { class: 'sh-seg' }, ...opts.map(([id, label]) => h('button', { class: id === cur ? 'on' : '', 'data-id': id, onclick: async () => {
    box.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.id === id));
    await onpick(id);
  } }, label)));
  return box;
}

// A line of plain facts under the big numbers: session recorders stopped (counted from real blocked requests), the
// protection level, which protections are on right now, and how many sites have Shield switched off.
function shpFacts(week, s) {
  const st = SHP.st || {};
  const ft = st.features || {};
  const prot = st.protection || (st.level === 'strict' ? 'strict' : 'standard');
  const off = S.settings.blockTrackers === false;
  const recSites = (s.sites || []).filter((x) => x.r > 0).length;
  const onList = off ? [] : [['Ads', true], ['Trackers', ft.trackers], ['Session recorders', ft.recorders], ['Cookie banners', ft.annoyances], ['Fingerprint protection', ft.fp], ['Calls hide your network', ft.webrtc && ft.webrtc !== 'off']].filter((x) => x[1]).map((x) => x[0]);
  const fact = (k, v, sub) => h('div', { class: 'fact' }, h('small', {}, k), h('b', {}, v), sub ? h('span', {}, sub) : null);
  return h('div', { class: 'sh-facts' },
    fact('SESSION RECORDERS · THIS WEEK', shpN(week.r || 0), week.r ? `stopped from recording you on ${recSites} ${recSites === 1 ? 'site' : 'sites'}` : 'none tried to record you'),
    fact('PROTECTION', off ? 'Off' : prot[0].toUpperCase() + prot.slice(1), off ? 'Turn it on in Blocking' : onList.join(' · ')),
    fact('SITE EXCEPTIONS', shpN((st.allow || []).length), (st.allow || []).length ? 'Shield is off on these sites' : 'Shield works on every site'));
}

// ---------------------------------------------------------------- 01 overview
function shpOverview() {
  const s = SHP.stats || { days: {}, sites: [], companies: [], total: 0 };
  const today = shpDays(s.days, 1)[0], week = shpSum(shpDays(s.days, 7)), d14 = shpDays(s.days, 14);
  const total = Math.max(s.total || 0, (S.stats && S.stats.blocked) || 0);
  const since = new Date(Math.min(s.since || Date.now(), S.since || Date.now())).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  const off = S.settings.blockTrackers === false;
  const cell = (k, n, sub) => h('div', { class: 'cell' }, h('small', {}, k), h('b', {}, shpN(n)), h('span', {}, sub));
  const max = Math.max(1, ...d14.map((d) => d.a + d.tr));
  const chart = h('div', { class: 'sh-chart' }, ...d14.map((d, i) => h('div', { class: `col${i === 13 ? ' now' : ''}`, title: `${d.t.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })}\n${shpN(d.tr)} trackers · ${shpN(d.a)} ads` },
    h('div', { class: 'bar' }, h('i', { class: 'a', style: `height:${(d.a / max) * 100}%` }), h('i', { class: 't', style: `height:${(d.tr / max) * 100}%` })),
    h('small', {}, i === 13 ? 'TODAY' : d.t.toLocaleDateString([], { weekday: 'narrow' })))));
  const sites = s.sites.filter((x) => x.t > 0).sort((a, b) => b.t - a.t).slice(0, 24);
  const siteRow = (x) => {
    const cos = [...new Set(x.by.filter((b) => b.co).map((b) => b.co))];
    const open = SHP.exp === `s:${x.host}`;
    return h('div', { class: `sh-site${open ? ' open' : ''}` },
      h('button', { class: 'row', onclick: () => { SHP.exp = open ? null : `s:${x.host}`; shpPaint(); } },
        shpLetter(x.host), h('span', { class: 'tt' }, h('b', {}, x.host), h('small', {}, cos.slice(0, 3).join(' · ') + (cos.length > 3 ? ` +${cos.length - 3}` : ''))),
        h('span', { class: 'n' }, h('b', {}, shpN(x.t)), h('small', {}, 'TRACKERS'))),
      open ? h('div', { class: 'det' },
        ...x.by.map((b) => h('div', { class: 'dr' }, h('span', {}, b.d), h('em', {}, b.co || 'ad'), h('b', {}, shpN(b.n)))),
        h('div', { class: 'acts' }, h('button', { onclick: () => { shpClose(); openUrl(`https://${x.host}`, { newTabForce: true }); } }, 'OPEN SITE'), h('button', { onclick: () => { SHP.tab = 'permissions'; SHP.q = x.host; SHP.exp = null; shpPaint(); } }, 'PERMISSIONS'))) : null);
  };
  const cmax = Math.max(1, ...s.companies.map((c) => c.sites));
  return [
    shpCrumb('SHIELD / OVERVIEW', '01'),
    h('h1', {}, 'Your privacy'),
    h('p', { class: 'sub' }, off ? 'Blocking is off. Turn it on in Blocking and Oto starts counting again.' : 'Everything Oto Shield blocked for you. These numbers stay on this PC.'),
    h('div', { class: 'sh-cells' },
      cell('TODAY', today.a + today.tr, `${shpN(today.tr)} trackers · ${shpN(today.a)} ads`),
      cell('THIS WEEK', week.a + week.tr, `${shpN(week.tr)} trackers · ${shpN(week.a)} ads`),
      cell('IN TOTAL', total, `since ${since}`)),
    shpFacts(week, s),
    shpLbl('LAST 14 DAYS', h('span', { class: 'leg' }, h('i', { class: 't' }), 'TRACKERS', h('i', { class: 'a' }), 'ADS')),
    chart,
    h('div', { class: 'sh-two' },
      h('div', {}, shpLbl('WHO TRIED TO TRACK YOU'),
        sites.length ? h('div', { class: 'sh-sites' }, ...sites.map(siteRow)) : h('p', { class: 'none' }, 'No trackers blocked yet. Browse a little and the websites that try to follow you show up here.')),
      h('div', {}, shpLbl('TRACKING COMPANIES'),
        s.companies.length ? h('div', { class: 'sh-cos' }, ...s.companies.slice(0, 14).map((c) => h('div', { class: 'co', title: `${c.name}: ${shpN(c.n)} requests blocked\n${c.top.join(', ')}` },
          h('span', { class: 'nm' }, c.name), h('span', { class: 'bar' }, h('i', { style: `width:${(c.sites / cmax) * 100}%` })), h('b', {}, `${c.sites} ${c.sites === 1 ? 'SITE' : 'SITES'}`))))
          : h('p', { class: 'none' }, 'Google, Meta and the others appear here once Oto has blocked them.'))),
    h('div', { class: 'sh-foot' }, h('span', {}, 'COUNTED ON THIS PC ONLY · NEVER UPLOADED'),
      h('button', { onclick: async () => { if (!confirm('Reset the privacy stats? The Oto Card total stays.')) return; SHP.stats = await oto.shield.statsReset(); shpPaint(); } }, 'RESET STATS')),
  ];
}

// ---------------------------------------------------------------- 02 blocking
// The two modes of Oto Shield (1.7.6): Oto's own engine and fixes, or uBlock Origin Lite's rules and site fixes.
const SHP_ENGINES = [
  ['oto', 'Oto Shield', 'Oto’s engine with uBlock Origin’s filter lists, plus Oto’s own YouTube fixes.'],
  ['ubol', 'uBlock Origin Lite', 'uBlock Origin Lite’s own rules and site fixes, YouTube’s included. They come with Oto updates.'],
];
const SHP_LEVELS = [
  ['standard', 'Standard', 'Ads, trackers and session recorders blocked. Fingerprint protection. Recommended.'],
  ['strict', 'Strict', 'Standard, plus cookie banners, popups and “turn off your adblocker” walls, and calls learn less about your network. A few sites may break.'],
  ['custom', 'Custom', 'Choose each protection yourself, below.'],
];
// Each protection as a switch. Changing one moves the level to Custom (Oto's main process does that).
const SHP_FEATURES = [
  ['trackers', 'Trackers and analytics', 'Scripts that follow you from site to site (Google Analytics, Meta, TikTok and thousands more)'],
  ['recorders', 'Session recorders', 'Products that record your mouse, scrolling, clicks and typing on a page so it can be replayed (Hotjar, FullStory, Clarity…)'],
  ['annoyances', 'Cookie banners and popups', 'Also newsletter popups and “turn off your adblocker” walls. A few sites may break'],
  ['fp', 'Fingerprint protection', 'Each site gets slightly different canvas, WebGL and audio answers every session, so it can’t recognise this PC. Not a full shield: screen size, fonts and time zone stay real'],
];
const SHP_RTC = [['off', 'Off'], ['route', 'Standard'], ['public', 'Strict']];
const SHP_RTC_HELP = {
  off: 'A call can find every network connection of this PC, also your real address when you use a VPN',
  route: 'A call only sees the connection your traffic really uses, so a VPN isn’t bypassed',
  public: 'A call only sees your public address, nothing about your home network. Calls on the same Wi-Fi may connect slower',
};
function shpBlocking() {
  const st = SHP.st || {};
  const on = S.settings.blockTrackers !== false;
  const t = activeTab();
  const web = !!(t && /^https?:/.test(t.url || ''));
  // st.protection and st.features come from Oto's main process (settings from before 1.5 are understood there)
  const prot = st.protection || (st.level === 'strict' ? 'strict' : 'standard');
  const ft = st.features || { trackers: st.level !== 'basic', annoyances: st.level === 'strict', recorders: st.level !== 'basic', fp: st.fp !== false, webrtc: 'route' };
  const add = h('input', { class: 'sh-in', placeholder: 'example.com', spellcheck: 'false', onkeydown: (e) => { if (e.key === 'Enter') addSite(); } });
  async function addSite() {
    const host = hostOf(/^https?:/.test(add.value) ? add.value : `https://${add.value.trim()}`);
    if (!host || !host.includes('.')) return toast('Type a website like example.com', { timeout: 2000 });
    await oto.shield.site(`https://${host}/`, true);
    SHP.st = await oto.shield.state(`https://${host}/`); shpPaint();
    toast(`Blocking is off on ${host}`, { icon: 'shield', timeout: 2000 });
  }
  return [
    shpCrumb('SHIELD / BLOCKING', '02'),
    h('h1', {}, 'Blocking'),
    h('p', { class: 'sub' }, 'Oto Shield uses uBlock Origin’s filter lists. Pick how strict it is, and turn it off where a site needs it.'),
    h('div', { class: 'sh-row big' }, h('span', { class: 'tt' }, h('b', {}, 'Block ads & trackers'), h('small', {}, on ? (st.mode === 'basic' ? 'Using the built-in list until the full lists load' : 'On everywhere, except the sites below') : 'Off everywhere')),
      shpSwitch(on, async (v) => { setPref('blockTrackers', v); INFO.blocking = await oto.setBlocking(v); updateChrome(); SHP.st = await oto.shield.state('https://oto.local/'); shpPaint(); toast(v ? 'Blocking on. Reload pages to apply' : 'Blocking off', { icon: 'shield', timeout: 1800 }); })),
    shpLbl('MODE', h('span', { class: 'leg' }, st.engine === 'ubol' && st.ubol && st.ubol.version ? `UBOL ${st.ubol.version}` : '')),
    h('div', { class: `sh-levels two${on ? '' : ' dim'}` }, ...SHP_ENGINES.map(([id, name, desc], i) => h('button', { class: `lv${(st.engine || 'oto') === id ? ' on' : ''}`, disabled: !!SHP.busy, onclick: async () => {
      if ((st.engine || 'oto') === id || SHP.busy) return;
      SHP.busy = 'engine'; st.engine = id; shpPaint();
      const r = await oto.shield.engine(id);
      SHP.busy = false; Object.assign(st, r); shpPaint();
      toast(`${name} mode. Reload pages to apply`, { icon: 'shield', timeout: 2400 });
    } }, h('small', {}, String(i + 1).padStart(2, '0')), h('b', {}, name), h('span', {}, desc)))),
    shpLbl('PROTECTION LEVEL'),
    h('div', { class: `sh-levels${on ? '' : ' dim'}` }, ...SHP_LEVELS.map(([id, name, desc], i) => h('button', { class: `lv${prot === id ? ' on' : ''}`, disabled: SHP.busy, onclick: async () => {
      if (prot === id || SHP.busy) return;
      SHP.busy = true; st.protection = id; shpPaint();
      const r = await oto.shield.level(id);
      SHP.busy = false; Object.assign(st, r); shpPaint();
      toast(id === 'custom' ? 'Custom protection. Use the switches below' : `${name} protection. Reload pages to apply`, { icon: 'shield', timeout: 2200 });
    } }, h('small', {}, String(i + 1).padStart(2, '0')), h('b', {}, name), h('span', {}, desc), h('i', { class: 'meter' }, ...[0, 1, 2].map((k) => h('em', { class: id !== 'custom' && k <= i + 1 ? 'f' : '' })))))),
    shpLbl('WHAT’S ON', h('span', { class: 'leg' }, prot === 'custom' ? h('button', { class: 'sh-btn', disabled: !!SHP.busy, onclick: async () => { Object.assign(st, await oto.shield.level('standard')); shpPaint(); toast('Back to Standard protection. Reload pages to apply', { icon: 'shield', timeout: 2200 }); } }, 'RESTORE DEFAULTS') : 'CHANGING A SWITCH MAKES IT CUSTOM')),
    h('div', { class: `sh-feats${on ? '' : ' dim'}` },
      h('div', { class: 'sh-row' }, h('span', { class: 'tt' }, h('b', {}, 'Ads'), h('small', {}, 'Always blocked while Oto Shield is on')), h('span', { class: 'sh-fixed' }, 'ON')),
      ...SHP_FEATURES.map(([id, name, desc]) => h('div', { class: 'sh-row' }, h('span', { class: 'tt' }, h('b', {}, name), h('small', {}, desc)),
        shpSwitch(!!ft[id], async (v) => { Object.assign(st, await oto.shield.feature(id, v)); shpPaint(); toast(`${name} ${v ? 'on' : 'off'}. Reload pages to apply`, { icon: 'shield', timeout: 2000 }); }))),
      h('div', { class: 'sh-row' }, h('span', { class: 'tt' }, h('b', {}, 'Calls and your network (WebRTC)'), h('small', {}, SHP_RTC_HELP[ft.webrtc] || '')),
        shpSeg(SHP_RTC, ft.webrtc, async (v) => { Object.assign(st, await oto.shield.feature('webrtc', v)); shpPaint(); }))),
    shpLbl('DANGEROUS SITES'),
    h('div', { class: 'sh-row' }, h('span', { class: 'tt' }, h('b', {}, 'Warn me about dangerous sites'), h('small', {}, st.dangerCount ? `${shpN(st.dangerCount)} known malware, phishing and scam sites · lists updated ${shpAgo(st.dangerAt)} · checked on this PC, nothing is sent anywhere` : 'Malware, phishing and scam lists (URLhaus, malware-filter, HaGeZi), updated every 4 hours · checked on this PC')),
      shpSwitch(st.danger !== false, async (v) => { st.danger = await oto.shield.danger(v); toast(v ? 'Dangerous-site warnings on' : 'Dangerous-site warnings off', { icon: 'shield', timeout: 2000 }); })),
    shpLbl('FILTER LISTS'),
    h('div', { class: 'sh-row' }, h('span', { class: 'tt' }, h('b', {}, st.engine === 'ubol' ? 'uBlock Origin Lite rules + Oto’s extra list' : 'uBlock Origin, EasyList, EasyPrivacy + Oto’s extra list'), h('small', {}, SHP.busy === 'upd' ? 'Downloading the newest lists…' : st.engine === 'ubol' && st.ubol ? `uBOL ${st.ubol.version} (comes with Oto updates) · Oto’s extra list updated ${shpAgo(st.listsAt)}, every day by itself` : `Updated ${shpAgo(st.listsAt)} · they also update by themselves every day`)),
      h('button', { class: 'sh-btn', disabled: !on || !!SHP.busy, onclick: async () => {
        SHP.busy = 'upd'; shpPaint();
        const r = await oto.shield.update();
        SHP.busy = false; Object.assign(st, { listsAt: r.listsAt, mode: r.mode }); shpPaint();
        toast(r.ok ? 'Filter lists updated. Reload pages to apply' : r.off ? 'Turn blocking on first' : 'Couldn’t download the lists. Kept the ones you have', { icon: 'shield', timeout: 2400 });
      } }, SHP.busy === 'upd' ? 'UPDATING…' : 'UPDATE NOW')),
    shpLbl('BLOCK THINGS YOURSELF'),
    h('div', { class: 'sh-tools' },
      h('button', { disabled: !web, title: web ? '' : 'Open a website first', onclick: () => { shpClose(); v1ShieldPick('zap'); } }, h('b', {}, 'Zap'), h('small', {}, 'Click anything on the page to remove it until you reload')),
      h('button', { disabled: !web, title: web ? '' : 'Open a website first', onclick: () => { shpClose(); v1ShieldPick('pick'); } }, h('b', {}, 'Hide for good'), h('small', {}, `Pick something to hide on ${web ? hostOf(t.url) : 'a site'} from now on`)),
      h('button', { onclick: () => { shpClose(); v1ShieldFilters(); } }, h('b', {}, `My filters${st.filters ? ` · ${st.filters}` : ''}`), h('small', {}, 'Your own rules in uBlock Origin syntax'))),
    shpLbl('BLOCKING IS OFF ON'),
    h('div', { class: 'sh-allow' },
      ...(st.allow || []).map((host) => h('span', { class: 'chip' }, host, h('button', { title: 'Turn blocking back on', onclick: async () => { await oto.shield.site(`https://${host}/`, false); st.allow = st.allow.filter((x) => x !== host); shpPaint(); } }, '×'))),
      (st.allow || []).length ? null : h('span', { class: 'none' }, 'No sites. Blocking works everywhere.'),
      h('span', { class: 'add' }, add, h('button', { class: 'sh-btn', onclick: addSite }, 'ADD'))),
  ];
}

// ---------------------------------------------------------------- 03 youtube
// Ambient light settings. The ones most people touch are always shown; the rest fold away under MORE SETTINGS.
// Every change shows at once on open YouTube tabs.
let shpAmbMore = false;
function shpAmbient() {
  const a = ytAmb();
  let saveT = 0;
  const set = (k, val, repaint) => {
    S.settings.ytAmbient = { ...ytAmb(), [k]: val };
    ytAmbRefresh();
    clearTimeout(saveT); saveT = setTimeout(save, 300); // sliders send many changes while dragging
    if (repaint) shpPaint();
  };
  const row = (label, desc, ctl) => h('div', { class: 'sh-row' }, h('span', { class: 'tt' }, h('b', {}, label), desc ? h('small', {}, desc) : null), ctl);
  const slider = (k, label, min, max, fmt, desc) => {
    const out = h('span', { class: 'val' }, fmt(a[k]));
    const r = h('input', { type: 'range', min, max, step: 1, value: a[k], 'aria-label': label });
    r.addEventListener('input', () => { out.textContent = fmt(+r.value); set(k, +r.value); });
    return h('div', { class: 'sh-row sh-range' }, h('span', { class: 'tt' }, h('b', {}, label), desc ? h('small', {}, desc) : null), r, out);
  };
  const pct = (v) => `${v}%`;
  // (1.9.9) a slider with stops: ticks along the track and names under it; the name (or %) of where it sits on the right
  // …and one whose stops are choices (Player sizes)
  const stepsOf = (k, label, desc, choices) => {
    const last = choices.length - 1, idx = Math.max(0, choices.findIndex(([id]) => id === a[k]));
    const out = h('span', { class: 'val' }, choices[idx][1]);
    const r = h('input', { type: 'range', min: 0, max: last, step: 1, value: idx, 'aria-label': label, 'aria-valuetext': choices[idx][1] });
    r.addEventListener('input', () => { const [id, nm] = choices[+r.value]; out.textContent = nm; r.setAttribute('aria-valuetext', nm); set(k, id); });
    const ticks = h('div', { class: 'sh-ticks', 'aria-hidden': 'true' }, ...choices.map((_, i) => h('i', { style: `left:${(i / last) * 100}%` })));
    const labels = h('div', { class: 'sh-stopnames', 'aria-hidden': 'true' }, ...choices.map(([, nm], i) => h('span', { style: `left:${(i / last) * 100}%`, onclick: () => { r.value = String(i); r.dispatchEvent(new Event('input')); } }, nm)));
    return h('div', { class: 'sh-row sh-steps' }, h('span', { class: 'tt' }, h('b', {}, label), desc ? h('small', {}, desc) : null), out, h('div', { class: 'sh-track' }, ticks, r, labels));
  };
  const steps = (k, label, desc, step, names) => {
    const cur = Number(a[k]) || 0, name = (v) => { const m = names.find(([at]) => at === v); return m ? m[1] : `${v}%`; };
    const out = h('span', { class: 'val' }, name(cur));
    const r = h('input', { type: 'range', min: 0, max: 100, step, value: cur, 'aria-label': label, 'aria-valuetext': name(cur) });
    r.addEventListener('input', () => { const v = +r.value; out.textContent = name(v); r.setAttribute('aria-valuetext', name(v)); set(k, v); });
    const ticks = h('div', { class: 'sh-ticks', 'aria-hidden': 'true' }, ...Array.from({ length: 100 / step + 1 }, (_, i) => h('i', { style: `left:${i * step}%` })));
    const labels = h('div', { class: 'sh-stopnames', 'aria-hidden': 'true' }, ...names.map(([at, nm]) => h('span', { style: `left:${at}%`, onclick: () => { r.value = String(at); r.dispatchEvent(new Event('input')); } }, nm)));
    return h('div', { class: 'sh-row sh-steps' }, h('span', { class: 'tt' }, h('b', {}, label), desc ? h('small', {}, desc) : null), out, h('div', { class: 'sh-track' }, ticks, r, labels));
  };
  const off0 = (v) => (v ? `${v}%` : 'OFF');
  const seg = (k, opts, cur) => shpSeg(opts, String(cur), (id) => set(k, typeof a[k] === 'number' ? +id : id));
  const sw = (k) => shpSwitch(!!a[k], (v) => set(k, v));
  const more = !shpAmbMore ? [] : [
    h('div', { class: 'sh-sub' }, 'GLOW'),
    slider('step', 'Edge size', 1, 60, pct, 'The light is the video drawn again and again, each copy this much bigger. Smaller is smoother; easiest to see with blur at 0'),
    slider('fadeStart', 'Fade start', -50, 100, pct, 'Where the light starts to fade, as a share of the spread'),
    slider('fadeCurve', 'Fade curve', 1, 100, pct, 'Low: the light fades early and gently. High: it stays strong longer'),
    slider('brightness', 'Brightness', 50, 150, pct, 'Brighter or darker than the video itself'),
    slider('colors', 'Colours', 0, 200, pct, '0% is grey, 100% the video’s own colours, more is richer'),
    row('Detail', 'More detail follows small parts of the picture; less is smoother', seg('res', [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']], a.res)),
    row('Updates per second', 'Fewer is lighter on a slow PC', seg('fps', [['15', '15'], ['30', '30'], ['60', '60']], a.fps)),
    slider('edge', 'Video edge shadow', 0, 100, off0, 'A dark rim around the video, between picture and glow'),
    h('div', { class: 'sh-sub' }, 'PAGE'),
    row('Top bar lets the light through', 'YouTube’s top bar shows the glow under it instead of a grey frosted layer', sw('header')),
    slider('text', 'Text shadows', 0, 100, off0, 'Easier reading over a bright glow'),
    slider('boxes', 'Buttons & boxes', 0, 200, pct, 'How solid YouTube’s buttons and boxes are. 100% is YouTube’s own'),
    slider('thumbs', 'Thumbnail brightness', 20, 100, pct, 'Dim the video pictures next to the player'),
    row('Immersive theatre', 'In theatre mode, the top bar and the page below fade away until you scroll or point at them', sw('immersive')),
    row('G key', 'Press G on a YouTube video to switch the glow off and on in that tab', sw('key')),
  ];
  return [
    shpLbl('AMBIENT LIGHT'),
    h('div', { class: `sh-list sh-amb${a.on ? '' : ' off'}` },
      row('Ambient light', 'A soft glow in the video’s colours spreads around the player and follows the picture', shpSwitch(a.on, (v) => set('on', v, true))),
      slider('strength', 'Strength', 10, 100, pct),
      slider('blur', 'Blur', 0, 100, pct),
      slider('spread', 'Spread', 0, 400, pct),
      // (1.9.16) back, with Fill as the normal setting
      row('Fade in', 'How gently the glow appears and goes', seg('fade', [['0', 'Off'], ['300', 'Quick'], ['600', 'Soft'], ['1500', 'Slow']], a.fade)),
      stepsOf('layouts', 'Player sizes', 'Where the glow shows: everywhere, or only the normal player, theatre mode or fullscreen (where it fills the screen around a video that doesn’t: a wide film, an old 4:3 video)', [['all', 'All'], ['normal', 'Normal'], ['theater', 'Theatre'], ['fullscreen', 'Fullscreen']]),
      row('YouTube theme', 'A glow reads best on YouTube’s dark theme', shpSeg([['dark', 'Dark only'], ['both', 'Dark & light']], a.light ? 'both' : 'dark', (id) => set('light', id === 'both'))),
      row('Button in the player', 'Next to captions and settings: the glow’s main settings right on the video', sw('button')),
      row('Glow around Oto', 'Oto’s sidebar, top bar and the edges around the page take the video’s colours too', sw('frame')),
      ...more,
      h('div', { class: 'sh-row' }, h('span', { class: 'tt' }, h('small', {}, 'Off for videos with copy protection (they can’t be drawn) and while the tab is in the background.')),
        h('button', { class: 'sh-btn sh-more', 'aria-expanded': String(shpAmbMore), onclick: () => { shpAmbMore = !shpAmbMore; shpPaint(); } }, shpAmbMore ? 'FEWER SETTINGS' : 'MORE SETTINGS'),
        h('button', { class: 'sh-btn', onclick: () => { S.settings.ytAmbient = { ...OTO_AMBIENT_DEFAULTS, on: ytAmb().on }; save(); ytAmbRefresh(); shpPaint(); } }, 'RESET'))),
  ];
}
function shpYouTube() {
  const set = (k, v) => { S.settings.yt = { ...(S.settings.yt || {}), [k]: v }; save(); ytRefresh(); };
  const n = YT_ALL.filter(([k]) => ytOn(k)).length;
  return [
    shpCrumb('SHIELD / YOUTUBE', '03'),
    h('h1', {}, 'YouTube, calmer'),
    h('p', { class: 'sub' }, 'Switch off the parts of YouTube you don’t want. Changes show right away, no filters to write.'),
    ...shpAmbient(),
    ...YT_SW.flatMap(([grp, list]) => [shpLbl(grp),
      h('div', { class: 'sh-list' }, ...list.map(([k, label, desc]) => h('div', { class: 'sh-row' }, h('span', { class: 'tt' }, h('b', {}, label), desc ? h('small', {}, desc) : null), shpSwitch(ytOn(k), (v) => set(k, v)))))]),
    h('div', { class: 'sh-foot' }, h('span', {}, `${n} OF ${YT_ALL.length} SWITCHED ON`),
      h('button', { onclick: () => { S.settings.yt = {}; save(); ytRefresh(); shpPaint(); } }, 'ALL OFF'),
      h('button', { onclick: () => { shpClose(); openUrl('https://www.youtube.com/', { newTabForce: true }); } }, 'OPEN YOUTUBE')),
  ];
}

// ---------------------------------------------------------------- 04 permissions
const SHP_PERMS = [
  ['camera', 'Camera', 'cam', 'ask'],
  ['microphone', 'Microphone', 'mic', 'ask'],
  ['geolocation', 'Location', 'mappin', 'ask'],
  ['notifications', 'Notifications', 'bell', 'ask'],
  ['cookies', 'Cookies', 'cookie', 'cookies'],
  ['autoplay', 'Autoplay', 'autoplay', 'allow'],
];
function shpVal(origin, key) {
  const p = SHP.perms, k = `${origin}|${key}`;
  if (k in p) return p[k];
  if ((key === 'camera' || key === 'microphone') && `${origin}|media` in p) return p[`${origin}|media`];
  return undefined;
}
const shpWord = (key, v) => (key === 'cookies' ? (v === false ? 'blocked' : v === 'session' ? 'cleared on close' : 'allowed') : v === true ? 'allowed' : v === false ? 'blocked' : '');
function shpSites() {
  const set = new Map();
  const addO = (o, w) => { if (!/^https?:\/\//.test(o || '')) return; try { o = new URL(o).origin; } catch { return; } set.set(o, Math.max(set.get(o) || 0, w)); };
  for (const k of Object.keys(SHP.perms)) addO(k.split('|')[0], 3);
  for (const t of S.tabs || []) addO(t.url, 2);
  for (const x of (S.history || []).slice(0, 400)) addO(x.u, 1);
  let list = [...set.entries()];
  if (SHP.q) list = list.filter(([o]) => o.toLowerCase().includes(SHP.q.toLowerCase()));
  return list.sort((a, b) => b[1] - a[1] || hostOf(a[0]).localeCompare(hostOf(b[0]))).slice(0, 80).map(([o]) => o);
}
async function shpSet(key, val) { SHP.perms = await oto.setPermission(key, val); }
function shpPermissions() {
  const def = (k) => SHP.perms[`*|${k}`];
  const defaults = h('div', { class: 'sh-defs' }, ...SHP_PERMS.filter(([k]) => k !== 'cookies').map(([k, label, ic, kind]) => h('div', { class: 'sh-row' },
    iconEl(ic), h('span', { class: 'tt' }, h('b', {}, label)),
    kind === 'allow'
      ? shpSeg([['allow', 'Allow'], ['block', 'Block']], def(k) === false ? 'block' : 'allow', (id) => shpSet(`*|${k}`, id === 'block' ? false : null).then(shpPaint))
      : shpSeg([['ask', 'Ask'], ['block', 'Block']], def(k) === false ? 'block' : 'ask', (id) => shpSet(`*|${k}`, id === 'block' ? false : null).then(shpPaint)))));
  const search = h('input', { class: 'sh-in wide', placeholder: 'Find or add a site', value: SHP.q, spellcheck: 'false', oninput: () => { SHP.q = search.value.trim(); clearTimeout(SHP.qt); SHP.qt = setTimeout(() => { shpPaint(); const s2 = SHP.open && SHP.open.box.querySelector('.sh-in.wide'); if (s2) { s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length); } }, 180); } });
  const sites = shpSites();
  const typed = SHP.q && /\./.test(SHP.q) ? (() => { try { return new URL(/^https?:/.test(SHP.q) ? SHP.q : `https://${SHP.q}`).origin; } catch { return ''; } })() : '';
  if (typed && !sites.includes(typed)) sites.unshift(typed);
  const row = (origin) => {
    const host = hostOf(origin) || origin, open = SHP.exp === `p:${origin}`;
    const sum = shpSumOf(origin);
    const ctl = ([k, label, ic, kind]) => {
      const v = shpVal(origin, k), d = def(k);
      let opts, cur;
      if (kind === 'cookies') { opts = [['allow', 'Allow'], ['block', 'Block'], ['session', 'Clear on close']]; cur = v === false ? 'block' : v === 'session' ? 'session' : 'allow'; }
      else if (kind === 'allow') { opts = [['def', d === false ? 'Default · block' : 'Default · allow'], ['allow', 'Allow'], ['block', 'Block']]; cur = v === true ? 'allow' : v === false ? 'block' : 'def'; }
      else { opts = [['def', d === false ? 'Default · block' : 'Ask'], ['allow', 'Allow'], ['block', 'Block']]; cur = v === true ? 'allow' : v === false ? 'block' : 'def'; }
      return h('div', { class: 'sh-row' }, iconEl(ic), h('span', { class: 'tt' }, h('b', {}, label)), shpSeg(opts, cur, async (id) => {
        const val = id === 'def' || (kind === 'cookies' && id === 'allow') ? null : id === 'allow' ? true : id === 'block' ? false : 'session';
        await shpSet(`${origin}|${k}`, val);
        if (k === 'cookies' && id === 'block') toast(`Cookies blocked on ${host}. You’ll be signed out there`, { icon: 'cookie', timeout: 2600 });
        if (k === 'autoplay') toast('Reload the site to apply', { timeout: 1600 });
        const s = SHP.open && SHP.open.box.querySelector(`.sh-perm[data-o="${CSS.escape(origin)}"] .sum`);
        if (s) s.textContent = shpSumOf(origin);
      }));
    };
    return h('div', { class: `sh-perm${open ? ' open' : ''}`, 'data-o': origin },
      h('button', { class: 'row', onclick: () => { SHP.exp = open ? null : `p:${origin}`; shpPaint(); } }, shpLetter(host), h('span', { class: 'tt' }, h('b', {}, host), h('small', { class: 'sum' }, sum)), h('span', { class: 'chev', html: icon('chev') })),
      open ? h('div', { class: 'det' }, ...SHP_PERMS.map(ctl),
        h('div', { class: 'acts' },
          h('button', { onclick: async () => { for (const [k] of SHP_PERMS) if (`${origin}|${k}` in SHP.perms) SHP.perms = await oto.setPermission(`${origin}|${k}`, null); if (`${origin}|media` in SHP.perms) SHP.perms = await oto.setPermission(`${origin}|media`, null); shpPaint(); } }, 'RESET'),
          h('button', { onclick: async () => { if (!confirm(`Clear cookies and saved data for ${host}? You’ll be signed out of this site.`)) return; const ok = await oto.clearSite(origin); SHP.perms = await oto.listPermissions(); shpPaint(); toast(ok ? `Cleared data for ${host}` : 'Couldn’t clear site data', { timeout: 2200 }); } }, 'CLEAR SITE DATA'))) : null);
  };
  return [
    shpCrumb('SHIELD / PERMISSIONS', '04'),
    h('h1', {}, 'Site permissions'),
    h('p', { class: 'sub' }, 'Camera, microphone, location, notifications, cookies and autoplay for every website, in one place.'),
    shpLbl('FOR ALL SITES'),
    defaults,
    shpLbl('EACH SITE', h('span', { class: 'cnt' }, `${sites.length}`)),
    search,
    sites.length ? h('div', { class: 'sh-perms' }, ...sites.map(row)) : h('p', { class: 'none' }, 'No sites match. Type a full address like example.com to add it.'),
  ];
}
function shpSumOf(origin) {
  const parts = [];
  for (const [k, label] of SHP_PERMS) { const w = shpWord(k, shpVal(origin, k)); if (w && !(k === 'cookies' && w === 'allowed')) parts.push(`${label} ${w}`); }
  return parts.join(' · ') || 'Default settings';
}

// ---------------------------------------------------------------- the page
function shpPaint() {
  const o = SHP.open;
  if (!o) return;
  const scroll = o.main.scrollTop;
  o.nav.querySelectorAll('button[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === SHP.tab));
  const st = SHP.st || {};
  const on = S.settings.blockTrackers !== false;
  o.status.replaceChildren(h('i', { class: on ? 'on' : '' }), h('span', {}, on ? `SHIELD ON · ${(st.protection || (st.level === 'strict' ? 'strict' : 'standard')).toUpperCase()}` : 'SHIELD OFF'));
  const body = { overview: shpOverview, blocking: shpBlocking, youtube: shpYouTube, permissions: shpPermissions }[SHP.tab]();
  o.main.replaceChildren(...body.filter(Boolean));
  o.main.className = `sh-main t-${SHP.tab}`;
  if (o.lastTab === SHP.tab) o.main.scrollTop = scroll; else o.main.scrollTop = 0;
  o.lastTab = SHP.tab;
}
function shpClose() {
  if (!SHP.open) return;
  SHP.open.layer.remove(); SHP.open = null;
  if (v1Pop && v1Pop.isShield) v1Pop = null;
}
async function v1ShieldPage(tab) {
  if (tab) SHP.tab = tab;
  if (SHP.open) { shpPaint(); return; }
  v1ClosePop();
  const layer = v1Layer(() => shpClose());
  const nav = h('nav', { class: 'sh-nav' },
    h('div', { class: 'brand' }, h('span', { class: 'vx', html: vortexSvg({ small: true, bg: false }) }), h('span', {}, h('b', {}, 'OTO SHIELD'), h('small', {}, 'PRIVACY'))),
    ...SHP_TABS.map(([id, label], i) => h('button', { 'data-tab': id, onclick: () => { SHP.tab = id; SHP.exp = null; shpPaint(); } }, h('small', {}, String(i + 1).padStart(2, '0')), h('span', {}, label))),
    h('div', { class: 'grow' }));
  const status = h('div', { class: 'status' });
  nav.append(status);
  const main = h('div', { class: 'sh-main' });
  const box = h('div', { class: 'v1-shp enter' }, nav, main, h('button', { class: 'sh-x', title: 'Close', html: icon('x'), onclick: () => shpClose() }));
  layer.append(box);
  SHP.open = { layer, box, nav, main, status, lastTab: null };
  v1Pop = { isShield: true, remove: shpClose };
  const t = activeTab();
  try { [SHP.stats, SHP.st, SHP.perms] = await Promise.all([oto.shield.stats(), oto.shield.state(t && /^https?:/.test(t.url || '') ? t.url : 'https://oto.local/'), oto.listPermissions()]); } catch (e) { console.warn('[oto shield page]', e && e.message); }
  shpPaint();
}

// ---------------------------------------------------------------- screen sharing picker
const SCR = { open: null, queue: [] };
const SHP_DANGER = new Map(); // webContents id -> the dangerous page Oto just stopped
function v1ScreenPick(p) {
  if (SCR.open) { SCR.queue.push(p); return; }
  const host = hostOf(p.origin) || 'This site';
  let kind = p.sources.some((s) => s.kind === 'screen') ? 'screen' : 'window', sel = null, audio = !!p.audio;
  const layer = v1Layer(() => done(null));
  const grid = h('div', { class: 'sc-grid' });
  const share = h('button', { class: 'pri', disabled: true, onclick: () => done(sel) });
  share.textContent = 'SHARE';
  const tabs = h('div', { class: 'sc-tabs' });
  const paint = () => {
    tabs.replaceChildren(...[['screen', 'SCREENS'], ['window', 'WINDOWS']].filter(([k]) => p.sources.some((s) => s.kind === k)).map(([k, l]) => h('button', { class: k === kind ? 'on' : '', onclick: () => { kind = k; sel = null; paint(); } }, l)));
    grid.replaceChildren(...p.sources.filter((s) => s.kind === kind).map((s) => h('button', { class: `sc-src${sel === s.id ? ' on' : ''}`, title: s.name, onclick: () => { sel = s.id; paint(); }, ondblclick: () => done(s.id) },
      h('span', { class: 'th' }, s.thumb ? h('img', { src: s.thumb, alt: '' }) : null),
      h('span', { class: 'nm' }, s.icon ? h('img', { src: s.icon, alt: '' }) : null, h('span', {}, s.name)))));
    share.disabled = !sel;
  };
  const box = h('div', { class: 'v1-scr enter' },
    h('div', { class: 'sh-crumb' }, h('i', {}), h('b', {}, '音'), h('span', {}, 'SHARE / SCREEN'), h('em', {})),
    h('h1', {}, 'Share your screen'),
    h('p', { class: 'sub' }, h('b', {}, host), ' wants to see your screen. Pick what it can see. You can stop sharing any time.'),
    tabs, grid,
    h('div', { class: 'sc-foot' },
      p.audio ? h('label', { class: 'sc-aud' }, (() => { const c = h('input', { type: 'checkbox', checked: audio, onchange: () => { audio = c.checked; } }); return c; })(), h('span', {}, 'Share sound too')) : h('span', {}),
      h('button', { onclick: () => done(null) }, 'CANCEL'), share));
  layer.append(box);
  SCR.open = { id: p.id, layer };
  paint();
  function done(sourceId) {
    if (!SCR.open) return;
    oto.replyScreen(p.id, sourceId, sourceId && audio);
    layer.remove(); SCR.open = null;
    if (sourceId) toast(`Sharing with ${host}`, { icon: 'eye', timeout: 2600 });
    const next = SCR.queue.shift(); if (next) v1ScreenPick(next);
  }
}

// (1.9.0) Device picker: a site wants a Bluetooth, serial, USB or HID device. You pick one (or cancel); only that one
// is given to the site, until Oto closes. Bluetooth lists fill in as devices are found.
const DEV = { open: null, queue: [] };
const DEV_WORDS = {
  bluetooth: ['BLUETOOTH', 'a Bluetooth device', 'Looking for Bluetooth devices… Make sure the device is on and close by.'],
  serial: ['SERIAL', 'a device', 'No devices yet. For earbuds and other Bluetooth gadgets, pair them in Windows Bluetooth settings first, then try again.'],
  usb: ['USB', 'a USB device', 'No USB devices found. Plug the device in, then try again.'],
  hid: ['HID', 'a controller, keyboard or other HID device', 'No devices found. Plug the device in, then try again.'],
};
function v1DevicePick(p) {
  if (DEV.open) { DEV.queue.push(p); return; }
  const host = hostOf(p.origin) || 'This site';
  const w = DEV_WORDS[p.kind] || DEV_WORDS.serial;
  let devices = p.devices || [], sel = null;
  const layer = v1Layer(() => done(null));
  const list = h('div', { class: 'dv-list', role: 'listbox', 'aria-label': 'Devices' });
  const go = h('button', { class: 'pri', disabled: true, onclick: () => done(sel) });
  go.textContent = 'CONNECT';
  const paint = () => {
    if (sel && !devices.some((d) => d.id === sel)) sel = null;
    list.replaceChildren(...(devices.length ? devices.map((d) => h('button', { class: `dv-item${sel === d.id ? ' on' : ''}`, role: 'option', 'aria-selected': sel === d.id ? 'true' : 'false',
      onclick: () => { sel = d.id; paint(); }, ondblclick: () => done(d.id) },
    h('span', { class: 'ic', html: icon(p.kind === 'bluetooth' || /bluetooth/i.test(d.detail + d.name) ? 'bluetooth' : 'plug') }),
    h('span', { class: 'nm' }, h('b', {}, d.name), d.detail ? h('small', {}, d.detail) : null))) : [h('div', { class: 'dv-empty' }, p.kind === 'bluetooth' ? h('span', { class: 'dv-spin', 'aria-hidden': 'true' }) : null, h('span', {}, w[2]))]));
    go.disabled = !sel;
  };
  const box = h('div', { class: 'v1-scr v1-dev enter' },
    h('div', { class: 'sh-crumb' }, h('i', {}), h('b', {}, '音'), h('span', {}, `CONNECT / ${w[0]}`), h('em', {})),
    h('h1', {}, 'Connect a device'),
    h('p', { class: 'sub' }, h('b', {}, host), ` wants to connect to ${w[1]}. Pick one, and only that one is shared with this site until you close Oto.`),
    list,
    h('div', { class: 'sc-foot' }, h('span', { class: 'dv-note' }, 'Only connect devices you trust this site with.'), h('button', { onclick: () => done(null) }, 'CANCEL'), go));
  layer.append(box);
  DEV.open = { id: p.id, layer, update: (d) => { devices = d || []; paint(); } };
  paint();
  function done(deviceId) {
    if (!DEV.open) return;
    oto.replyDevice(p.id, deviceId || '');
    layer.remove(); DEV.open = null;
    if (deviceId) { const d = devices.find((x) => x.id === deviceId); toast(`Connected ${d ? d.name : 'the device'} to ${host}`, { icon: 'plug', timeout: 2600 }); }
    const next = DEV.queue.shift(); if (next) v1DevicePick(next);
  }
}

function initV1j() {
  // A stopped page load looks like "cancelled" to the tab, so show the warning page ourselves.
  oto.on('danger', (d) => {
    if (!d || !d.wcId) return;
    d.at = Date.now();
    SHP_DANGER.set(d.wcId, d);
    const show = () => {
      if (SHP_DANGER.get(d.wcId) !== d) return;
      // (1.8.2) a load stopped this early can skip the page events that link a new tab to its page, so link any
      // tab that isn't linked yet ourselves (on slow PCs the warning otherwise never found its tab: blank tab)
      if (!wcToTab.get(d.wcId)) for (const tt of S.tabs) { const vv = V.get(tt.id); if (vv && !vv.wcId) mapWebContents(tt, vv); }
      const tabId = wcToTab.get(d.wcId), v = tabId && V.get(tabId), t = tabId && tabById(tabId);
      if (!v) return;
      v.error = { code: 'danger', desc: d.kind, url: d.url }; v.loading = false;
      if (t) { t.url = d.url; t.title = hostOf(d.url); }
      render(); if (S.active[S.activeWs] === tabId) updateChrome();
    };
    for (const ms of [150, 700, 1500, 3000, 5000, 8000]) setTimeout(show, ms); // a slow PC can link the tab to its page late
  });
  // YouTube's "Ad blockers violate YouTube's Terms of Service" wall stayed up even after Oto's own fixes: one click
  // pauses Shield on YouTube (Settings → Shield lists it, and it can be turned back on there) and reloads the video.
  oto.on('yt-wall', (d) => {
    const tabId = d && wcToTab.get(d.wcId), t = tabId && tabById(tabId);
    if (!t) return;
    toast('YouTube noticed Oto Shield and stopped the video', { icon: 'shield', timeout: 15000, action: { label: 'Pause Shield on YouTube', run: async () => {
      await oto.shield.site('https://www.youtube.com/', true);
      const v = V.get(tabId); try { v && v.wv && v.wv.reload(); } catch {}
      toast('Shield is paused on YouTube. Turn it back on in Shield → Blocking', { icon: 'shield', timeout: 4000 });
    } } });
  });
  oto.on('screen:pick', (p) => v1ScreenPick(p));
  oto.on('device:pick', (p) => v1DevicePick(p));
  oto.on('device:update', (u) => { if (DEV.open && u && DEV.open.id === u.id) DEV.open.update(u.devices); else { const q = DEV.queue.find((x) => x.id === (u && u.id)); if (q) q.devices = u.devices; } });
  oto.on('device:cancel', (id) => { if (DEV.open && DEV.open.id === id) { DEV.open.layer.remove(); DEV.open = null; const next = DEV.queue.shift(); if (next) v1DevicePick(next); } else DEV.queue = DEV.queue.filter((x) => x.id !== id); });
  oto.on('screen:cancel', (id) => { if (SCR.open && SCR.open.id === id) { SCR.open.layer.remove(); SCR.open = null; } SCR.queue = SCR.queue.filter((x) => x.id !== id); });
  Object.assign(ICONS, SHP_ICONS);
  // YouTube switches on every YouTube page
  const _bind = bindView;
  bindView = function (tab, v) {
    _bind.apply(this, arguments);
    v.wv.addEventListener('dom-ready', () => { v.ytKey = null; v.ytAmbient = false; ytApply(v); });
    v.wv.addEventListener('did-navigate', (e) => ytShorts(v, e.url));
    v.wv.addEventListener('did-navigate-in-page', (e) => { if (e.isMainFrame) ytShorts(v, e.url); });
  };
  ACTIONS.push(
    { name: 'Privacy dashboard', kw: 'privacy stats trackers blocked today week shield dashboard', icon: 'shield', run: () => v1ShieldPage('overview') },
    { name: 'Protection level', kw: 'blocking standard strict custom basic balanced filter lists update adblock trackers session recorders fingerprint webrtc', icon: 'shield', run: () => v1ShieldPage('blocking') },
    { name: 'YouTube switches', kw: 'youtube shorts comments suggested end screen distractions', icon: 'ytube', run: () => v1ShieldPage('youtube') },
    { name: 'Site permissions', kw: 'permissions camera microphone location notifications cookies autoplay sites', icon: 'lock', run: () => v1ShieldPage('permissions') });
}
