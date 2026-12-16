'use strict';
const VERSION = 1;
function percentile(values, p) {
  if (!values.length || values.some(x => !Number.isFinite(x) || x < 0)) throw new Error('Invalid samples');
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)];
}
function summarize(values) { return { median: percentile(values, 0.5), p95: percentile(values, 0.95), samples: values }; }
function compute() {
  let x = 1;
  for (let i = 0; i < 2500000; i++) x = (Math.imul(x, 1664525) + 1013904223) | 0;
  return x;
}
function compare(a, b) {
  if (!a || !b || a.version !== VERSION || b.version !== VERSION) throw new Error('Incompatible benchmark versions');
  const result = {};
  for (const key of ['js', 'dom', 'frame', 'fetch']) {
    const x = a.metrics?.[key], y = b.metrics?.[key];
    if (!Array.isArray(x?.samples) || !Array.isArray(y?.samples) || x.samples.length !== y.samples.length) throw new Error('Incompatible samples: ' + key);
    const aa = summarize(x.samples), bb = summarize(y.samples);
    result[key] = { firstMs: aa.median, secondMs: bb.median, firstP95Ms: aa.p95, secondP95Ms: bb.p95, secondVsFirstPercent: aa.median > 0 ? (bb.median / aa.median - 1) * 100 : null };
  }
  return result;
}
if (typeof module !== 'undefined') module.exports = { VERSION, percentile, summarize, compute, compare };
if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
  $('run').addEventListener('click', async () => {
    if (!$('browser').value.trim() || !$('config').value.trim()) { $('status').textContent = 'Enter browser version and configuration.'; return; }
    $('run').disabled = true; $('report').value = '';
    let invalid = document.hidden;
    const visibility = () => { if (document.hidden) invalid = true; };
    document.addEventListener('visibilitychange', visibility);
    const stage = $('stage'), js = [], dom = [], frame = [], fetchTimes = [];
    let checksum = 0;
    try {
      $('status').textContent = 'Running…';
      for (let i = 0; i < 3; i++) checksum = compute();
      for (let i = 0; i < 15; i++) {
        await nextFrame();
        let start = performance.now(); checksum = compute(); js.push(performance.now() - start);
        start = performance.now();
        const frag = document.createDocumentFragment();
        for (let j = 0; j < 500; j++) { const el = document.createElement('i'); el.style.left = (j % 40) * 18 + 'px'; el.style.top = (j % 8) * 19 + 'px'; frag.append(el); }
        stage.replaceChildren(frag); checksum ^= stage.lastChild.offsetLeft;
        dom.push(performance.now() - start);
      }
      const nodes = [...stage.children]; let last = await nextFrame();
      for (let i = 0; i < 120; i++) {
        for (let j = 0; j < nodes.length; j++) nodes[j].style.transform = 'translateX(' + ((i + j) % 40) + 'px)';
        const now = await nextFrame(); frame.push(now - last); last = now;
      }
      for (let i = 0; i < 10; i++) {
        const start = performance.now();
        const response = await fetch('/payload', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
        if (!response.ok || (await response.arrayBuffer()).byteLength !== 262144) throw new Error('Local transfer failed');
        fetchTimes.push(performance.now() - start);
      }
      if (invalid || document.hidden) throw new Error('Tab became hidden; discard this run and retry.');
      $('report').value = JSON.stringify({ version: VERSION, browser: $('browser').value.trim(), config: $('config').value.trim(), viewport: [innerWidth, innerHeight, devicePixelRatio], checksum, metrics: { js: summarize(js), dom: summarize(dom), frame: summarize(frame), fetch: summarize(fetchTimes) } }, null, 2);
      $('status').textContent = 'Finished. Save the report.';
    } catch (e) { $('status').textContent = String(e.message || e); }
    finally { document.removeEventListener('visibilitychange', visibility); stage.replaceChildren(); $('run').disabled = false; }
  });
}
