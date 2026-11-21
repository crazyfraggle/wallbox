import { createHash } from 'node:crypto';
import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = `${root}public/mediapipe`;
const modelUrl = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const expected = '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

await mkdir(target, { recursive: true });
await cp(`${root}node_modules/@mediapipe/tasks-vision/wasm`, `${target}/wasm`, { recursive: true });
await copyFile(`${root}node_modules/@mediapipe/tasks-vision/vision_bundle.js`, `${target}/vision_bundle.js`);
let bytes;
try {
  bytes = await readFile(`${target}/face_landmarker.task`);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
if (!bytes || hash(bytes) !== expected) {
  console.log('Downloading the version 1 Face Landmarker model...');
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error(`Model download failed: HTTP ${response.status}`);
  bytes = Buffer.from(await response.arrayBuffer());
  if (hash(bytes) !== expected) throw new Error('Model checksum mismatch. Assets were not accepted.');
  await writeFile(`${target}/face_landmarker.task`, bytes);
}
await writeFile(`${target}/provenance.json`, JSON.stringify({
  package: '@mediapipe/tasks-vision',
  version: JSON.parse(await readFile(`${root}node_modules/@mediapipe/tasks-vision/package.json`, 'utf8')).version,
  modelUrl,
  modelSha256: expected,
}, null, 2));
console.log('Local MediaPipe model and WASM assets are ready.');
