import { describe, expect, it } from 'vitest';
import { estimateEye, observeFace, validView, type Landmark } from './eye-position';
import type { Calibration, Eye, Observation } from '../types';
import { defaults } from '../calibration';

const f = 600;
function observation(eye: Eye, offsetX = 0, offsetY = 0): Observation {
  return {
    u: 320 + f * (-eye.x / eye.z + offsetX),
    v: 240 + f * ((defaults.height / 2 + defaults.cameraHeight - eye.y) / eye.z + offsetY),
    separation: f * defaults.ipd / eye.z,
    width: 640, height: 480, timestamp: 100,
  };
}
const reference: Eye = { x: 0, y: 0, z: defaults.distance };
const calibration: Calibration = {
  version: 1, geometry: defaults, reference: observation(reference),
  deviceId: 'camera', displayWidth: 1920, displayHeight: 1080, verified: false,
};

describe('metric eye estimates', () => {
  it.each([
    reference, { x: 0.1, y: 0.08, z: 0.45 }, { x: -0.12, y: -0.04, z: 1 },
  ])('reconstructs synthetic pinhole translations %j', (eye) => {
    const actual = estimateEye(calibration, observation(eye));
    expect(actual.x).toBeCloseTo(eye.x);
    expect(actual.y).toBeCloseTo(eye.y);
    expect(actual.z).toBeCloseTo(eye.z);
  });
  it('applies reference alignment corrections in ray space at different depths', () => {
    const eye = { x: 0.1, y: 0.03, z: 0.9 };
    const corrected = { ...calibration, reference: observation(reference, 0.04, -0.02) };
    const actual = estimateEye(corrected, observation(eye, 0.04, -0.02));
    expect(actual.x).toBeCloseTo(eye.x);
    expect(actual.y).toBeCloseTo(eye.y);
  });
  it('halves distance when apparent eye spacing doubles', () => {
    expect(estimateEye(calibration, { ...calibration.reference, separation: calibration.reference.separation * 2 }).z)
      .toBeCloseTo(defaults.distance / 2);
  });
  it('maps movement left in an unmirrored camera image to display-right', () => {
    const right = { ...calibration.reference, u: calibration.reference.u - 50 };
    expect(estimateEye(calibration, right).x).toBeGreaterThan(0);
  });
  it('rejects changed camera resolution, degenerate observations and unsafe eyes', () => {
    expect(() => estimateEye(calibration, { ...calibration.reference, width: 1280 })).toThrow('resolution');
    expect(() => estimateEye(calibration, { ...calibration.reference, separation: 0 })).toThrow();
    expect(validView({ x: 0, y: 0, z: 0 })).toBe(false);
    expect(validView({ x: Infinity, y: 0, z: 0.6 })).toBe(false);
  });
});

describe('face observation validation', () => {
  function landmarks(): Landmark[] {
    const points = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
    points[33].x = 0.35;
    points[133].x = 0.45;
    points[362].x = 0.55;
    points[263].x = 0.65;
    return points;
  }
  it('uses unmirrored image coordinates and stable eye centers', () => {
    const observation = observeFace(landmarks(), 640, 480, 100)!;
    expect(observation.u).toBeCloseTo(320);
    expect(observation.v).toBeCloseTo(240);
    expect(observation.separation).toBeCloseTo(128);
  });
  it('rejects missing, off-image, turned and tilted faces', () => {
    expect(observeFace([], 640, 480, 100)).toBeNull();
    const turned = landmarks();
    turned[1].x = 0.7;
    expect(observeFace(turned, 640, 480, 100)).toBeNull();
    const tilted = landmarks();
    tilted[362].y = tilted[263].y = 0.8;
    expect(observeFace(tilted, 640, 480, 100)).toBeNull();
    const invalid = landmarks();
    invalid[33].x = NaN;
    expect(observeFace(invalid, 640, 480, 100)).toBeNull();
  });
});
