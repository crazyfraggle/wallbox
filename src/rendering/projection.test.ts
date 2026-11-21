import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { applyView, projection } from './projection';
import type { Eye } from '../types';

function screenPoint(eye: Eye, x: number, y: number, z: number): Vector3 {
  const camera = new PerspectiveCamera();
  applyView(camera, 0.5, 0.3, eye);
  return new Vector3(x, y, z).project(camera);
}

describe('off-axis projection', () => {
  it.each([
    { x: 0, y: 0, z: 0.6 },
    { x: 0.15, y: -0.1, z: 0.45 },
    { x: -0.2, y: 0.12, z: 1.2 },
  ])('pins every physical screen corner for eye %j', (eye) => {
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      const point = screenPoint(eye, x * 0.25, y * 0.15, 0);
      expect(point.x).toBeCloseTo(x);
      expect(point.y).toBeCloseTo(y);
    }
  });

  it('keeps all screen-plane marks stationary', () => {
    const a = screenPoint({ x: 0, y: 0, z: 0.6 }, 0.1, -0.05, 0);
    const b = screenPoint({ x: 0.2, y: 0.1, z: 1 }, 0.1, -0.05, 0);
    expect(a.x).toBeCloseTo(b.x);
    expect(a.y).toBeCloseTo(b.y);
  });

  it('produces opposite parallax behind and in front, with greater far parallax', () => {
    const eye = { x: 0.1, y: 0.05, z: 0.6 };
    const behind = screenPoint(eye, 0, 0, -0.2);
    const far = screenPoint(eye, 0, 0, -0.4);
    const front = screenPoint(eye, 0, 0, 0.05);
    expect(behind.x).toBeGreaterThan(0);
    expect(behind.y).toBeGreaterThan(0);
    expect(far.x).toBeGreaterThan(behind.x);
    expect(front.x).toBeLessThan(0);
    expect(front.z).toBeGreaterThan(-1);
    expect(front.z).toBeLessThan(1);
  });

  it('preserves physical-window scaling when approaching behind-screen geometry', () => {
    const close = screenPoint({ x: 0, y: 0, z: 0.4 }, 0.1, 0, -0.2);
    const distant = screenPoint({ x: 0, y: 0, z: 1 }, 0.1, 0, -0.2);
    // A physical window occupies more of the visual field when close;
    // the same behind-screen object occupies less of the screen itself.
    expect(close.x).toBeLessThan(distant.x);
  });

  it('updates inverse projection and refuses singular geometry', () => {
    const camera = new PerspectiveCamera();
    applyView(camera, 0.5, 0.3, { x: 0.1, y: 0.1, z: 0.6 });
    camera.projectionMatrix.clone().multiply(camera.projectionMatrixInverse).elements.forEach((value, index) => {
      expect(value).toBeCloseTo(index % 5 === 0 ? 1 : 0);
    });
    expect(() => projection(0, 0.3, { x: 0, y: 0, z: 0.6 })).toThrow();
    expect(() => projection(0.5, 0.3, { x: NaN, y: 0, z: 0.6 })).toThrow();
    expect(() => projection(0.5, 0.3, { x: 0, y: 0, z: 0 })).toThrow();
  });
});
