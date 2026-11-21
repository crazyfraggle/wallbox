import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureReference, defaults, loadCalibration, validateGeometry } from './calibration';
import type { Calibration, Observation } from './types';

function samples(): Observation[] {
  return Array.from({ length: 25 }, (_, i) => ({
    u: 320 + Math.sin(i) * 0.2, v: 340, separation: 80,
    width: 640, height: 480, timestamp: 40 * i,
  }));
}
afterEach(() => vi.unstubAllGlobals());

describe('physical calibration', () => {
  it('averages stable reference frames and rejects movement or interruptions', () => {
    expect(captureReference(samples()).separation).toBe(80);
    expect(() => captureReference(samples().slice(0, 5))).toThrow('stable');
    const unstable = samples();
    unstable[10].u += 30;
    expect(() => captureReference(unstable)).toThrow('movement');
    const gap = samples();
    gap[10].timestamp = 5000;
    expect(() => captureReference(gap)).toThrow('interrupted');
  });
  it('rejects invalid measured geometry', () => {
    expect(() => validateGeometry(defaults)).not.toThrow();
    expect(() => validateGeometry({ ...defaults, ipd: 63 })).toThrow('eye spacing');
    expect(() => validateGeometry({ ...defaults, width: NaN })).toThrow();
  });
  it('validates persisted shapes rather than trusting localStorage', () => {
    const good: Calibration = {
      version: 1, geometry: defaults, reference: samples()[0], deviceId: 'camera',
      displayWidth: 1920, displayHeight: 1080, verified: false,
    };
    const getItem = vi.fn(() => JSON.stringify(good));
    vi.stubGlobal('localStorage', { getItem });
    expect(loadCalibration()).toEqual(good);
    getItem.mockReturnValue(JSON.stringify({ ...good, geometry: null }));
    expect(() => loadCalibration()).toThrow('incompatible');
    getItem.mockReturnValue(JSON.stringify({ ...good, reference: { ...good.reference, width: -1 } }));
    expect(() => loadCalibration()).toThrow('invalid');
    getItem.mockReturnValue('broken');
    expect(() => loadCalibration()).toThrow();
  });
});
