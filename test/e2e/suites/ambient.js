'use strict';
// YouTube ambient light (src/yt-ambient.js): the glow appears behind a playing video, follows its colours, obeys every
// setting, follows the picture in theatre mode, stays away where it should, and goes away cleanly when switched off.
// Runs Oto's own ambient code (taken from Oto's window) in a stand-in watch page; the real youtube.com can't be
// reached from the test machine. The settings panel on Oto's YouTube page is checked too.
module.exports = async (t) => {
  await t.open('http://yt.site/watch', 4000);
  const src = await t.js('otoYtAmbient.toString()');
  const run = (opts) => t.page(`(${src})(${JSON.stringify(opts)})`);
  // what the page looks like right now: the glow layer, its picture, YouTube's own background
  const look = () => t.page(`(() => {
    const L = document.getElementById('oto-ambient'), I = window.__otoAmbient && window.__otoAmbient.info ? window.__otoAmbient.info() : {}, c = L && L.querySelector('canvas'), box = L && L.querySelector('.oa-wrap'), mid = L && L.querySelector('.oa-mid'), app = document.querySelector('ytd-app');
    const rect = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
    const px = I.px || null; // the frame the light is made from
    return { on: !!L && L.classList.contains('on'), attr: document.documentElement.hasAttribute('oto-ambient'), opacity: L ? getComputedStyle(L).opacity : null,
      layer: L ? rect(L) : null, canvas: box ? rect(box) : null, blur: I.blur || null, copies: I.copies || 0,  video: rect(document.querySelector('video')),
      appBg: getComputedStyle(app).backgroundColor, appPos: getComputedStyle(app).position, appZ: getComputedStyle(app).zIndex, layerZ: L ? getComputedStyle(L).zIndex : null, cinematics: getComputedStyle(document.getElementById('cinematics')).display, px, noApi: typeof window.oto === 'undefined' && typeof require === 'undefined' };
  })()`);
  const near = (px, rgb) => Array.isArray(px) && px.every((v, i) => Math.abs(v - rgb[i]) < 40);
  const wait = (ms) => t.sleep(ms);

  t.check('installs once in the page and reports it', (await run({})) === 'installed' && (await run({})) === 'updated');
  await wait(1200);
  let a = await look();
  t.check('a glow appears behind the playing video, and YouTube\'s own background lets it through', a.on && a.attr && a.appBg === 'rgba(0, 0, 0, 0)' && a.cinematics === 'none', JSON.stringify(a));
  t.check('…placed on the picture and reaching past it on every side', JSON.stringify(a.layer) === JSON.stringify(a.video) && a.canvas[0] < a.layer[0] && a.canvas[1] < a.layer[1] && a.canvas[2] > a.layer[2] && a.canvas[3] > a.layer[3], `layer ${a.layer} video ${a.video} glow ${a.canvas}`);
  t.check('the light is the picture drawn several times, each copy bigger (spread 100%, edge 12%: 8 bigger copies + 2 under the picture), reaching equally far on every side', a.copies === 11 && Math.abs((a.canvas[1] + a.canvas[3]) - (a.layer[1] + a.layer[3]) - 307) <= 2, `copies ${a.copies}, reach below ${(a.canvas[1] + a.canvas[3]) - (a.layer[1] + a.layer[3])} (expected 307: half of 12% x 8 of the width 640; the left side stops at the page edge)`);
  t.check('…in the video\'s colour (red)', near(a.px, [224, 32, 74]), String(a.px));
  // 1.6.6: the glow lies under the page; YouTube's own layout isn't changed (moving its app element up a layer made
  // YouTube put hover previews too low on the watch page)
  t.check("YouTube's layout is left as it is: its app element isn't moved or put on another layer", a.appPos === 'static' && a.appZ === 'auto' && a.layerZ === '-1', `app ${a.appPos}/${a.appZ}, glow ${a.layerZ}`);
  {
    const { webContents } = require('electron');
    const tabWc = webContents.fromId(await t.js('V.get(activeTab().id).wv.getWebContentsId()'));
    const g = JSON.parse(await t.page(`JSON.stringify((() => { const r = document.querySelector('video').getBoundingClientRect(); return [Math.round(r.right + 20), Math.round(r.top + r.height / 2)]; })())`));
    const img = await tabWc.capturePage({ x: g[0], y: g[1], width: 1, height: 1 });
    const bm = img.toBitmap(); const rgb = [bm[2], bm[1], bm[0]]; // BGRA
    t.check('…and the glow still shows on screen next to the video, under the page (not the plain dark background)', rgb[0] > 40 && rgb[0] > rgb[1] + 15, String(rgb));
  }
  await t.page('window.__paint("#20c040")'); await wait(700);
  a = await look();
  t.check('it follows the picture: the video turns green, so does the glow', near(a.px, [32, 192, 64]), String(a.px));
  t.check('the page gets no Oto API and no Node.js from it', a.noApi === true);
  // (1.9.9) with a narrow window YouTube puts the related videos under the player, in boxes with their own dark
  // background: the light (even at a big spread) stopped there. While the glow is on they let it through.
  a = await t.page("getComputedStyle(document.getElementById('rel')).backgroundColor");
  t.check('the related videos under the player let the light through (narrow windows)', a === 'rgba(0, 0, 0, 0)', a);

  await run({ strength: 40, blur: 0, spread: 0, fade: 0 }); await wait(200);
  a = await look();
  t.check('settings apply at once: brightness 40%, blur 0, spread 0 (glow exactly on the picture)', a.opacity === '0.4' && /blur\(0px\)/.test(a.blur) && JSON.stringify(a.canvas) === JSON.stringify(a.layer), `opacity ${a.opacity} ${a.blur} glow ${a.canvas} layer ${a.layer}`);
  // little blur with the glow spread out: still one soft glow (each copy's edge used to show as a hard frame), and
  // the copies have the player's rounded corners (square ones peeked out past the picture's corners)
  await t.page("(() => { const v = document.querySelector('video'); v.style.borderRadius = '12px'; })(), 1");
  await run({ spread: 100, blur: 3 }); await wait(250);
  a = await look();
  const low = JSON.parse(await t.page("JSON.stringify((() => { const I = window.__otoAmbient.info(); return { blur: I.blur, radius: Array.from({ length: I.copies }, () => I.radius + 'px') }; })())"));
  const lowPx = +((low.blur.match(/blur\(([\d.]+)px\)/) || [])[1] || 0);
  t.check('little blur still melts the copies into one glow, and they have the player’s round corners', lowPx >= 0.34 * 0.12 * a.video[2] / 2 - 1 && low.radius.every((x) => x === '12px'), `${low.blur} video ${a.video[2]} ${low.radius.join(',')}`);
  await run({ spread: 400, blur: 100 }); await wait(200);
  a = await look();
  const pageW = await t.page('document.documentElement.clientWidth');
  const ctxMode = await t.page(`JSON.stringify(document.querySelector('#oto-ambient canvas').getContext('2d').getContextAttributes())`);
  t.check('spread 400% reaches far past the picture but stays inside the page (no hard line at the window edge), blur 100% is the softest', a.canvas[0] >= 0 && a.canvas[0] + a.canvas[2] <= pageW && a.canvas[1] >= 0 && a.canvas[3] > a.layer[3] * 1.6 && /blur\(90px\)/.test(a.blur), `glow ${a.canvas} layer ${a.layer} page width ${pageW} ${a.blur}`);
  // (1.9.16) above 100% the same copies are set further apart: more copies the same distance apart looked exactly like 100%
  // beside the picture (each spot shows the nearest copy), so 400% only reached past the window
  const st400 = JSON.parse(await t.page('JSON.stringify(window.__otoAmbient.info())'));
  await run({ spread: 100 }); await wait(200);
  const st100 = JSON.parse(await t.page('JSON.stringify(window.__otoAmbient.info())'));
  await run({ spread: 400 }); await wait(200);
  t.check('spread above 100% spreads the picture’s colours further out: the same 8 copies, 4x further apart at 400%', st100.copies === 11 && st400.copies === 11 && st100.step === 0.12 && st400.step === 0.48, `100%: ${st100.copies} copies step ${st100.step}; 400%: ${st400.copies} copies step ${st400.step}`);
  t.check('the glow canvas is an ordinary one (a low-latency canvas can skip the blur on Windows and show stripes)', JSON.parse(ctxMode).desynchronized === false, ctxMode);

  // YouTube's top bar lets the light through (its frosted glass would blur the colours into grey)
  const head = async () => JSON.parse(await t.page(`JSON.stringify({ glass: getComputedStyle(document.getElementById('frosted-glass')).backdropFilter, bg: getComputedStyle(document.querySelector('ytd-masthead #background')).opacity, shade: getComputedStyle(document.getElementById('masthead-container')).backgroundImage.slice(0, 15) })`));
  const h1 = await head();
  await run({ fade: 0, header: false }); await wait(300);
  const h2 = await head();
  t.check('YouTube\'s top bar lets the light through (no frosted grey), with a soft shade for its buttons; "Top bar lets the light through" off brings YouTube\'s own back', h1.glass === 'none' && h1.bg === '0' && /gradient/.test(h1.shade) && h2.glass !== 'none' && h2.bg === '1', `${JSON.stringify(h1)} → ${JSON.stringify(h2)}`);
  await run({ fade: 0 });

  // theatre mode: the player gets wider than the picture; the glow stays on the picture
  await run({ fade: 0 });
  await t.page('document.querySelector("ytd-watch-flexy").setAttribute("theater", "")'); await wait(1000);
  a = await look();
  t.check('theatre mode: the glow follows the picture, not the wider player', a.on && Math.abs(a.layer[2] - 640) <= 1 && Math.abs(a.layer[0] - 180) <= 1 && a.layer[1] === a.video[1], `layer ${a.layer}`);
  await run({ fade: 0, layouts: 'normal' }); await wait(900);
  t.check('"Normal" only: no glow in theatre mode', !(await look()).on);
  await t.page('document.querySelector("ytd-watch-flexy").removeAttribute("theater")'); await wait(900);
  t.check('…and back in the normal player it returns', (await look()).on);
  await run({ fade: 0, layouts: 'theater' }); await wait(900);
  t.check('"Theatre" only: no glow in the normal player', !(await look()).on);
  // (1.9.9) fullscreen (simulated: the theatre player, wider than the video, standing in for the screen): the glow
  // fills the space around the video inside the player; not with "Normal" only
  const fsLook = async () => JSON.parse(await t.page(`JSON.stringify((() => { const b = document.querySelector('.oto-amb-bars'), p = document.getElementById('movie_player').getBoundingClientRect(); if (!b) return null; const r = b.getBoundingClientRect(), c = b.querySelector('canvas').getContext('2d'); return { op: +getComputedStyle(b).opacity, cover: Math.abs(r.width - p.width) < 2 && Math.abs(r.left - p.left) < 2, side: c.getImageData(3, 54, 1, 1).data[3], mid: c.getImageData(96, 54, 1, 1).data[3] }; })())`));
  await run({ fade: 0, layouts: 'fullscreen' });
  await t.page('document.querySelector("ytd-watch-flexy").setAttribute("theater", ""); Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => document.getElementById("movie_player") }); document.dispatchEvent(new Event("fullscreenchange"))'); await wait(1200);
  const fsOn = await fsLook();
  await run({ fade: 0, layouts: 'normal' }); await wait(900);
  const fsOff = await fsLook();
  await t.page('delete document.fullscreenElement; document.querySelector("ytd-watch-flexy").removeAttribute("theater"); document.dispatchEvent(new Event("fullscreenchange"))'); await wait(600);
  t.check('Player sizes "Fullscreen": the glow fills the screen around the video (never over the picture); with "Normal" only, none in fullscreen', fsOn && Math.abs(fsOn.op - 0.85) < 0.02 && fsOn.cover && fsOn.side === 255 && fsOn.mid === 0 && fsOff && fsOff.op === 0, JSON.stringify({ fsOn, fsOff }));

  await run({ fade: 0 });
  await t.page('document.documentElement.removeAttribute("dark")'); await wait(900);
  t.check('YouTube\'s light theme: no glow unless asked for', !(await look()).on);
  await run({ fade: 0, light: true }); await wait(900);
  t.check('…with "Dark & light" it shows there too', (await look()).on);
  await t.page('document.documentElement.setAttribute("dark", "")');

  await run({ on: false }); await wait(150);
  t.check('switching off fades the glow out before YouTube\'s background returns', (await look()).attr === true);
  await wait(800);
  a = await look();
  t.check('switched off: the glow goes, and YouTube looks exactly as before (its background and its own glow are back)', !a.on && !a.attr && a.appBg === 'rgb(15, 15, 15)' && a.cinematics !== 'none', JSON.stringify(a));
  await run({ fade: 0 }); await wait(900);
  t.check('…and switched on again it comes back', (await look()).on);

  // the settings under MORE SETTINGS
  await run({ fade: 0 }); await wait(300);
  await t.page('window.__paint("#e0204a"); window.__bars(true)'); await wait(3200);
  a = await look();
  t.check('black bars inside the picture are left out: the glow starts where the picture starts, in its colour', Math.abs(a.layer[3] - 240) <= 8 && Math.abs(a.layer[1] - (a.video[1] + 60)) <= 4 && near(a.px, [224, 32, 74]), `layer ${a.layer} video ${a.video} colour ${a.px}`);
  // (1.9.11) a small logo in a bar (a channel's watermark) doesn't make it count as picture
  await run({ fade: 0, bars: false }); await wait(400); await run({ fade: 0, bars: true }); await t.page('window.__bars(true, true)'); await wait(3200);
  a = await look();
  t.check('…even with a small logo in one of the bars (a channel watermark)', Math.abs(a.layer[3] - 240) <= 8 && Math.abs(a.layer[1] - (a.video[1] + 60)) <= 4, `layer ${a.layer} video ${a.video}`);
  await t.page('window.__bars(true)');
  // (1.9.9) the button's rays shine while the glow is on (still with reduced motion, as on the Windows test machine)
  a = JSON.parse(await t.page(`JSON.stringify((() => { const b = document.querySelector('.oto-amb-btn'), r = b && b.querySelector('.ray'); return { pressed: b && b.getAttribute('aria-pressed'), anim: r && getComputedStyle(r).animationName, still: matchMedia('(prefers-reduced-motion: reduce)').matches }; })())`));
  t.check('the ambient light button’s rays shine while the glow is on', a.pressed === 'true' && (a.still ? a.anim === 'none' : a.anim === 'oab-shine'), JSON.stringify(a));
  // (1.9.15) Black bars are always filled: cut off the video so the light behind the player shows there. Something
  // over one bar for a while (a title) doesn't drop them; bars that really go are let go within half a second or so,
  // new ones found as quickly; bars that slide in or out are followed as they move.
  const barsLook = async () => JSON.parse(await t.page(`JSON.stringify((() => { const v = document.querySelector('video.html5-main-video'); return { clear: document.documentElement.hasAttribute('oto-bars-clear'), clip: getComputedStyle(v).clipPath, t: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--oab-t')) || 0, player: getComputedStyle(document.getElementById('movie_player')).backgroundColor }; })())`));
  await run({ fade: 0 }); await wait(1500);
  const bf = await barsLook();
  t.check('black bars are filled: cut off the video (60 px top and bottom here), the player see-through so the light shows', bf.clear && Math.abs(bf.t - 60) <= 1 && /inset\(/.test(bf.clip) && bf.player === 'rgba(0, 0, 0, 0)', JSON.stringify(bf));
  // (1.9.16) Black bars (a slider in the panel on the player): Middle darkens the bars by half over the light, Off leaves
  // them black (1.9.18: with the light still spreading out past them, laid around the whole video)
  const above = async () => Number(await t.page(`(() => { const c = document.querySelector('#oto-ambient .oa-out'), w = document.querySelector('#oto-ambient .oa-wrap').getBoundingClientRect(), v = document.querySelector('video.html5-main-video').getBoundingClientRect(); const x = Math.round((v.left + v.width / 2 - w.left) / w.width * c.width), y = Math.round((v.top - 24 - w.top) / w.height * c.height); return y < 0 ? -1 : c.getContext('2d').getImageData(x, y, 1, 1).data[3]; })()`));
  const barCanvas = async () => JSON.parse(await t.page(`JSON.stringify((() => { const b = document.querySelector('.oto-amb-bars'); if (!b) return null; const g = b.querySelector('canvas').getContext('2d'); return { op: +getComputedStyle(b).opacity, bar: g.getImageData(96, 4, 1, 1).data[3], pic: g.getImageData(96, 54, 1, 1).data[3] }; })())`));
  const fillAbove = await above();
  await run({ fade: 0, barsFill: 50 }); await wait(500);
  const mid = await barCanvas(), midClear = (await barsLook()).clear;
  await run({ fade: 0, barsFill: 0 }); await wait(500);
  const off = await barsLook(), offAbove = await above(), offLook = await look(); const offInfo = JSON.parse(await t.page('JSON.stringify(window.__otoAmbient.info())'));
  await run({ fade: 0, barsFill: 100 }); await wait(500);
  t.check('Black bars: Fill (normal) lights the bars, Middle darkens them by half over the light, Off keeps them black, with the light made from the whole video, bars and all', fillAbove > 60 && midClear && mid && mid.op === 1 && Math.abs(mid.bar - 128) <= 3 && mid.pic === 0 && !off.clear && offAbove > 60 && offInfo.copies === 11 && JSON.stringify(offLook.layer) === JSON.stringify(offLook.video), JSON.stringify({ fillAbove, mid, midClear, off, offAbove, copies: offInfo.copies, layer: offLook.layer, video: offLook.video }));
  // (1.9.16) a new video (or an ad) in the same <video>: the bars start over; no light over YouTube's end screen, over a
  // video that hasn't started (its thumbnail covering it), in picture-in-picture, or for a 360° video
  await t.page("document.querySelector('video.html5-main-video').dispatchEvent(new Event('loadstart'))"); await wait(60);
  const reset = await barsLook(); await wait(1200);
  const refound = await barsLook();
  const states = [];
  for (const [set, unset] of [
    ["document.getElementById('movie_player').classList.add('ended-mode')", "document.getElementById('movie_player').classList.remove('ended-mode')"],
    ["(() => { const p = document.getElementById('movie_player'); p.classList.add('unstarted-mode'); const th = document.createElement('div'); th.className = 'ytp-cued-thumbnail-overlay'; th.id = 'oto-th'; p.appendChild(th); })()", "(() => { document.getElementById('movie_player').classList.remove('unstarted-mode'); document.getElementById('oto-th').remove(); })()"],
    ["Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, get: () => document.querySelector('video.html5-main-video') }); document.querySelector('video.html5-main-video').dispatchEvent(new Event('enterpictureinpicture'))", "delete document.pictureInPictureElement; document.querySelector('video.html5-main-video').dispatchEvent(new Event('leavepictureinpicture'))"],
    ["document.getElementById('movie_player').classList.add('ytp-webgl-spherical')", "document.getElementById('movie_player').classList.remove('ytp-webgl-spherical')"],
  ]) { await t.page(set); await wait(900); states.push((await look()).on); await t.page(unset); await wait(900); states.push((await look()).on); }
  t.check('a new video starts the bars over (found again within a second); no light over the end screen, an unstarted video’s thumbnail, picture-in-picture or a 360° video', !reset.clear && refound.clear && states.join() === 'false,true,false,true,false,true,false,true', JSON.stringify({ reset: reset.clear, refound: refound.clear, states }));
  await t.page('window.__coverTop(true)'); await wait(1500);
  const covered = await barsLook();
  await t.page('window.__coverTop(false)');
  await t.page('window.__bars(false)'); await wait(1200);
  const dropped = (await look()).layer[3];
  await t.page('window.__bars(true)'); const t0 = Date.now(); let found = 0;
  while (Date.now() - t0 < 3000) { await wait(100); if (Math.abs((await look()).layer[3] - 240) <= 8) { found = Date.now() - t0; break; } }
  t.check('…a picture over one bar for a while doesn’t drop them; bars that go are let go, new ones found, within about a second', covered.clear && Math.abs(covered.t - 60) <= 1 && dropped === 360 && found > 0 && found <= 1300, JSON.stringify({ covered, dropped, found }));
  // bars sliding away over 1.5 s (as in a scene of the NETTA video): the cut follows them
  await wait(800);
  await t.page('window.__barsAnim(30, 0, 1500)'); const errs = []; const t1 = Date.now();
  while (Date.now() - t1 < 1500) { await wait(120); const st = await barsLook(); const real = Number(await t.page('window.__barsNow()')) * 2; errs.push(Math.round(Math.abs((st.clear ? st.t : 0) - real))); }
  await wait(900);
  const after = await barsLook();
  const worst = Math.max(...errs.slice(3));
  t.check('bars that slide away are followed as they move (the cut stays within a few pixels of them), then gone', worst <= 26 && !after.clear, JSON.stringify({ errs, after }));
  await t.page('window.__barsAnim(30, 30, 1)');
  // (1.9.17) a fast slide (half a second) is followed smoothly on screen: the cut glides, no big steps (it used to step
  // from look to look and snap off the last ~25 px at once when the bars were gone)
  await wait(1500);
  const glide = JSON.parse(await t.page(`new Promise((res) => { const v = document.querySelector('video.html5-main-video'), out = []; const t0 = performance.now(); window.__barsAnim(30, 0, 500);
    const tick = () => { const m = /inset\\(([\\d.]+)px/.exec(getComputedStyle(v).clipPath); out.push(m ? +m[1] : 0); if (performance.now() - t0 < 1300) requestAnimationFrame(tick); else res(JSON.stringify(out)); }; tick(); })`));
  let gStep = 0; for (let i = 1; i < glide.length; i++) gStep = Math.max(gStep, Math.abs(glide[i] - glide[i - 1]));
  t.check('a fast slide is followed smoothly: the cut glides frame by frame, then lets go', gStep <= 12 && glide[0] > 50 && glide[glide.length - 1] === 0, `biggest step ${gStep.toFixed(1)}px over ${glide.length} frames`);
  await t.page('window.__barsAnim(30, 30, 1)');
  // (1.9.16) side bars sliding in (a video that animates its bars left and right): followed as they move
  await t.page('window.__bars(false)'); await wait(1500);
  const sideNow = async () => Number(await t.page(`parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--oab-l')) || 0`));
  await t.page('window.__pillarAnim(0, 40, 1500)'); const errs2 = []; const t2 = Date.now();
  while (Date.now() - t2 < 1500) { await wait(120); const real = Number(await t.page('window.__pillarNow()')) * 2; const on = await t.page("document.documentElement.hasAttribute('oto-bars-clear')"); errs2.push(Math.round(Math.abs((on ? await sideNow() : 0) - real))); }
  await wait(900);
  const side = await sideNow();
  await t.page('window.__pillarAnim(0, 0, 1)'); await wait(1200); await t.page('window.__bars(true)');
  t.check('side bars that slide in are followed as they move, then held at their size', Math.max(...errs2.slice(4)) <= 26 && Math.abs(side - 80) <= 2, JSON.stringify({ errs2, side }));
  // (1.9.18) each bar on its own: bars that move up together (the top one shrinks while the bottom one grows), and a
  // single bar rising from the bottom, are followed as they move (the two ends used to have to match, so these waited)
  const edges = async () => JSON.parse(await t.page(`JSON.stringify((() => { const s = getComputedStyle(document.documentElement), on = document.documentElement.hasAttribute('oto-bars-clear'); return on ? ['t', 'b'].map((k) => parseFloat(s.getPropertyValue('--oab-' + k)) || 0) : [0, 0]; })())`));
  const follow = async (from, to, ms) => {
    await t.page(`window.__asymAnim(${JSON.stringify(from)}, ${JSON.stringify(from)}, 1)`); await wait(1500);
    await t.page(`window.__asymAnim(${JSON.stringify(from)}, ${JSON.stringify(to)}, ${ms})`); const errs = [], t0 = Date.now();
    while (Date.now() - t0 < ms) { await wait(110); const e = await edges(); const real = JSON.parse(await t.page('JSON.stringify(window.__asymNow())')).map((v) => v * 2); errs.push(Math.round(Math.max(Math.abs(e[0] - real[0]), Math.abs(e[1] - real[1])))); }
    await wait(900); return { errs, end: await edges() };
  };
  const up = await follow([40, 10], [10, 40], 1500), rise = await follow([0, 0], [0, 40], 1500);
  await t.page('window.__asymAnim(null)'); await t.page('window.__bars(true)'); await wait(1200);
  t.check('bars moving up together are followed as they move (top shrinks, bottom grows)', Math.max(...up.errs.slice(3)) <= 26 && Math.abs(up.end[0] - 20) <= 2 && Math.abs(up.end[1] - 80) <= 2, JSON.stringify(up));
  t.check('a single bar rising from the bottom is followed as it moves', Math.max(...rise.errs.slice(4)) <= 26 && rise.end[0] === 0 && Math.abs(rise.end[1] - 80) <= 2, JSON.stringify(rise));
  // (1.9.14) a dark scene makes the sides look like bars; when it brightens, those go again even though the real bars'
  // edge wobbles by a point between looks (it used to have to read exactly the same five times: it could stay for good)
  await t.page('window.__paint("#101010")'); await wait(1600);
  const darkW = (await look()).layer[2];
  await t.page('window.__paint("#e0204a"); window.__jitter(true)'); await wait(4200);
  const back = (await look()).layer;
  await t.page('window.__jitter(false)');
  t.check('(1.9.16) a dark scene’s dark sides aren’t taken for bars, and with a bright scene and a wobbling bar edge the light keeps the whole picture width', Math.abs(darkW - 640) <= 4 && Math.abs(back[2] - 640) <= 4 && back[3] > 200 && back[3] < 270, JSON.stringify({ darkW, back }));
  await t.page('window.__bars(false)');
  await run({ fade: 0, edge: 60, text: 50, boxes: 0, thumbs: 50, res: 'high', brightness: 120, colors: 50 }); await wait(400);
  const pageLook = JSON.parse(await t.page(`JSON.stringify({ edge: getComputedStyle(document.getElementById('oto-ambient'), '::after').boxShadow, text: getComputedStyle(document.querySelector('ytd-watch-flexy')).textShadow, chip: getComputedStyle(document.documentElement).getPropertyValue('--yt-spec-badge-chip-background').trim(), detail: window.__otoAmbient.info().detail, filter: window.__otoAmbient.info().blur, x: getComputedStyle(document.querySelector('#oto-ambient .oa-mid')).filter })`));
  t.check('video edge shadow, text shadows, see-through boxes, glow detail, brightness and colours all apply', /54px/.test(pageLook.edge) && pageLook.text !== 'none' && /rgba\(255,\s*255,\s*255,\s*0(\.0+)?\)/.test(pageLook.chip) && pageLook.detail === 512 && /saturate\(0\.5\) brightness\(1\.2\)/.test(pageLook.filter), JSON.stringify(pageLook));
  await run({ fade: 0, immersive: true });
  await t.page('document.querySelector("ytd-watch-flexy").setAttribute("theater", ""); scrollTo(0, 0)'); await wait(1000);
  const imm = async () => JSON.parse(await t.page(`JSON.stringify({ top: getComputedStyle(document.getElementById('masthead-container')).opacity, page: getComputedStyle(document.getElementById('columns')).opacity })`));
  let i1 = await imm(); await wait(600); i1 = await imm();
  await t.page('scrollTo(0, 200)'); await wait(800);
  const i2 = await imm();
  t.check('immersive theatre: the top bar and the page fade away, and come back when you scroll', i1.top === '0' && i1.page === '0' && i2.top === '1' && i2.page === '1', `${JSON.stringify(i1)} → ${JSON.stringify(i2)}`);
  await t.page('scrollTo(0, 0); document.querySelector("ytd-watch-flexy").removeAttribute("theater")');
  await run({ fade: 0 }); await wait(900);
  const key = (target) => t.page(`(${target}).dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }))`);
  await key('document.body'); await wait(300);
  const g1 = (await look()).on;
  await key('document.getElementById("q")'); await wait(300);
  const g2 = (await look()).on;
  await key('document.body'); await wait(300);
  const g3 = (await look()).on;
  t.check('the G key switches the glow off and on (not while typing in a box)', g1 === false && g2 === false && g3 === true, `${g1} ${g2} ${g3}`);

  // the button in the player's controls and its small panel
  await run({ fade: 0 }); await wait(1300);
  const btnInfo = JSON.parse(await t.page(`JSON.stringify((() => { const b = document.querySelector('.ytp-right-controls .oto-amb-btn'); return b ? { next: b.nextElementSibling && b.nextElementSibling.className, pressed: b.getAttribute('aria-pressed'), label: b.getAttribute('aria-label'), svg: !!b.querySelector('svg') } : null; })())`));
  t.check('an ambient light button sits in the player\'s controls, just before the settings gear', !!btnInfo && /ytp-settings-button/.test(btnInfo.next) && btnInfo.pressed === 'true' && btnInfo.label === 'Ambient light' && btnInfo.svg, JSON.stringify(btnInfo));
  const popRes = JSON.parse(await t.page(`(async () => {
    const b = document.querySelector('.oto-amb-btn'); b.click(); await new Promise((r) => setTimeout(r, 200));
    const pop = document.querySelector('#movie_player .oto-amb-pop'); const open = !!pop && !pop.hidden;
    const r = pop.querySelector('input[aria-label="Strength"]'); r.value = 40; r.dispatchEvent(new Event('input', { bubbles: true })); r.click();
    await new Promise((x) => setTimeout(x, 200));
    return JSON.stringify({ open, sliders: [...pop.querySelectorAll('input[type=range]')].map((x) => x.getAttribute('aria-label')).join(','), opacity: getComputedStyle(document.getElementById('oto-ambient')).opacity, clicks: window.__playerClicks });
  })()`));
  t.check('the button opens a small panel (switch, Strength, Blur, Spread, Brightness, Player sizes, Black bars) that changes the glow at once', popRes.open && popRes.sliders === 'Strength,Blur,Spread,Brightness,Player sizes,Black bars' && popRes.opacity === '0.4', JSON.stringify(popRes));
  t.check('…and clicks in the panel don\'t reach the video (no pause)', popRes.clicks === 0, `player clicks: ${popRes.clicks}`);
  await t.js('(() => { const v = V.get(activeTab().id); v.ytAmbient = true; })()');
  await t.js('ytAmbTakeFrom(V.get(activeTab().id))');
  t.check('Oto picks up the change from the panel and saves it', (await t.js('ytAmb().strength')) === 40);
  // (1.9.9) the panel's Player sizes slider (four stops) is saved too
  await t.page(`(() => { const r = document.querySelector('.oto-amb-pop input[aria-label="Player sizes"]'); r.value = '3'; r.dispatchEvent(new Event('input')); })()`); await wait(200);
  await t.js('ytAmbTakeFrom(V.get(activeTab().id))');
  const lay = await t.js('ytAmb().layouts');
  await t.page(`(() => { const r = document.querySelector('.oto-amb-pop input[aria-label="Player sizes"]'); r.value = '0'; r.dispatchEvent(new Event('input')); })()`); await wait(200);
  await t.js('ytAmbTakeFrom(V.get(activeTab().id))');
  t.check('…and its Player sizes slider (All · Normal · Theatre · Fullscreen) too', lay === 'fullscreen' && (await t.js('ytAmb().layouts')) === 'all', String(lay));
  // (1.9.17) settings saved by 1.9.9–1.9.15 carry their old default Off for Black bars: it becomes Fill once, and a
  // choice made after that is kept
  const mig = await t.js(`(() => { const keep = S.settings.ytAmbient; S.settings.ytAmbient = { ...keep, barsFill: 0 }; delete S.settings.ytAmbient.barsV; const a = ytAmb().barsFill; S.settings.ytAmbient.barsFill = 0; const b = ytAmb().barsFill; S.settings.ytAmbient = { ...keep, barsV: 2 }; return a + ',' + b; })()`);
  t.check('an old saved Black bars Off (the default before 1.9.16) becomes Fill once; Off chosen after that stays', mig === '100,0', mig);
  // (1.9.16) the panel's Black bars slider (Off · Middle · Fill) is saved too
  const bsSet = async (i) => { await t.page(`(() => { const r = document.querySelector('.oto-amb-pop input[aria-label="Black bars"]'); r.value = '${i}'; r.dispatchEvent(new Event('input')); })()`); await wait(200); await t.js('ytAmbTakeFrom(V.get(activeTab().id))'); return t.js('ytAmb().barsFill'); };
  const bs0 = await bsSet(0), bs1 = await bsSet(1), bs2 = await bsSet(2);
  t.check('…and its Black bars slider (Off · Middle · Fill) too', bs0 === 0 && bs1 === 50 && bs2 === 100, `${bs0},${bs1},${bs2}`);
  t.check('…keeping only known settings with sensible values (junk from a page is dropped)', (await t.js(`JSON.stringify(ytAmbClean({ strength: 9999, blur: 'x', evil: 1, layouts: 'bad', on: 'yes', __proto__: { on: false } }))`)) === '{"strength":100}');
  await t.page(`(() => { const pop = document.querySelector('.oto-amb-pop'); pop.querySelector('.sw').click(); })()`); await wait(400);
  const offNow = JSON.parse(await t.page(`JSON.stringify({ glow: document.getElementById('oto-ambient').classList.contains('on'), btn: !!document.querySelector('.oto-amb-btn'), pressed: document.querySelector('.oto-amb-btn').getAttribute('aria-pressed') })`));
  t.check('the panel\'s switch turns the glow off; the button stays so it can be turned back on', !offNow.glow && offNow.btn && offNow.pressed === 'false', JSON.stringify(offNow));
  await t.page(`document.querySelector('.oto-amb-pop .f button').click()`);
  await t.js('ytAmbTakeFrom(V.get(activeTab().id))'); await wait(700);
  t.check('"All settings" opens Oto\'s YouTube page; the glow\'s "off" was saved too', (await t.js(`!!document.querySelector('.sh-amb') && ytAmb().on === false`)) === true);
  await t.js(`typeof shpClose === 'function' && shpClose(); S.settings.ytAmbient = { ...OTO_AMBIENT_DEFAULTS }; true`);
  await run({ fade: 0, button: false }); await wait(300);
  t.check('with "Button in the player" off, the button goes away', (await t.page(`!document.querySelector('.oto-amb-btn')`)) === true);

  // the glow around Oto's own window continues the page's glow
  await run({ fade: 0, button: true }); await t.page('window.__paint("#2050e0")'); await wait(900);
  const fr0 = JSON.parse(await t.page('JSON.stringify(window.__otoAmbient.frame())'));
  const blue = fr0 && (() => { const b = Buffer.from(fr0.rgb, 'base64'); return [b[0], b[1], b[2]]; })();
  t.check('the page hands Oto only the glow\'s tiny picture and where it sits (blue here)', !!fr0 && fr0.w === 128 && fr0.h === 72 && Buffer.from(fr0.rgb, 'base64').length === 128 * 72 * 3 && fr0.outer > 1 && blue[2] > 150 && blue[0] < 90 && fr0.pic.length === 4, fr0 ? `${fr0.w}x${fr0.h} first point ${blue} picture ${fr0.pic} reach ${fr0.ex},${fr0.ey}` : 'nothing');
  const bad = await t.js(`JSON.stringify([ambFrameValid(${JSON.stringify(fr0)}), ambFrameValid({ ...${JSON.stringify(fr0)}, w: 4000 }), ambFrameValid({ ...${JSON.stringify(fr0)}, rgb: 'x' }), ambFrameValid({ ...${JSON.stringify(fr0)}, pic: [0, 0, 'a', 1] }), ambFrameValid({ ...${JSON.stringify(fr0)}, strength: 7 }), ambFrameValid('frame')])`);
  t.check('…and Oto accepts only a real small picture with sensible numbers', bad === '[true,false,false,false,false,false]', bad);
  await t.js(`AMBF.hold = true; ambFrameShow(${JSON.stringify(fr0)}, V.get(activeTab().id).wv.getBoundingClientRect(), 1); true`); await wait(900);
  const fr = JSON.parse(await t.js(`JSON.stringify((() => { const el = document.getElementById('amb-frame'), c = el.querySelector('.af-wrap'), b = V.get(activeTab().id).wv.getBoundingClientRect(), r = c.getBoundingClientRect(); return { on: el.classList.contains('on'), opacity: getComputedStyle(el).opacity, clip: el.style.clipPath, hole: [b.left, b.top].map(Math.round), pointer: getComputedStyle(el).pointerEvents, filter: AMBF.plan.info.blur, copies: AMBF.plan.info.copies, glow: [r.left, r.top, r.width, r.height].map(Math.round), pic: [b.left + ${fr0.pic[0]}, b.top + ${fr0.pic[1]}].map(Math.round) }; })())`));
  const wash = JSON.parse(await t.js(`JSON.stringify((() => { const w = document.getElementById('amb-wash'), wc = w.querySelector('.af-wrap'), gc = document.querySelector('#amb-frame .af-wrap'); const r = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round).join(','); }; return { on: w.classList.contains('on'), blend: getComputedStyle(w).mixBlendMode, bg: getComputedStyle(w).backgroundColor, clip: /evenodd/.test(w.style.clipPath), pointer: getComputedStyle(w).pointerEvents, same: r(wc) === r(gc), mask: (() => { const c = wc.querySelector('canvas'), g = c.getContext('2d'); const mid = g.getImageData(c.width >> 1, Math.round(c.height * 0.5), 1, 1).data[3], far = g.getImageData(1, 1, 1, 1).data[3]; return mid > far; })() }; })())`));
  t.check('…and Oto\'s window takes the glow\'s colour only where the light reaches (same place and fade as the glow, colour only so text stays readable)', wash.on && wash.blend === 'color' && wash.clip && wash.pointer === 'none' && wash.same && wash.mask && wash.bg === 'rgba(0, 0, 0, 0)', JSON.stringify(wash));
  t.check('Oto\'s older even glow around a playing page steps aside while the YouTube glow is on (no light where none reaches)', (await t.js(`(() => { const c = document.getElementById('content'); c.classList.add('v1-amb'); AMBF.on = false; ambFrameShow(${JSON.stringify(fr0)}, V.get(activeTab().id).wv.getBoundingClientRect(), 1); return !c.classList.contains('v1-amb'); })()`)) === true);
  t.check('Oto continues the glow around the page: lined up with the video, blurred, never over the page (a hole with the page\'s own rounded corners, so no dark wedges), never catching the mouse', fr.on && +fr.opacity > 0.3 && fr.pointer === 'none' && /path\(evenodd/.test(fr.clip) && /A \d+ \d+ 0 0 1/.test(fr.clip) && fr.clip.includes(` ${fr.hole[1]} H`) && /blur\((7\d|[2-9]\d)px\)/.test(fr.filter) && Math.abs(fr.glow[0] - (fr.pic[0] - fr0.ex)) <= 1 && Math.abs(fr.glow[1] - (fr.pic[1] - fr0.ex)) <= 1 && fr.copies === fr0.outer + fr0.inner + 1, JSON.stringify(fr));
  if (process.env.OTO_E2E_SHOTS) {
    const win = require('electron').BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible());
    if (win) require('fs').writeFileSync(require('path').join(process.env.OTO_E2E_SHOTS, 'oto-ambient-frame.png'), (await win.capturePage()).toPNG());
  }
  await t.js('ambFrameOff(); AMBF.hold = false; true');
  // (1.9.10) the fade is drawn into the glow's small canvas: strong next to the picture, nothing at the outer edges
  const fade = JSON.parse(await t.page(`JSON.stringify((() => { const c = document.querySelector('#oto-ambient .oa-out'), g = c.getContext('2d'), L = document.getElementById('oto-ambient').getBoundingClientRect(), w = document.querySelector('#oto-ambient .oa-wrap').getBoundingClientRect(); const at = (x, y) => g.getImageData(Math.min(c.width - 1, Math.max(0, Math.round((x - w.left) / w.width * c.width))), Math.min(c.height - 1, Math.max(0, Math.round((y - w.top) / w.height * c.height))), 1, 1).data[3]; return { near: at(L.right + 4, L.top + L.height / 2), edgeX: at(w.right - 1, L.top + L.height / 2), edgeY: at(L.left + L.width / 2, w.bottom - 1) }; })())`));
  t.check('the glow in the page fades out towards its outer edges (no hard edge even without blur)', fade.near > 150 && fade.edgeX < fade.near * 0.5 && fade.edgeY < 25, JSON.stringify(fade));

  // only real YouTube addresses get it, and it is on unless switched off
  t.check('runs on youtube.com watch pages, nowhere else; on by default', await t.js(`isYT('https://www.youtube.com/watch?v=abc') && isYT('https://m.youtube.com/watch?v=abc') && !isYT('https://youtube.com.evil.example/') && !isYT('https://notyoutube.com/') && ytAmb().on === true`));

  // Oto's YouTube page has the settings (OTO_E2E_SHOTS=<folder> saves a picture of it)
  if (process.env.OTO_E2E_SHOTS) {
    await t.js(`v1ShieldPage('youtube')`); await wait(800);
    const win = require('electron').BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible());
    if (win) require('fs').writeFileSync(require('path').join(process.env.OTO_E2E_SHOTS, 'oto-youtube-ambient.png'), (await win.capturePage()).toPNG());
    await t.js(`typeof shpClose === 'function' && shpClose()`);
  }
  const panel = await t.js(`(async () => {
    v1ShieldPage('youtube'); await new Promise((r) => setTimeout(r, 600));
    const box = document.querySelector('.sh-amb'); if (!box) return 'no panel';
    const ranges = [...box.querySelectorAll('input[type=range]')];
    const r = ranges[0]; r.value = 55; r.dispatchEvent(new Event('input'));
    const segs = box.querySelectorAll('.sh-seg').length;
    const out = { ranges: ranges.map((x) => x.getAttribute('aria-label')).join(','), segs, strength: ytAmb().strength };
    if (typeof shpClose === 'function') shpClose();
    return JSON.stringify(out);
  })()`);
  t.check('Oto\'s YouTube page: ambient light switch, Strength/Blur/Spread sliders (no Black bars setting), fade/player-size/theme choices, changes saved', /"ranges":"Strength,Blur,Spread,Player sizes","segs":2,"strength":55/.test(panel), panel);
};
