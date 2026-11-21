import type { Calibration, Geometry, Observation } from './types';

export const defaults: Geometry = { width: 0.53, height: 0.30, cameraHeight: 0.015, distance: 0.60, ipd: 0.063 };
export const storageKey = 'wallbox-calibration-v1';

export function validateGeometry(g: Geometry): void {
  const ranges: [number, number, number][] = [
    [g.width, 0.15, 2], [g.height, 0.1, 1.5], [g.cameraHeight, 0, 0.2],
    [g.distance, 0.3, 1.5], [g.ipd, 0.04, 0.085],
  ];
  if (ranges.some(([value, min, max]) => !Number.isFinite(value) || value < min || value > max)) {
    throw new Error('Enter realistic screen dimensions, camera height, distance (30-150 cm), and eye spacing (40-85 mm).');
  }
}

export function captureReference(samples: Observation[]): Observation {
  if (samples.length < 20 || samples.at(-1)!.timestamp - samples[0].timestamp < 700) {
    throw new Error('Reference needs a stable, forward-facing observation sample.');
  }
  const last = samples.at(-1)!;
  if (samples.some((s, i) => ![s.u, s.v, s.separation, s.timestamp].every(Number.isFinite)
    || s.separation <= 0 || s.width !== last.width || s.height !== last.height
    || (i > 0 && (s.timestamp <= samples[i - 1].timestamp || s.timestamp - samples[i - 1].timestamp > 300)))) {
    throw new Error('Reference frames are invalid, interrupted, or changed resolution. Try again.');
  }
  const mean = (key: 'u' | 'v' | 'separation') => samples.reduce((sum, s) => sum + s[key], 0) / samples.length;
  const separation = mean('separation');
  const u = mean('u');
  const v = mean('v');
  if (samples.some((s) => Math.abs(s.separation / separation - 1) > 0.04
    || Math.hypot(s.u - u, s.v - v) > separation * 0.08)) {
    throw new Error('Too much movement during reference capture. Face forward and hold still.');
  }
  return { ...last, u, v, separation };
}

export function saveCalibration(calibration: Calibration): void {
  localStorage.setItem(storageKey, JSON.stringify(calibration));
}

export function loadCalibration(): Calibration | null {
  const text = localStorage.getItem(storageKey);
  if (text === null) return null;
  const value: unknown = JSON.parse(text);
  if (!isRecord(value) || value.version !== 1 || !isGeometry(value.geometry)
    || !isObservation(value.reference) || typeof value.deviceId !== 'string'
    || typeof value.displayWidth !== 'number' || typeof value.displayHeight !== 'number'
    || typeof value.verified !== 'boolean') {
    throw new Error('Saved calibration is incompatible. Capture a new reference.');
  }
  const c: Calibration = {
    version: 1, geometry: value.geometry, reference: value.reference, deviceId: value.deviceId,
    displayWidth: value.displayWidth, displayHeight: value.displayHeight, verified: value.verified,
  };
  validateGeometry(c.geometry);
  if (!c.reference || ![c.reference.u, c.reference.v, c.reference.separation,
    c.reference.width, c.reference.height, c.reference.timestamp, c.displayWidth, c.displayHeight].every(Number.isFinite)
    || c.reference.width <= 0 || c.reference.height <= 0 || c.reference.separation < 12
    || c.reference.u < 0 || c.reference.u > c.reference.width
    || c.reference.v < 0 || c.reference.v > c.reference.height
    || c.displayWidth <= 0 || c.displayHeight <= 0
    || typeof c.deviceId !== 'string' || typeof c.verified !== 'boolean') {
    throw new Error('Saved calibration is invalid. Capture a new reference.');
  }
  return c;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function isGeometry(value: unknown): value is Geometry {
  return isRecord(value) && ['width', 'height', 'cameraHeight', 'distance', 'ipd']
    .every((key) => typeof value[key] === 'number');
}

function isObservation(value: unknown): value is Observation {
  return isRecord(value) && ['u', 'v', 'separation', 'width', 'height', 'timestamp']
    .every((key) => typeof value[key] === 'number');
}
