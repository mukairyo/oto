'use strict';
const VENDORS = { 4318: 'NVIDIA', 4098: 'AMD', 32902: 'Intel', 4203: 'Apple', 5140: 'Qualcomm' };
const LABELS = Object.freeze({
  enabled: 'hardware accelerated', enabled_force: 'hardware accelerated (forced)',
  enabled_readback: 'hardware accelerated (reduced performance)',
  enabled_on: 'enabled', enabled_force_on: 'enabled (forced)',
  disabled_software: 'software only (disabled)', unavailable_software: 'software only (unavailable)',
  disabled_off: 'disabled', disabled_off_ok: 'disabled',
  unavailable_off: 'unavailable', unavailable_off_ok: 'unavailable',
});
const label = value => Object.hasOwn(LABELS, value) ? LABELS[value] : 'unknown';
function createGPUStatus(app, platform = process.platform) {
  let ready = false, crashes = 0;
  app.on('gpu-info-update', () => { ready = true; });
  app.on('child-process-gone', (_event, details) => {
    if (details && details.type === 'GPU' && details.reason !== 'clean-exit') {
      crashes = Math.min(999, crashes + 1);
      ready = false;
    }
  });
  async function status() {
    let card = '', st = {}, software = null, hardware = null;
    // Do not collect complete driver information or anything from web pages.
    try {
      const info = await app.getGPUInfo('basic');
      const devices = Array.isArray(info.gpuDevice) ? info.gpuDevice : [];
      const active = devices.find(d => d && d.active === true);
      if (active) card = VENDORS[active.vendorId] || '';
      if (typeof info.auxAttributes?.softwareRendering === 'boolean') software = info.auxAttributes.softwareRendering;
    } catch {}
    if (ready) {
      try { st = app.getGPUFeatureStatus() || {}; } catch {}
      try { hardware = app.isHardwareAccelerationEnabled(); } catch {}
    }
    const pick = key => typeof st[key] === 'string' ? st[key].slice(0, 40) : '';
    const raster2 = pick('rasterization'), compositing = pick('gpu_compositing'), video = pick('video_decode');
    const webgl = pick('webgl'), webgl2 = pick('webgl2'), canvas = pick('2d_canvas'), encode = pick('video_encode');
    return { card, raster: compositing && raster2, raster2, compositing, video, webgl, webgl2, canvas, encode, ready, software, hardware, crashes, linux: platform === 'linux',
      labels: { raster: label(raster2), compositing: label(compositing), video: label(video), webgl: label(webgl), webgl2: label(webgl2), canvas: label(canvas), encode: label(encode) } };
  }
  return { status };
}
module.exports = { createGPUStatus, label };
