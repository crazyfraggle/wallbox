import type { Eye } from '../types';

export class ViewFilter {
  private filtered: Eye;
  private target: Eye;
  private lastValid = -Infinity;
  private lastUpdate: number | null = null;
  private lastObservation = -Infinity;
  private reason = 'Waiting for a valid face';
  raw: Eye | null = null;

  constructor(private center: Eye) {
    this.filtered = { ...center };
    this.target = { ...center };
  }

  accept(eye: Eye, timestamp: number, now: number): boolean {
    if (timestamp <= this.lastObservation || timestamp > now || now - timestamp > 300) return false;
    this.lastObservation = timestamp;
    this.lastValid = timestamp;
    this.target = { ...eye };
    this.raw = { ...eye };
    this.reason = '';
    return true;
  }

  reject(reason: string): void {
    this.reason = reason;
  }

  update(now: number): { eye: Eye; state: string; age: number } {
    const age = now - this.lastValid;
    const elapsed = this.lastUpdate === null ? 0 : Math.max(0, now - this.lastUpdate);
    this.lastUpdate = now;
    const returning = age > 500;
    const target = returning ? this.center : this.target;
    const xy = 1 - Math.exp(-elapsed / (returning ? 250 : 65));
    const z = 1 - Math.exp(-elapsed / (returning ? 250 : 120));
    this.filtered.x += (target.x - this.filtered.x) * xy;
    this.filtered.y += (target.y - this.filtered.y) * xy;
    this.filtered.z += (target.z - this.filtered.z) * z;
    const state = this.reason || age > 300
      ? `Tracking lost: ${this.reason || 'stale frames'} (${returning ? 'returning to center' : 'holding view'})`
      : 'Tracking';
    return { eye: { ...this.filtered }, state, age };
  }
}
