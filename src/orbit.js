'use strict';
// Oto — Orbit (1.9.22): the third view of the Spaces overview, between Sky and Galaxy (after Ryo's "Orbit study").
// Every Space is a solar system and every tab in it a planet: the tab you used last orbits closest to the sun, older
// ones further out. The Space you're in sits in the middle, the biggest. A click on a sun flies into that system (tab
// names show; "All systems" or Esc goes back), a click on a planet opens its tab with the quantum jump, a planet
// dragged onto another sun moves the tab there, and a hover shows the preview window. Pinned tabs wear a ring, a tab
// playing sound has a moon, the tab you're on has a cream marker, asleep tabs are dimmer. With reduce-motion, or the
// pause button, the planets stand still; they also hold still while you point at one, so it's easy to click.
// It shares Sky's camera, starfield, search, preview window and jump (src/sky.js); this file draws and places.

const ORB = { TILT: 0.57, ORBITS: 7, R0: 66, STEP: 40 }; // (wider since the first build: planets and names had too little room)
const ORB_PAL = [['#a9b5c3', '#4c5369'], ['#c2a887', '#705c49'], ['#8ca9c3', '#354b6e'], ['#bcb3a0', '#686358'], ['#b5a3c2', '#5a4a72'], ['#829e92', '#3a544e']];

function orbHash(str) { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return h >>> 0; }
function orbRng(seed) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; }

/** Where every system and planet goes (pure: the unit tests call it). tabs: [{ id, ws, essential, active, lastActive,
 *  host, pinned, audible }], spaces: [{ id }] (the one you're in first). */
function orbitLayout(tabs, spaces) {
  const list = spaces.filter((w) => tabs.some((t) => (w.id === '__essentials' ? t.essential : !t.essential && t.ws === w.id)) || w.id !== '__essentials');
  const n = list.length;
  const systems = list.map((w, i) => {
    const mine = tabs.filter((t) => (w.id === '__essentials' ? t.essential : !t.essential && t.ws === w.id))
      .sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || (b.lastActive || 0) - (a.lastActive || 0) || String(a.id).localeCompare(String(b.id)));
    const r = orbRng(orbHash(String(w.id)) || 7);
    let x = 0, y = 0;
    if (i > 0) { // round the middle one, on a wide oval that grows when there are many
      const k = n - 1, a = -Math.PI * 0.78 + ((i - 1) / k) * Math.PI * 2;
      const rx = 820 + Math.max(0, k - 4) * 110, ry = 480 + Math.max(0, k - 4) * 80;
      x = Math.cos(a) * rx; y = Math.sin(a) * ry;
    }
    const s = i === 0 ? 1.16 : Math.min(1.02, 0.8 + mine.length * 0.025);
    const K = Math.max(1, Math.min(ORB.ORBITS, mine.length));
    const perOrbit = Math.ceil(mine.length / K);
    const dir = i % 2 ? 1 : -1;
    const planets = mine.map((t, j) => {
      const o = j % K, slot = Math.floor(j / K);
      const pr = orbRng(orbHash(String(t.id)) || 3);
      return {
        id: t.id, ws: w.id, o,
        r: ORB.R0 + o * ORB.STEP + (o > 2 ? 10 : 0),
        a0: pr() * Math.PI * 2 + slot * (Math.PI * 2) / perOrbit,
        sp: (0.105 - o * 0.011) * dir,
        size: 5 + pr() * 3.5 + (t.active ? 2 : 0),
        pal: orbHash(String(t.host || '')) % ORB_PAL.length,
        ring: !!t.pinned, moon: !!t.audible,
      };
    });
    return { ws: w.id, x, y, s, rot: (r() - 0.5) * 1.1, R: ORB.R0 + (K - 1) * ORB.STEP + 10 + 24, planets };
  });
  return { systems };
}

// ------------------------------------------------------------------ the view (runs only in Oto's window)
if (typeof module !== 'undefined') module.exports = { orbitLayout, ORB };

