import './styles.css';
import { captureReference, defaults, loadCalibration, saveCalibration, storageKey, validateGeometry } from './calibration';
import { DisplayScene } from './rendering/scene';
import { simulatedEye } from './simulation';
import { estimateEye, validView } from './tracking/eye-position';
import { ViewFilter } from './tracking/filter';
import { Tracker } from './tracking/tracker';
import { errorMessage, type Calibration, type Eye, type Geometry, type Observation } from './types';

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <div id="stage"></div>
  <div id="crosshair" hidden></div>
  <aside id="panel" aria-label="Wallbox controls">
    <h1>Wallbox</h1>
    <p>A window into depth. One viewer, an ordinary webcam, and a fixed 3D scene. Camera processing stays on this device.</p>
    <div class="buttons"><button id="fullscreen">Enter fullscreen</button><button id="stop" disabled>Stop camera</button></div>
    <h2>1. Display geometry</h2>
    <p>Measure the visible screen, not its bezel. Camera centered above it, facing straight out.</p>
    <label>Screen width (cm)<input id="width" type="number" min="15" max="200" step="0.1" value="53"></label>
    <label>Screen height (cm)<input id="height" type="number" min="10" max="150" step="0.1" value="30"></label>
    <label>Camera above screen (cm)<input id="cameraHeight" type="number" min="0" max="20" step="0.1" value="1.5"></label>
    <label>Reference distance (cm)<input id="distance" type="number" min="30" max="150" step="1" value="60"></label>
    <label>Approx. eye spacing (mm)<input id="ipd" type="number" min="40" max="85" step="1" value="63"></label>
    <p>63 mm is only an editable estimate of eye spacing, not a measurement. Absolute depth is approximate. Numeric calibration and derived reference eye position are saved in this browser, never uploaded.</p>
    <label><span>This is the display I measured</span><input id="displayConfirmed" type="checkbox"></label>
    <h2>2. Local camera & reference</h2>
    <select id="device" aria-label="Camera"><option value="">Default camera</option></select>
    <div class="buttons"><button id="start">Start camera</button><button id="capture" disabled>Capture reference</button></div>
    <p>In fullscreen, face forward with your eye midpoint approximately at screen-center height and at the entered distance. Hold still during capture. The crosshair marks screen center; looking at it alone does not position your head.</p>
    <label><span>Show mirrored camera preview</span><input id="showPreview" type="checkbox"></label>
    <div id="preview" hidden></div>
    <h2>3. Movement check</h2>
    <p>After capture, move left/right, up/down, and closer/farther while facing forward. The viewpoint should follow your head, revealing the proper side of the fixed object. If direction or scale is wrong, recapture or adjust measurements.</p>
    <label><span>I checked direction and depth</span><input id="verified" type="checkbox" disabled></label>
    <label><span>Use head tracking</span><input id="live" type="checkbox" disabled></label>
    <h2>Simulation (no camera needed)</h2>
    <label><span>Animate viewpoint</span><input id="animate" type="checkbox"></label>
    <label>Horizontal (m)<input id="simX" type="range" min="-0.3" max="0.3" step="0.005" value="0"></label>
    <label>Vertical (m)<input id="simY" type="range" min="-0.2" max="0.2" step="0.005" value="0"></label>
    <label>Distance (m)<input id="simZ" type="range" min="0.3" max="1.5" step="0.01" value="0.6"></label>
    <label><span>Small front-of-screen object</span><input id="protrusion" type="checkbox" checked></label>
    <label><span>Diagnostics</span><input id="showDebug" type="checkbox"></label>
    <pre id="debug" hidden></pre>
    <div id="message" role="alert"></div>
    <p>Motion parallax, not stereo or a hologram. Modest head translation works best. Press H to hide controls.</p>
  </aside>
  <button id="toggle" aria-controls="panel" aria-expanded="true">Hide controls</button>
  <div id="status" role="status">Simulation - no camera required</div>
