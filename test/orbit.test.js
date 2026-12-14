'use strict';
// (1.9.22) Orbit view: each Space a solar system, each tab a planet (src/orbit.js)
const test = require('node:test');
const assert = require('node:assert');
const { orbitLayout, ORB } = require('../src/orbit.js');

const tab = (id, ws, extra = {}) => ({ id, ws, host: `${id}.example`, lastActive: 0, ...extra });

test('every Space is a system, the one you are in sits in the middle and is the biggest; Essentials only when it has tabs', () => {
  const L = orbitLayout([tab('a', 'home'), tab('b', 'work')], [{ id: 'home' }, { id: 'work' }, { id: 'empty' }, { id: '__essentials' }]);
  assert.deepStrictEqual(L.systems.map((s) => s.ws), ['home', 'work', 'empty']);
  assert.deepStrictEqual([L.systems[0].x, L.systems[0].y], [0, 0]);
  assert.ok(L.systems.every((s, i) => i === 0 || s.s < L.systems[0].s));
  const E = orbitLayout([tab('a', 'home'), tab('e', null, { essential: true })], [{ id: 'home' }, { id: '__essentials' }]);
  assert.deepStrictEqual(E.systems.map((s) => s.ws), ['home', '__essentials']);
  assert.strictEqual(E.systems[1].planets[0].id, 'e');
});

test('every tab is a planet of its own Space: the tab you are on, then the most recent, orbit closest', () => {
  const L = orbitLayout([tab('old', 'h', { lastActive: 1 }), tab('new', 'h', { lastActive: 9 }), tab('now', 'h', { lastActive: 2, active: true })], [{ id: 'h' }]);
  assert.deepStrictEqual(L.systems[0].planets.map((p) => p.id), ['now', 'new', 'old']);
  const r = L.systems[0].planets.map((p) => p.r);
  assert.ok(r[0] < r[1] && r[1] < r[2]);
});

test('many tabs share the outer orbits (at most seven), spread round them', () => {
  const tabs = Array.from({ length: 20 }, (_, i) => tab(`t${i}`, 'h', { lastActive: 100 - i }));
  const L = orbitLayout(tabs, [{ id: 'h' }]);
  const orbits = new Set(L.systems[0].planets.map((p) => p.o));
  assert.strictEqual(orbits.size, ORB.ORBITS);
  assert.strictEqual(L.systems[0].planets.length, 20);
});

test('pinned tabs wear a ring, tabs playing sound have a moon, and a site always gets the same look', () => {
  const L = orbitLayout([tab('p', 'h', { pinned: true }), tab('s', 'h', { audible: true }), tab('x', 'h', { host: 'same.site' }), tab('y', 'h', { host: 'same.site' })], [{ id: 'h' }]);
  const by = Object.fromEntries(L.systems[0].planets.map((p) => [p.id, p]));
  assert.ok(by.p.ring && !by.p.moon);
  assert.ok(by.s.moon && !by.s.ring);
  assert.strictEqual(by.x.pal, by.y.pal);
});

test('the layout is the same every time for the same tabs (planets keep their places)', () => {
  const tabs = [tab('a', 'h'), tab('b', 'h'), tab('c', 'w')];
  assert.deepStrictEqual(orbitLayout(tabs, [{ id: 'h' }, { id: 'w' }]), orbitLayout(tabs, [{ id: 'h' }, { id: 'w' }]));
});
