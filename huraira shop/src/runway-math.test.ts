import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bodyCount,
  computeClassicPose,
  computeFootOffset,
  computeMeasure,
  computeRingPose,
  FEEL_BALANCED,
  shortestDelta,
  stepSpring,
  wrap,
} from './runway-math';

test('bodyCount returns 12 for 6 looks', () => {
  assert.equal(bodyCount(6), 12);
});

test('shortestDelta wraps around the 6-look loop', () => {
  assert.equal(shortestDelta(0, 1, 6), 1);
  assert.equal(shortestDelta(0, 5, 6), -1);
  assert.equal(shortestDelta(5, 0, 6), 1);
  assert.equal(shortestDelta(1, 4, 6), 3);
  assert.equal(shortestDelta(4, 1, 6), 3);
  assert.equal(shortestDelta(0, 4, 6), -2);
  assert.equal(wrap(-1, 6), 5);
});

test('ring mode matches spec slot table on desktop (1060x812)', () => {
  const W = 1060;
  const H = 812;
  const N = 12;
  const fs = 1.08;

  const s0 = computeRingPose(0, 0, N, W, H, fs, false, false, true);
  assert.ok(Math.abs(s0.scale - 1.08) < 0.002);
  assert.ok(Math.abs(s0.x / W - 0.5) < 0.002);
  assert.equal(s0.blur, 0);
  assert.equal(s0.opacity, 1);
  assert.equal(s0.z, 1080);

  const s0Still = computeRingPose(0, 0, N, W, H, fs, true, false, true);
  assert.equal(s0Still.opacity, 0);

  const s1 = computeRingPose(1, 0, N, W, H, fs, true, false, true);
  assert.ok(Math.abs(s1.scale - 0.952) < 0.005);
  assert.ok(Math.abs(s1.x / W - 0.795) < 0.005);
  assert.ok(Math.abs(s1.blur - 1.8) < 0.05);
  assert.equal(s1.opacity, 1);

  const s2 = computeRingPose(2, 0, N, W, H, fs, true, false, true);
  assert.ok(Math.abs(s2.scale - 0.842) < 0.005);
  assert.ok(Math.abs(s2.x / W - 0.952) < 0.005);
  assert.ok(Math.abs(s2.blur - 3.8) < 0.05);

  const s3 = computeRingPose(3, 0, N, W, H, fs, true, false, true);
  assert.ok(Math.abs(s3.scale - 0.727) < 0.005);
  assert.ok(Math.abs(s3.blur - 5.8) < 0.05);

  const s4 = computeRingPose(4, 0, N, W, H, fs, true, false, true);
  assert.ok(Math.abs(s4.scale - 0.64) < 0.005);
  assert.ok(Math.abs(s4.opacity - 0.167) < 0.005);
  assert.equal(s4.blur, 6.5);

  const s5 = computeRingPose(5, 0, N, W, H, fs, true, false, true);
  assert.equal(s5.opacity, 0);
});

test('classic mode phone slots match spec table', () => {
  const W = 390;
  const p0 = computeClassicPose({ x: 0, g: 0, v: 0, goal: 0, from: 0, trip: false }, W, true, false);
  assert.ok(Math.abs(p0.x / W - 0.3) < 0.001);
  assert.equal(p0.scale, 1);

  const p1 = computeClassicPose({ x: 1, g: 1, v: 0, goal: 1, from: 1, trip: false }, W, true, false);
  assert.ok(Math.abs(p1.x / W - 0.62) < 0.001);
  assert.equal(p1.bottom, 44);
  assert.ok(Math.abs(p1.scale - 0.76) < 0.001);
  assert.ok(Math.abs(p1.opacity - 0.87) < 0.001);
  assert.ok(Math.abs(p1.blur - 0.9) < 0.01);

  const p2 = computeClassicPose({ x: 2, g: 2, v: 0, goal: 2, from: 2, trip: false }, W, true, false);
  assert.ok(Math.abs(p2.x / W - 0.94) < 0.001);
  assert.equal(p2.bottom, 66);
  assert.ok(Math.abs(p2.scale - 0.578) < 0.002);
  assert.ok(Math.abs(p2.opacity - 0.74) < 0.001);
  assert.ok(Math.abs(p2.blur - 1.8) < 0.01);
});

test('critically damped spring converges smoothly to target without overshoot', () => {
  let cur = -1.15;
  let vel = 0;
  let settled = false;
  for (let i = 0; i < 180; i++) {
    const res = stepSpring(cur, vel, 0, FEEL_BALANCED.k, FEEL_BALANCED.c, 1 / 60);
    cur = res.cur;
    vel = res.vel;
    assert.ok(cur <= 0.001, 'spring must not overshoot target');
    if (res.settled) {
      settled = true;
      break;
    }
  }
  assert.equal(settled, true);
  assert.equal(cur, 0);
});

test('computeMeasure calculates desktop frame and model height accurately', () => {
  const m = computeMeasure('ring', false, 900, 88, 1060, 700, 109);
  assert.equal(m.frameH, 812);
  assert.equal(m.fs, 1.08);
  assert.equal(m.modelH, Math.round((700 - 34 - 18) / 1.08));
  assert.equal(m.hx, 530);
  assert.equal(m.hy, 34);
});

test('computeFootOffset finds transparent bottom padding accurately', () => {
  // 2x10 image where rows 0..7 are opaque and rows 8..9 are transparent
  const w = 2;
  const h = 10;
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y <= 7; y++) {
    for (let x = 0; x < w; x++) {
      buf[(y * w + x) * 4 + 3] = 255;
    }
  }
  const offset = computeFootOffset(buf, w, h);
  assert.ok(Math.abs(offset - 0.2) < 0.001);
});