`;

function element<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}
const input = (id: string) => element<HTMLInputElement>(id);
const button = (id: string) => element<HTMLButtonElement>(id);
let geometry = { ...defaults };
let calibration: Calibration | null = null;
let filter = new ViewFilter({ x: 0, y: 0, z: geometry.distance });
let tracker: Tracker | null = null;
let cameraReady = false;
let starting = false;
let measurementsValid = true;
let scene: DisplayScene | null = null;
let renderId = 0;
let capturing = false;
let captureTimer = 0;
let samples: Observation[] = [];
let latestObservationTime = -Infinity;
let inferenceHz = 0;
let lastDisplay = '';

function message(text: string): void {
  element('message').textContent = text;
}

function report(error: unknown): void {
  console.error(error);
  message(errorMessage(error));
}

function run(action: () => void | Promise<void>): () => void {
  return () => {
    try {
      void Promise.resolve(action()).catch(report);
    } catch (error) {
      report(error);
    }
  };
}

function centered(): Eye {
  return { x: 0, y: 0, z: geometry.distance };
}

function cancelCapture(): void {
  capturing = false;
  clearTimeout(captureTimer);
  samples = [];
  button('capture').textContent = 'Capture reference';
}

function eligible(): boolean {
  return measurementsValid && cameraReady && document.fullscreenElement !== null && input('displayConfirmed').checked;
}

function controls(): void {
  button('start').disabled = starting || cameraReady;
  button('stop').disabled = !tracker;
  element<HTMLSelectElement>('device').disabled = starting || cameraReady;
  button('capture').disabled = !eligible() || capturing;
  input('verified').disabled = !eligible() || !calibration;
  input('live').disabled = !eligible() || !calibration;
  element('crosshair').hidden = !document.fullscreenElement || !cameraReady;
}

function disarm(text?: string): void {
  input('live').checked = false;
  cancelCapture();
  controls();
  if (text) message(text);
}

function invalidate(text: string): void {
  calibration = null;
  input('verified').checked = false;
  disarm(text);
  try {
    localStorage.removeItem(storageKey);
  } catch (error) {
    report(new Error(`${text} Could not remove saved calibration: ${errorMessage(error)}`));
  }
}

function configureScene(): void {
  scene?.configure(geometry, input('protrusion').checked);
}

try {
  calibration = loadCalibration();
  if (calibration) {
    geometry = { ...calibration.geometry };
    for (const key of Object.keys(geometry) as (keyof Geometry)[]) {
      input(key).value = String(geometry[key] * (key === 'ipd' ? 1000 : 100));
    }
    input('simZ').value = String(geometry.distance);
    input('verified').checked = calibration.verified;
    message('Saved reference loaded. Start its camera, enter fullscreen, and confirm the measured display before using it.');
  }
} catch (error) {
  report(error);
}

try {
  scene = new DisplayScene(element('stage'));
  configureScene();
  scene.renderer.domElement.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    stopCamera();
    cancelAnimationFrame(renderId);
    message('Graphics context lost. Reload the page to restore rendering.');
  });
} catch (error) {
  report(new Error(`3D rendering could not start: ${errorMessage(error)}. Use a WebGL-enabled desktop browser.`));
}

filter = new ViewFilter(centered());

function onObservation(observation: Observation | null, timestamp: number, reason: string): void {
  const now = performance.now();
  if (timestamp <= latestObservationTime || timestamp > now || now - timestamp > 300) {
    filter.reject('Inference is stale; no queued frames are used');
    return;
  }
  if (Number.isFinite(latestObservationTime)) {
    inferenceHz = 0.8 * inferenceHz + 0.2 * 1000 / (timestamp - latestObservationTime);
  }
  latestObservationTime = timestamp;
  if (!observation) {
    filter.reject(reason);
    if (capturing) samples = [];
    return;
  }
  if (capturing) {
    samples.push(observation);
    if (samples.length >= 20 && timestamp - samples[0].timestamp >= 700) {
      try {
        const reference = captureReference(samples);
        calibration = {
          version: 1, geometry: { ...geometry }, reference,
          deviceId: tracker!.deviceId,
          displayWidth: innerWidth, displayHeight: innerHeight, verified: false,
        };
        filter = new ViewFilter(centered());
        input('verified').checked = false;
        input('live').checked = true;
        saveCalibration(calibration);
        message('Reference captured. Movement-check preview is active. Check directions and depth, then confirm above.');
      } catch (error) {
        report(error);
        input('live').checked = false;
      } finally {
        cancelCapture();
        controls();
      }
    }
  }
  if (calibration) {
    try {
      const eye = estimateEye(calibration, observation);
      if (validView(eye)) filter.accept(eye, timestamp, now);
      else filter.reject('Viewpoint outside the supported range');
    } catch (error) {
      invalidate(errorMessage(error));
    }
  }
}

async function startCamera(): Promise<void> {
  if (tracker) return;
  const current = new Tracker(
    (observation, timestamp, reason) => {
      if (tracker === current) onObservation(observation, timestamp, reason);
    },
    (text) => {
      if (tracker === current) {
        stopCamera();
        message(text);
      }
    },
  );
  tracker = current;
  starting = true;
  latestObservationTime = -Infinity;
  inferenceHz = 0;
  message('Requesting camera permission and loading the local face model. Stop camera cancels this operation.');
  controls();
  try {
    await current.start(element<HTMLSelectElement>('device').value);
    if (tracker !== current) return;
    cameraReady = true;
    starting = false;
    element('preview').append(current.video);
    const devices = await navigator.mediaDevices.enumerateDevices();
    if (tracker !== current) return;
    const select = element<HTMLSelectElement>('device');
    select.replaceChildren(new Option('Default camera', ''));
    for (const device of devices.filter((d) => d.kind === 'videoinput')) {
      select.add(new Option(device.label || 'Camera', device.deviceId));
    }
    select.value = current.deviceId;
    if (calibration && (calibration.deviceId !== current.deviceId
      || calibration.reference.width !== current.video.videoWidth
      || calibration.reference.height !== current.video.videoHeight)) {
      invalidate('Camera or resolution differs from the saved reference. Capture a new reference.');
    } else {
      message(`Camera ready. ${current.delegate}. Enter fullscreen, confirm the display, then capture or use the saved reference.`);
    }
    controls();
  } catch (error) {
    if (tracker !== current) return;
    stopCamera();
    report(error);
  }
}

function stopCamera(): void {
  tracker?.stop();
  tracker = null;
  starting = false;
  cameraReady = false;
  filter = new ViewFilter(centered());
  disarm();
}

button('start').addEventListener('click', run(startCamera));
button('stop').addEventListener('click', () => {
  stopCamera();
  message('Camera stopped. Simulation is active.');
});

button('capture').addEventListener('click', run(() => {
  if (!eligible()) throw new Error('Enter fullscreen and confirm your measured display before capture.');
  validateGeometry(geometry);
  if (Math.abs((geometry.width / geometry.height) / (innerWidth / innerHeight) - 1) > 0.08) {
    throw new Error('Measured screen aspect ratio differs from fullscreen. Measure the visible width/height of this display.');
  }
  capturing = true;
  samples = [];
  input('live').checked = false;
  button('capture').textContent = 'Hold still...';
  message('Capturing reference. Face forward at screen-center height and your measured distance.');
  captureTimer = window.setTimeout(() => {
    cancelCapture();
    controls();
    message('Could not capture a stable reference. Check lighting, face forward, hold still, and try again.');
  }, 7000);
  controls();
}));

for (const key of Object.keys(defaults) as (keyof Geometry)[]) {
  input(key).addEventListener('change', run(() => {
    measurementsValid = false;
    input('displayConfirmed').checked = false;
    invalidate('Measurements changed. A new reference and movement check are required.');
    const candidate: Geometry = {
      width: input('width').valueAsNumber / 100,
      height: input('height').valueAsNumber / 100,
      cameraHeight: input('cameraHeight').valueAsNumber / 100,
      distance: input('distance').valueAsNumber / 100,
      ipd: input('ipd').valueAsNumber / 1000,
    };
    validateGeometry(candidate);
    geometry = candidate;
    measurementsValid = true;
    input('simZ').value = String(geometry.distance);
    filter = new ViewFilter(centered());
    configureScene();
    controls();
  }));
}

input('displayConfirmed').addEventListener('change', () => {
  if (!input('displayConfirmed').checked) disarm('Confirm the measured display before using head tracking.');
  else if (calibration && document.fullscreenElement
    && (calibration.displayWidth !== innerWidth || calibration.displayHeight !== innerHeight)) {
    invalidate('Fullscreen dimensions differ from the saved display. Recalibrate.');
  }
  controls();
});

input('verified').addEventListener('change', run(() => {
  if (!calibration || !eligible()) throw new Error('Capture a reference on the confirmed fullscreen display first.');
  calibration.verified = input('verified').checked;
  saveCalibration(calibration);
  message(calibration.verified ? 'Movement check confirmed. Hide the controls to enjoy the illusion.' : 'Movement-check preview: calibration is not verified.');
}));

input('live').addEventListener('change', () => {
  if (input('live').checked && (!eligible() || !calibration)) disarm('Capture a reference on the confirmed fullscreen display first.');
});
input('protrusion').addEventListener('change', configureScene);
input('showPreview').addEventListener('change', () => {
  element('preview').hidden = !input('showPreview').checked;
});
input('showDebug').addEventListener('change', () => {
  element('debug').hidden = !input('showDebug').checked;
});
button('fullscreen').addEventListener('click', run(async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
}));
document.addEventListener('fullscreenchange', () => {
  button('fullscreen').textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen';
  input('displayConfirmed').checked = false;
  disarm(document.fullscreenElement
    ? 'Confirm this is the measured display. Fullscreen alone does not identify the physical screen.'
    : 'Fullscreen exited. Head tracking paused; simulation is not physically calibrated.');
});
window.addEventListener('resize', () => {
  if (document.fullscreenElement && calibration
    && (calibration.displayWidth !== innerWidth || calibration.displayHeight !== innerHeight)) {
    input('displayConfirmed').checked = false;
    disarm('Display dimensions changed. Confirm the display and recalibrate.');
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopCamera();
});

function togglePanel(): void {
  const panel = element('panel');
  panel.hidden = !panel.hidden;
  button('toggle').textContent = panel.hidden ? 'Show controls' : 'Hide controls';
  button('toggle').setAttribute('aria-expanded', String(!panel.hidden));
}
button('toggle').addEventListener('click', togglePanel);
document.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() === 'h' && !(event.target instanceof HTMLInputElement)
    && !(event.target instanceof HTMLSelectElement)) togglePanel();
});

function render(now: number): void {
  const result = filter.update(now);
  const live = input('live').checked && eligible() && calibration !== null;
  const eye = live ? result.eye : simulatedEye(
    geometry.distance, input('simX').valueAsNumber, input('simY').valueAsNumber,
    input('simZ').valueAsNumber, input('animate').checked ? now : undefined,
  );
  try {
    scene?.render(geometry, eye);
  } catch (error) {
    stopCamera();
    report(new Error(`Rendering stopped: ${errorMessage(error)}`));
    return;
  }
  const status = live
    ? `${calibration!.verified ? 'Head tracking' : 'Movement-check preview (unverified)'} | ${result.state}`
    : `Simulation - ${document.fullscreenElement ? 'synthetic viewer' : 'windowed view is not physically calibrated'}`;
  if (status !== lastDisplay) {
    element('status').textContent = status;
    lastDisplay = status;
  }
  if (input('showDebug').checked) {
    const format = (value: Eye | null) => value ? [value.x, value.y, value.z].map((v) => v.toFixed(3)).join(', ') : 'none';
    element('debug').textContent = `View (m): ${format(eye)}\nRaw (m): ${format(filter.raw)}\nFiltered (m): ${format(result.eye)}\nState: ${result.state}\nInference: ${inferenceHz.toFixed(1)} Hz\nResult age: ${Number.isFinite(result.age) ? Math.round(result.age) + ' ms' : 'no result'}\nDelegate: ${tracker?.delegate || 'none'}`;
  }
  renderId = requestAnimationFrame(render);
}
controls();
renderId = requestAnimationFrame(render);
window.addEventListener('pagehide', () => {
  stopCamera();
  cancelAnimationFrame(renderId);
  scene?.dispose();
});