function orbitRelayout() {
  const spaces = [S.workspaces.find((w) => w.id === S.activeWs), ...S.workspaces.filter((w) => w.id !== S.activeWs)].filter(Boolean).map((w) => ({ id: w.id }));
  if (S.tabs.some((t) => t.essential)) spaces.push({ id: '__essentials' });
  const act = activeTab();
  const tabs = S.tabs.map((t) => { const v = V.get(t.id); return { id: t.id, ws: t.ws, essential: !!t.essential, active: !!(act && act.id === t.id), lastActive: t.lastActive || 0, host: hostOf(t.url) || 'oto', pinned: !!t.pinned, audible: !!(v && v.audible) }; });
  SKY.orb = orbitLayout(tabs, spaces);
  SKY.lay = { spaces: [], groups: [] }; SKY.decor = [];
  SKY.spaceById = new Map();
  SKY.starById = new Map();
  for (const sys of SKY.orb.systems) for (const p of sys.planets) SKY.starById.set(p.id, Object.assign(p, { sys, x: sys.x, y: sys.y }));
  if (SKY.ofocus && !SKY.orb.systems.some((s) => s.ws === SKY.ofocus)) SKY.ofocus = null;
  if (typeof SKY.otime !== 'number') SKY.otime = 0;
  orbitPlace();
  orbitMeta();
}
/** A point of a system, in world space: (lx, ly) on its own tilted, turned plane. */
function orbPt(sys, lx, ly) {
  const c = Math.cos(sys.rot), s = Math.sin(sys.rot);
  return [sys.x + (lx * c - ly * s) * sys.s, sys.y + (lx * s + ly * c) * sys.s];
}
/** Where every planet is now. */
function orbitPlace() {
  for (const p of SKY.starById.values()) {
    const a = p.a0 + SKY.otime * p.sp;
    const [x, y] = orbPt(p.sys, Math.cos(a) * p.r, Math.sin(a) * p.r * ORB.TILT);
    p.x = x; p.y = y;
  }
}
const orbMoving = () => skyMotion() && !(S.sky && S.sky.orbPause) && !SKY.hover && !SKY.drag && !SKY.dive && !SKY.fly && !SKY.warp;
function orbitTick(dt) { if (orbMoving()) { SKY.otime += dt / 1000; orbitPlace(); if (SKY.card) skyPlaceCard(true); } }

function orbitFitAll() {
  const ss = SKY.orb ? SKY.orb.systems : [];
  if (!ss.length) return { x: 0, y: 0, z: 1 };
  const x0 = Math.min(...ss.map((s) => s.x - s.R * s.s)) - 60, x1 = Math.max(...ss.map((s) => s.x + s.R * s.s)) + 60;
  const y0 = Math.min(...ss.map((s) => s.y - s.R * s.s * 0.8)) - 60, y1 = Math.max(...ss.map((s) => s.y + s.R * s.s * 0.8)) + 80;
  const z = clamp(Math.min((SKY.w - 80) / (x1 - x0), (SKY.h - 200) / (y1 - y0)), 0.25, 1.6);
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 + 10 / z, z };
}
function orbSys(ws) { return SKY.orb && SKY.orb.systems.find((s) => s.ws === ws); }
/** Fly into a system (its tab names show), or out to all of them (ws = null). */
function orbitFocus(ws, ms = 520) {
  const sys = ws && orbSys(ws);
  SKY.ofocus = sys ? ws : null;
  if (sys) {
    const R = (sys.R + 40) * sys.s;
    skyGlideTo({ x: sys.x, y: sys.y + 10, z: clamp(Math.min((SKY.w - 160) / (2 * R), (SKY.h - 230) / (2 * R * 0.78)), 0.6, 3) }, ms);
  } else skyGlideTo(orbitFitAll(), ms);
  setTimeout(() => { skyUpdateZoom(); skySaveCam(); }, ms + 20);
  orbitMeta(); skyKick();
}
/** The sun (its system) under a point on screen, if any. */
function orbitSunAt(x, y) {
  if (!SKY.orb) return null;
  const [wx, wy] = skyToWorld(x, y);
  let best = null, bd = Infinity;
  for (const s of SKY.orb.systems) {
    const d = Math.hypot(wx - s.x, wy - s.y);
    if (d < Math.max(26 / SKY.cam.z, s.R * s.s * 0.92) && d < bd) { bd = d; best = s.ws; }
  }
  return best;
}

