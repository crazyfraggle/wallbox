import { describe, expect, it } from 'vitest';
import { ViewFilter } from './filter';

const center = { x: 0, y: 0, z: 0.6 };
const target = { x: 0.2, y: 0.1, z: 0.9 };

describe('filtered viewpoint lifecycle', () => {
  it('holds the latest target briefly, returns on loss, and smoothly reacquires', () => {
    const filter = new ViewFilter(center);
    filter.update(0);
    filter.accept(target, 100, 100);
    const tracked = filter.update(200);
    expect(tracked.eye.x).toBeGreaterThan(0);
    expect(tracked.eye.z).toBeLessThan(target.z);
    filter.reject('No face');
    const held = filter.update(400);
    expect(held.state).toContain('holding');
    expect(held.eye.x).toBeGreaterThan(tracked.eye.x);
    const lost = filter.update(1200);
    expect(lost.state).toContain('returning');
    expect(lost.eye.x).toBeLessThan(held.eye.x);
    filter.accept(target, 1300, 1300);
    const recovered = filter.update(1310);
    expect(recovered.state).toBe('Tracking');
    expect(recovered.eye.x).toBeGreaterThan(lost.eye.x);
    expect(recovered.eye.x).toBeLessThan(target.x);
  });
  it('rejects stale, future and out-of-order observations', () => {
    const filter = new ViewFilter(center);
    expect(filter.accept(target, 100, 500)).toBe(false);
    expect(filter.accept(target, 600, 500)).toBe(false);
    expect(filter.accept(target, 450, 500)).toBe(true);
    expect(filter.accept(center, 400, 500)).toBe(false);
    expect(filter.raw).toEqual(target);
  });
  it('is frame-rate independent for a constant target', () => {
    const a = new ViewFilter(center);
    const b = new ViewFilter(center);
    a.update(0);
    b.update(0);
    a.accept(target, 0, 0);
    b.accept(target, 0, 0);
    const one = a.update(200).eye;
    for (let time = 20; time < 200; time += 20) b.update(time);
    const many = b.update(200).eye;
    expect(one.x).toBeCloseTo(many.x);
    expect(one.z).toBeCloseTo(many.z);
  });
});
