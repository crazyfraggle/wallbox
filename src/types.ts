export interface Eye {
  x: number;
  y: number;
  z: number;
}

export interface Geometry {
  width: number;
  height: number;
  cameraHeight: number;
  distance: number;
  ipd: number;
}

export interface Observation {
  u: number;
  v: number;
  separation: number;
  width: number;
  height: number;
  timestamp: number;
}

export interface Calibration {
  version: 1;
  geometry: Geometry;
  reference: Observation;
  deviceId: string;
  displayWidth: number;
  displayHeight: number;
  verified: boolean;
}

export type WorkerRequest =
  | { type: 'init'; base: string }
  | { type: 'frame'; image: ImageBitmap; timestamp: number };

export type WorkerReply =
  | { type: 'ready'; delegate: string }
  | { type: 'result'; observation: Observation | null; timestamp: number; reason: string }
  | { type: 'error'; message: string };

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