/** The label top-left ("ORBITAL SKY / 3 SYSTEMS" or "SOLAR SYSTEM / HOME / 6 TABS") and the way back. */
function orbitMeta() {
  if (!SKY.layer) return;
  let m = SKY.layer.querySelector('.orb-meta');
  if (SKY.mode !== 'orbit') { if (m) m.remove(); return; }
  if (!m) {
    m = h('div', { class: 'orb-meta' }, h('b', {}), h('span', {}), h('button', { class: 'orb-back', onclick: () => orbitFocus(null) }, '← All systems'));
    SKY.layer.append(m);
  }
  const sys = SKY.ofocus && orbSys(SKY.ofocus), ws = sys && skyWs(sys.ws);
  const n = SKY.orb ? SKY.orb.systems.length : 0;
  m.querySelector('b').textContent = sys ? `Solar system / ${String(SKY.orb.systems.indexOf(sys) + 1).padStart(2, '0')}` : 'Orbital sky';
  m.querySelector('span').textContent = sys ? `${(ws && ws.name) || 'Space'} / ${sys.planets.length} tab${sys.planets.length === 1 ? '' : 's'}` : `${n} system${n === 1 ? '' : 's'} / ${SKY.starById.size} tabs`;
  m.querySelector('.orb-back').hidden = !sys;
}

// ------------------------------------------------------------------ drawing
const ORB_TEX = new Map();
function orbTexture(i) {
  if (ORB_TEX.has(i)) return ORB_TEX.get(i);
  const cv = document.createElement('canvas'); cv.width = cv.height = 160;
  const g = cv.getContext('2d'), [light, dark] = ORB_PAL[i % ORB_PAL.length];
  const p = g.createRadialGradient(57, 49, 1, 80, 80, 75); p.addColorStop(0, light); p.addColorStop(0.52, dark); p.addColorStop(1, '#080a10');
  g.fillStyle = p; g.beginPath(); g.arc(80, 80, 74, 0, Math.PI * 2); g.fill();
  g.save(); g.clip();
  const r = orbRng(100 + i * 343);
  for (let j = 0; j < 3200; j++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.1)'; g.fillRect(r() * 160, r() * 160, r() * 5 + 0.4, r() * 1.8 + 0.4); }
  for (let j = 0; j < 15; j++) { g.strokeStyle = j % 2 ? '#ffffff0d' : '#0000001b'; g.lineWidth = 2 + r() * 4; g.beginPath(); g.ellipse(80, 20 + j * 9, 90, 7 + r() * 8, -0.12, 0, Math.PI * 2); g.stroke(); }
  g.restore();
  ORB_TEX.set(i, cv); return cv;
}
function orbGlow(c, x, y, r, rgb, a) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.22, `rgba(${rgb},${a * 0.2})`); g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r);
}
const orbRgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim()); const n = m ? parseInt(m[1], 16) : 0x8f87d6; return `${n >> 16 & 255},${n >> 8 & 255},${n & 255}`; };
const orbMix = (hex, w) => { const [r, g, b] = orbRgb(hex).split(',').map(Number); return `${Math.round(r + (255 - r) * w)},${Math.round(g + (255 - g) * w)},${Math.round(b + (255 - b) * w)}`; };

