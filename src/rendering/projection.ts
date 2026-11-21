import { Matrix4, PerspectiveCamera } from 'three';
import type { Eye } from '../types';

export function projection(width: number, height: number, eye: Eye, near = 0.01, far = 10): Matrix4 {
  if (![width, height, eye.x, eye.y, eye.z, near, far].every(Number.isFinite)
      || width <= 0 || height <= 0 || eye.z <= near || near <= 0 || far <= near) {
    throw new Error('Invalid screen geometry or viewpoint.');
  }
  return new Matrix4().makePerspective(
    near * (-width / 2 - eye.x) / eye.z,
    near * (width / 2 - eye.x) / eye.z,
    near * (height / 2 - eye.y) / eye.z,
    near * (-height / 2 - eye.y) / eye.z,
    near, far,
  );
}

export function applyView(camera: PerspectiveCamera, width: number, height: number, eye: Eye): void {
  camera.position.set(eye.x, eye.y, eye.z);
  camera.quaternion.identity();
  camera.projectionMatrix.copy(projection(width, height, eye));
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld();
}
