'use strict';
// (1.9.22) Orbit (src/orbit.js): the Spaces overview's third view. Every Space a solar system, every tab a planet.
const fs = require('fs');
const path = require('path');

module.exports = async (t) => {
  const shots = process.env.OTO_ORBIT_SHOTS;
  const shot = async (name) => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); fs.writeFileSync(path.join(shots, `${name}.png`), (await t.ui.capturePage()).toPNG()); };
  const J = async (code) => JSON.parse(await t.js(`JSON.stringify((() => { ${code} })())`));
  const mouse = async (type, x, y) => t.ui.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
  const screenOf = (expr) => J(`const p = ${expr}; if (!p) return null; const [x, y] = skyToScreen(p.x, p.y); const r = SKY.canvas.getBoundingClientRect(); return [x + r.left, y + r.top];`);

  await t.open('http://news.site/', 1200); await t.open('http://fine.site/', 1200); await t.open('http://nav.site/', 1200);
  await t.js("v1NewSpaceFrom({ name: 'Music', emoji: '', colors: ['#D6A276', '#8b5cf6'] }), 1"); await t.sleep(500);
  await t.open('http://open.site/', 1200); await t.open('http://quiet.site/', 1200);
  const music = await J("return S.activeWs;");
  const home = await J("return S.workspaces.find((w) => w.id !== S.activeWs).id;");

  // the switch has Orbit, and it opens
  await t.js("(S.settings.overviewView = 'orbit', v1Overview(), 1)"); await t.sleep(1200);
  let a = await J("return { btns: [...document.querySelectorAll('.v1-ovsw .b')].map((b) => b.textContent), on: (document.querySelector('.v1-ovsw .b.on') || {}).textContent, mode: SKY.mode, systems: SKY.orb.systems.map((s) => s.ws), planets: SKY.starById.size, tabs: S.tabs.filter((x) => !x.essential).length + S.tabs.filter((x) => x.essential).length, meta: document.querySelector('.orb-meta b').textContent };");
  t.check('the overview switch reads Grid · Sky · Orbit · Galaxy, and Orbit opens', a.btns.join() === 'Grid,Sky,Orbit,Galaxy' && a.on === 'Orbit' && a.mode === 'orbit', JSON.stringify(a));
  t.check('every Space is a solar system, the one you are in first (in the middle)', a.systems[0] === music && a.systems.includes(home), JSON.stringify(a));
  t.check('every tab is a planet', a.planets === a.tabs && a.planets >= 5, JSON.stringify(a));
  t.check('the label top-left says what you are looking at', /Orbital sky/i.test(a.meta), JSON.stringify(a));
  await shot('1-all');

  // planets move (unless motion is reduced)
  const p0 = await J("const p = [...SKY.starById.values()][0]; return [p.x, p.y, SKY.otime];");
  await t.sleep(700);
  const p1 = await J("const p = [...SKY.starById.values()][0]; return [p.x, p.y, SKY.otime];");
  t.check('the planets go round their suns', Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 0.5 && p1[2] > p0[2], JSON.stringify({ p0, p1 }));

  // a click on a sun flies into that system
  const sunHome = await screenOf(`SKY.orb.systems.find((s) => s.ws === ${JSON.stringify(home)})`);
  await mouse('mouseMove', sunHome[0], sunHome[1]); await t.sleep(100);
  await mouse('mouseDown', sunHome[0], sunHome[1]); await mouse('mouseUp', sunHome[0], sunHome[1]); await t.sleep(900);
  a = await J("return { focus: SKY.ofocus, meta: document.querySelector('.orb-meta').textContent, back: !document.querySelector('.orb-back').hidden, z: SKY.cam.z };");
  t.check('a click on a sun flies into that solar system, with its name and a way back', a.focus === home && /Solar system/i.test(a.meta) && a.back && a.z > 0.9, JSON.stringify(a));
  await shot('2-system');

  // Esc goes back out to all systems (and only then closes the overview)
  await t.js("document.querySelector('#v1Ov .sky-canvas').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 1"); await t.sleep(700);
  a = await J("return { focus: SKY.ofocus, open: !!document.getElementById('v1Ov') };");
  t.check('Esc inside a system goes back out to all of them, and leaves the overview open', a.focus === null && a.open, JSON.stringify(a));

  // dragging a planet onto another sun moves the tab to that Space
  const mover = await J(`return S.tabs.find((x) => !x.essential && x.ws === ${JSON.stringify(home)} && /nav\\.site/.test(x.url)).id;`);
  await t.js("(S.sky.orbPause = true, 1)"); await t.sleep(100);
  const from = await screenOf(`SKY.starById.get(${JSON.stringify(mover)})`);
  const to = await screenOf(`SKY.orb.systems.find((s) => s.ws === ${JSON.stringify(music)})`);
  await mouse('mouseMove', from[0], from[1]); await mouse('mouseDown', from[0], from[1]);
  for (let i = 1; i <= 10; i++) { await mouse('mouseMove', from[0] + (to[0] - from[0]) * i / 10, from[1] + (to[1] - from[1]) * i / 10); await t.sleep(30); }
  await t.sleep(150);
  a = await J("return { over: SKY.drag && SKY.drag.over };");
  await mouse('mouseUp', to[0], to[1]); await t.sleep(400);
  const moved = await J(`return { ws: S.tabs.find((x) => x.id === ${JSON.stringify(mover)}).ws, planetIn: SKY.starById.get(${JSON.stringify(mover)}).ws };`);
  t.check('a planet dragged onto another sun moves its tab to that Space', a.over === music && moved.ws === music && moved.planetIn === music, JSON.stringify({ a, moved }));

  // search dims the others; Enter / a click on a planet opens its tab
  await t.js("(() => { const i = document.querySelector('#v1Ov input'); i.value = 'quiet'; i.dispatchEvent(new Event('input')); })(), 1"); await t.sleep(500);
  a = await J("const t = tabById(SKY.sel); return { sel: t && t.url };");
  t.check('search finds the planet', /quiet\.site/.test(a.sel || ''), JSON.stringify(a));
  await t.js("(() => { const i = document.querySelector('#v1Ov input'); i.value = ''; i.dispatchEvent(new Event('input')); })(), 1"); await t.sleep(300);
  const target = await J(`return S.tabs.find((x) => /news\\.site/.test(x.url)).id;`);
  await t.js(`(SKY.cam.z = 1.4, Object.assign(SKY.cam, { x: SKY.starById.get(${JSON.stringify(target)}).x, y: SKY.starById.get(${JSON.stringify(target)}).y }), skyDraw(), 1)`); await t.sleep(200);
  const tp = await screenOf(`SKY.starById.get(${JSON.stringify(target)})`);
  await mouse('mouseMove', tp[0], tp[1]); await t.sleep(450);
  a = await J("return { hover: SKY.hover };");
  t.check('pointing at a planet holds it still and picks it', a.hover === target, JSON.stringify(a));
  a = await J("const c = document.querySelector('#v1Ov .sky-card'); return { card: !!c, id: c && c.dataset.id, meta: c && c.querySelector('.meta').textContent };");
  t.check('…and shows its preview window, with its Space and orbit', a.card && a.id === target && /ORBIT \d/.test(a.meta), JSON.stringify(a));
  await mouse('mouseDown', tp[0], tp[1]); await mouse('mouseUp', tp[0], tp[1]); await t.sleep(2600);
  a = await J("return { open: !!document.getElementById('v1Ov'), act: (activeTab() || {}).id };");
  t.check('a click on a planet opens its tab (and closes the overview)', !a.open && a.act === target, JSON.stringify(a));

  // with reduce motion the planets stand still; the choice of view is remembered
  await t.js("(S.settings.reduceMotion = true, S.sky.orbPause = false, v1Overview(), 1)"); await t.sleep(900);
  const q0 = await J("return SKY.otime;"); await t.sleep(500); const q1 = await J("return SKY.otime;");
  a = await J("return { mode: SKY.mode, pauseHidden: document.querySelector('.orb-pause').hidden };");
  t.check('with reduce motion the planets stand still (and there is no pause button)', q0 === q1 && a.pauseHidden, JSON.stringify({ q0, q1, a }));
  t.check('Orbit is remembered as your view', a.mode === 'orbit', JSON.stringify(a));
  await t.js("(S.settings.reduceMotion = false, v1CloseOverview(), 1)");
};