function orbitDraw(now) {
  const c = SKY.ctx; if (!c || !SKY.orb) return;
  const { w, h, dpr } = SKY, z = SKY.cam.z;
  const MONO = 'ui-monospace,Consolas,"DejaVu Sans Mono",monospace';
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  skyBackdrop(c, false); // (just stars behind the systems, like the study: no far-off galaxies)
  const act = activeTab();
  const paths = !(S.sky && S.sky.orbPaths === false);
  const showNames = !!SKY.ofocus || z >= 1.5;
  const labels = [];
  for (const sys of SKY.orb.systems) {
    const [sx, sy] = skyToScreen(sys.x, sys.y), k = z * sys.s;
    if (sx < -sys.R * k * 1.6 || sx > w + sys.R * k * 1.6 || sy < -sys.R * k * 1.4 || sy > h + sys.R * k * 1.4) continue; // off screen
    const dim = SKY.ofocus && SKY.ofocus !== sys.ws;
    const over = SKY.drag && SKY.drag.moved && SKY.drag.over === sys.ws && SKY.drag.ws !== sys.ws;
    const hot = over || SKY.ohover === sys.ws;
    c.globalAlpha = dim ? 0.24 : 1;
    const col = skySpaceColor(sys.ws), warm = orbRgb(col), sun = orbMix(col, 0.72);
    orbGlow(c, sx, sy, 190 * k, warm, 0.05);
    // the orbits: tilted ellipses, turned with the system
    if (paths) {
      c.save(); c.translate(sx, sy); c.rotate(sys.rot); c.scale(k, k);
      const rs = [...new Set(sys.planets.map((p) => p.r))];
      c.lineWidth = (hot ? 1.1 : 0.75) / k; c.strokeStyle = hot ? 'rgba(195,202,212,.42)' : 'rgba(155,164,179,.2)';
      for (const r of rs) { c.beginPath(); c.ellipse(0, 0, r, r * ORB.TILT, 0, 0, Math.PI * 2); c.stroke(); }
      c.restore();
    }
    // the sun
    const sr = Math.max(6, 13 * k);
    orbGlow(c, sx, sy, sr * 4.8, warm, 0.46); orbGlow(c, sx, sy, sr * 2.2, sun, 0.9);
    const g = c.createRadialGradient(sx - sr * 0.3, sy - sr * 0.38, 0, sx, sy, sr * 1.15);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.4, '#fffdf4'); g.addColorStop(0.78, `rgb(${sun})`); g.addColorStop(1, `rgb(${warm})`);
    c.fillStyle = g; c.beginPath(); c.arc(sx, sy, sr, 0, Math.PI * 2); c.fill();
    c.save(); c.globalAlpha *= 0.26; c.strokeStyle = `rgb(${sun})`; c.lineWidth = 0.7;
    for (let i = 0; i < 18; i++) { const a = i * Math.PI / 9 + Math.sin(i * 3) * 0.14, L = sr * (1.4 + 0.25 * Math.sin(i * 5)); c.beginPath(); c.moveTo(sx + Math.cos(a) * sr * 1.12, sy + Math.sin(a) * sr * 1.12); c.lineTo(sx + Math.cos(a) * L, sy + Math.sin(a) * L); c.stroke(); }
    c.restore();
    if (hot) { c.strokeStyle = 'rgba(236,232,225,.75)'; c.lineWidth = 1.2; c.setLineDash(over ? [4, 4] : []); c.beginPath(); c.arc(sx, sy, sr * 2.1, 0, Math.PI * 2); c.stroke(); c.setLineDash([]); }
    // its name under it (not when you're inside it: the label top-left says it)
    if (SKY.ofocus !== sys.ws) {
      const ws = skyWs(sys.ws);
      c.textAlign = 'center'; c.font = `600 11px ${MONO}`; if (c.letterSpacing !== undefined) c.letterSpacing = '2px';
      c.fillStyle = hot ? '#FFF8EC' : 'rgba(236,232,225,.82)';
      const ly = sy + Math.max(sys.R * k * 0.62, 34) + 14;
      c.fillText(skyEll(c, String((ws && ws.name) || 'Space').toUpperCase(), 180), sx, ly);
      c.font = `10px ${MONO}`; c.fillStyle = 'rgba(170,168,165,.75)';
      c.fillText(over ? 'DROP TO MOVE HERE' : `${sys.planets.length} TAB${sys.planets.length === 1 ? '' : 'S'}`, sx, ly + 16);
      if (c.letterSpacing !== undefined) c.letterSpacing = '0px';
    }
    // the planets: further ones (higher up) first
    const ps = sys.planets.slice().sort((a, b) => a.y - b.y);
    for (const p of ps) {
      const t = tabById(p.id); if (!t) continue;
      if (SKY.drag && SKY.drag.moved && SKY.drag.id === p.id) continue;
      const [px, py] = skyToScreen(p.x, p.y);
      const on = !!(act && act.id === p.id), hov = SKY.hover === p.id, sel = SKY.sel === p.id;
      const v = V.get(p.id), asleep = !v || v.frozen;
      const keep = c.globalAlpha;
      c.globalAlpha = keep * (skyMatch(t) ? 1 : 0.22) * (asleep && !on && !hov ? 0.62 : 1) * (SKY.dive && SKY.dive.id !== p.id ? 0.4 : 1);
      orbPlanet(c, p, px, py, Math.max(2.6, p.size * k * (hov || sel ? 1.25 : 1)), now);
      const pr = Math.max(2.6, p.size * k);
      if (on) { c.strokeStyle = 'rgba(236,232,225,.9)'; c.lineWidth = 1.2; c.beginPath(); c.arc(px, py, pr + 7, 0, Math.PI * 2); c.stroke(); }
      if (sel && !on) { c.strokeStyle = 'rgba(236,232,225,.95)'; c.lineWidth = 1.2; c.setLineDash([3, 3]); c.beginPath(); c.arc(px, py, pr + 7, 0, Math.PI * 2); c.stroke(); c.setLineDash([]); }
      else if (hov && !on) { c.strokeStyle = 'rgba(236,232,225,.55)'; c.lineWidth = 1; c.beginPath(); c.arc(px, py, pr + 7, 0, Math.PI * 2); c.stroke(); }
      c.globalAlpha = keep;
      if ((showNames && !dim) || on || hov || sel) labels.push({ t, x: px, y: py + pr + 16, strong: on || hov || sel, a: c.globalAlpha * (skyMatch(t) ? 1 : 0.3) });
    }
    c.globalAlpha = 1;
  }
  // tab names last, so no planet covers one, and never on top of each other
  const boxes = [];
  c.font = `11px ${MONO}`; c.textAlign = 'center';
  labels.sort((a, b) => (b.strong ? 1 : 0) - (a.strong ? 1 : 0));
  for (const L of labels) {
    c.font = `${L.strong ? '600 ' : ''}11px ${MONO}`; if (c.letterSpacing !== undefined) c.letterSpacing = '1px';
    const s = skyEll(c, String(L.t.title || prettyUrl(L.t.url)).toUpperCase(), 150), wdt = c.measureText(s).width / 2 + 4;
    if (!L.strong && boxes.some((o) => Math.abs(o[0] - L.x) < o[2] + wdt && Math.abs(o[1] - L.y) < 14)) continue;
    boxes.push([L.x, L.y, wdt]);
    c.globalAlpha = L.a; c.shadowColor = 'rgba(4,5,6,.95)'; c.shadowBlur = 6; c.fillStyle = L.strong ? '#FFF8EC' : 'rgba(236,232,225,.8)'; c.fillText(s, L.x, L.y); c.shadowBlur = 0;
  }
  if (c.letterSpacing !== undefined) c.letterSpacing = '0px';
  c.globalAlpha = 1;
  // a planet being dragged follows the pointer
  if (SKY.drag && SKY.drag.moved) {
    const p = SKY.starById.get(SKY.drag.id), t = tabById(SKY.drag.id);
    if (p) { orbPlanet(c, p, SKY.drag.mx, SKY.drag.my, Math.max(5, p.size * Math.max(1, z)), now); }
    const to = SKY.drag.over && SKY.drag.over !== SKY.drag.ws ? skyWs(SKY.drag.over) : null;
    c.textAlign = 'center'; c.font = `600 11px ${MONO}`; c.fillStyle = '#FFF8EC';
    c.fillText(skyEll(c, to ? (to.ess ? 'Add to Essentials' : `Move to ${to.name}`) : String((t && t.title) || ''), 230), SKY.drag.mx, SKY.drag.my + 30);
  }
  skyDrawWarp(c, w, h, now);
}
function orbPlanet(c, p, x, y, r, now) {
  const [light] = ORB_PAL[p.pal];
  orbGlow(c, x, y, r * 2.7, orbRgb(light), 0.14);
  if (p.ring) { c.strokeStyle = 'rgba(201,196,182,.42)'; c.lineWidth = Math.max(1, r * 0.2); c.beginPath(); c.ellipse(x, y, r * 1.95, r * 0.55, -0.3, Math.PI, Math.PI * 2); c.stroke(); }
  c.drawImage(orbTexture(p.pal), x - r, y - r, r * 2, r * 2);
  if (p.ring) { c.beginPath(); c.ellipse(x, y, r * 1.95, r * 0.55, -0.3, 0, Math.PI); c.stroke(); }
  if (p.moon) {
    const a = (skyMotion() ? now / 1000 : 0) * 0.9 + p.a0, d = r + 6;
    c.fillStyle = '#b8bec8'; c.beginPath(); c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, Math.max(1.4, r * 0.24), 0, Math.PI * 2); c.fill();
  }
}

/** Orbit's own buttons: orbit paths on or off, and pause. */
function orbitControls(ctl) {
  const paths = h('button', { class: 'orb-paths', title: 'Orbit paths', 'aria-label': 'Show orbit paths', 'aria-pressed': String(!(S.sky && S.sky.orbPaths === false)) }, '◉');
  paths.onclick = () => { S.sky.orbPaths = S.sky.orbPaths === false; paths.setAttribute('aria-pressed', String(S.sky.orbPaths !== false)); save(); skyKick(); };
  const pause = h('button', { class: 'orb-pause' });
  const sync = () => { const p = !!(S.sky && S.sky.orbPause); pause.textContent = p ? '▶' : 'Ⅱ'; pause.title = p ? 'Let the planets move' : 'Hold the planets still'; pause.setAttribute('aria-label', pause.title); };
  pause.onclick = () => { S.sky.orbPause = !S.sky.orbPause; save(); sync(); SKY.lastT = 0; skyKick(); };
  sync();
  if (!skyMotion()) pause.hidden = true; // (they stand still anyway)
  ctl.insertBefore(pause, ctl.querySelector('.q'));
  ctl.insertBefore(paths, pause);
}
