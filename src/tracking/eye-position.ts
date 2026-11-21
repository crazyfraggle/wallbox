import type { Calibration, Eye, Observation } from '../types';

export interface Landmark { x: number; y: number; z: number }

export function observeFace(points: Landmark[], width: number, height: number, timestamp: number): Observation | null {
  if (points.length < 468 || width <= 0 || height <= 0) return null;
  const left = { x: (points[33].x + points[133].x) / 2, y: (points[33].y + points[133].y) / 2 };
  const right = { x: (points[362].x + points[263].x) / 2, y: (points[362].y + points[263].y) / 2 };
  const separation = Math.hypot((right.x - left.x) * width, (right.y - left.y) * height);
  const roll = Math.abs((right.y - left.y) * height) / separation;
  const noseRatio = (points[1].x - left.x) / (right.x - left.x);
  if (![left.x, left.y, right.x, right.y, separation, roll, noseRatio].every(Number.isFinite)
    || [left.x, left.y, right.x, right.y].some((value) => value < 0 || value > 1)
    || separation < 12 || roll > 0.4 || noseRatio < 0.2 || noseRatio > 0.8) return null;
  return { u: (left.x + right.x) * width / 2, v: (left.y + right.y) * height / 2, separation, width, height, timestamp };
}

export function estimateEye(calibration: Calibration, observation: Observation): Eye {
  const { geometry: g, reference: r } = calibration;
  if (![observation.u, observation.v, observation.separation, observation.timestamp].every(Number.isFinite)
    || observation.separation <= 0 || observation.width !== r.width || observation.height !== r.height) {
    throw new Error('Camera observation is invalid or its resolution changed. Recalibrate.');
  }
  const f = r.separation * g.distance / g.ipd;
  const z = g.distance * r.separation / observation.separation;
  const cameraY = g.height / 2 + g.cameraHeight;
  const rayX = (observation.u - r.width / 2) / f;
  const rayY = (observation.v - r.height / 2) / f;
  const correctionX = -(r.u - r.width / 2) / f;
  const correctionY = cameraY / g.distance - (r.v - r.height / 2) / f;
  // An outward-facing camera's unmirrored image-right is display-left.
  return { x: -(rayX + correctionX) * z, y: cameraY - (rayY + correctionY) * z, z };
}

export function validView(eye: Eye): boolean {
  return [eye.x, eye.y, eye.z].every(Number.isFinite)
    && Math.abs(eye.x) <= 0.5 && Math.abs(eye.y) <= 0.4 && eye.z >= 0.2 && eye.z <= 2;
}
