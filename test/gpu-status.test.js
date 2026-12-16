'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createGPUStatus, label } = require('../main/gpu-status.js');
function fixture() {
  const app = new EventEmitter();
  app.getGPUInfo = async type => {
    assert.equal(type, 'basic');
    return { gpuDevice: [{ active: false, vendorId: 4098 }, { active: true, vendorId: 4318 }], auxAttributes: { softwareRendering: false } };
  };
  app.getGPUFeatureStatus = () => ({ rasterization: 'enabled', gpu_compositing: 'enabled_readback', video_decode: 'unavailable_software', webgl: 'disabled_off' });
  app.isHardwareAccelerationEnabled = () => true;
  return { app, gpu: createGPUStatus(app, 'win32') };
}
test('graphics status does not claim acceleration before Chromium reports it', async () => {
  const { app, gpu } = fixture();
  assert.equal((await gpu.status()).labels.raster, 'unknown');
  app.emit('gpu-info-update');
  const g = await gpu.status();
  assert.equal(g.card, 'NVIDIA');
  assert.equal(g.hardware, true);
  assert.equal(g.labels.raster, 'hardware accelerated');
  assert.match(g.labels.compositing, /reduced performance/);
  assert.match(g.labels.video, /software only/);
  assert.equal(g.labels.webgl, 'disabled');
  assert.equal(g.labels.webgl2, 'unknown');
});
test('only abnormal GPU exits are recorded; refresh waits for new GPU info', async () => {
  const { app, gpu } = fixture();
  app.emit('gpu-info-update');
  app.emit('child-process-gone', {}, { type: 'Utility', reason: 'crashed' });
  app.emit('child-process-gone', {}, { type: 'GPU', reason: 'clean-exit' });
  assert.equal((await gpu.status()).crashes, 0);
  app.emit('child-process-gone', {}, { type: 'GPU', reason: 'crashed' });
  const g = await gpu.status();
  assert.equal(g.crashes, 1);
  assert.equal(g.ready, false);
  app.emit('gpu-info-update');
  assert.equal((await gpu.status()).ready, true);
});
test('disabled GPU or missing information stays unknown, not hardware accelerated', async () => {
  const { app, gpu } = fixture();
  app.getGPUInfo = async () => { throw new Error('GPU disabled'); };
  app.getGPUFeatureStatus = () => { throw new Error('unavailable'); };
  app.emit('gpu-info-update');
  const g = await gpu.status();
  assert.equal(g.card, '');
  assert.equal(g.labels.video, 'unknown');
  assert.equal(label('enabled_fake'), 'unknown');
});
