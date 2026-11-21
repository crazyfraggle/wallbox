import type { Eye } from './types';

export function simulatedEye(distance: number, x: number, y: number, depth: number, time?: number): Eye {
  return {
    x: time === undefined ? x : 0.12 * Math.sin(time / 1800),
    y: time === undefined ? y : 0.06 * Math.sin(time / 2700),
    z: time === undefined ? depth : distance + 0.12 * Math.sin(time / 3600),
  };
}
