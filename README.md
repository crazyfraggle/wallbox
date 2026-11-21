# Wallbox

A local-only browser experiment in **head-coupled perspective**: a stationary
3D scene rendered as though the screen were a window. An ordinary webcam
estimates one viewer's eye midpoint; an off-axis camera supplies motion parallax.
This is not stereoscopic 3D, a hologram, or a multi-viewer display.

## Run

Use a recent Node.js release supported by Vite, and desktop Chromium with WebGL,
WebAssembly, workers, and camera access enabled.

```sh
npm ci
npm run setup
npm run dev
```

Open the printed localhost URL. Simulation works immediately without camera
permission. Use the sliders or animated viewpoint; the scene itself never rotates
with the viewer. Turn on the small front-of-screen ring to compare depth effects.

`npm run setup` copies the pinned MediaPipe runtime/WASM from the installed
package and downloads the versioned Face Landmarker model, verifying its SHA-256.
Generated assets are ignored by git; rerun setup after a fresh checkout or
dependency update. All assets are subsequently served locally. The app sends
no camera images, landmarks, or measurements to external services.

For a production build, run `npm run build` after setup, then `npm run preview`.
Serve `dist/` on HTTPS (or localhost) for camera access. There is no backend.

## Calibrate

1. Center the webcam above the display, approximately parallel to the screen.
   Measure the visible screen width/height and lens height above its upper edge.
2. Enter the measurements and an eye-to-screen reference distance. Enter an
   approximate distance between eye centers if known; the default 63 mm is an
   estimate, not measured personal data. These values control metric scale.
3. Enter fullscreen on that display and confirm that it is the measured screen.
   Start the camera. Camera permission is requested only on this action.
4. Face forward with your eye midpoint near screen-center height at the entered
   distance. Looking at the center crosshair is not the same as putting your eyes
   there. Capture a stable reference while holding still.
5. The movement-check preview activates. Move sideways and vertically, then
   closer/farther, keeping your face mostly forward. Check direction and scale
   before checking **I checked direction and depth**.
6. Hide the controls with H or the button. If the preview is backwards or unstable,
   do not confirm it: check alignment/measurements and recapture.

Only numeric calibration/settings and the derived reference eye midpoint/spacing
are saved in this browser's localStorage; camera frames and full facial landmark
arrays are never stored. The camera's device ID is
saved to detect a different camera, and is not sent elsewhere. You must confirm
the physical display again after entering fullscreen or reloading. Changing
measurements, cameras, or capture resolution requires a new reference. Exiting
fullscreen pauses tracking. Moving the browser to another monitor requires
recalibration even if its pixel dimensions happen to match.

Stop camera cancels pending startup and releases the worker/stream. Hiding the
tab also stops it; restart explicitly when returning. Camera/model/graphics
errors appear in the controls. Diagnostics show raw and filtered positions,
tracking state, inference rate, result age, and the selected inference delegate.

## What is approximate

The screen is `z = 0`, the viewer is on positive `z`, and the fixed scene is
mostly on negative `z`. The camera retains screen-aligned axes, with its
asymmetric frustum recomputed from physical screen corners and the eye midpoint.
Screen-plane reference points therefore stay fixed under viewer movement.

Eye separation at the entered reference distance sets an approximate focal
length. Changes in separation estimate distance; camera height and reference
ray corrections map the eye midpoint into screen coordinates. Landmark `z` is
not treated as measured depth. Unmirrored camera image-right maps to display-left;
only the optional preview is CSS-mirrored. Small head translations while facing forward
work best. Large yaw/roll, glasses/occlusion, lens distortion, a tilted camera,
incorrect eye spacing, and lighting can defeat the estimate. Unreliable or stale
observations trigger a brief hold, then a smooth return to center.

A cyclopean eye midpoint cannot deliver different images to two eyes. The
screen's physical edges also limit protruding objects: the small ring stays
near the center to avoid strong contradictory edge occlusion.

## Checks

```sh
npm test
npm run lint
npm run build
npm exec playwright install chromium
npm run test:browser
```

Unit tests exercise off-axis projection, calibration/metric reconstruction,
observation validation, and tracking-loss filtering. Browser checks cover
simulation, camera errors, local inference assets, and UI lifecycle. Automated
checks cannot establish subjective depth quality or real webcam accuracy:
perform the movement check on the intended laptop/monitor.

## Third-party assets

- Three.js: MIT, https://github.com/mrdoob/three.js
- MediaPipe Tasks Vision: Apache-2.0,
  https://github.com/google-ai-edge/mediapipe
- Face Landmarker float16 model, version 1:
  https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
  (Google MediaPipe model; see the task documentation/model card for usage terms:
  https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker).
- Accepted model SHA-256:
  `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`

The setup script writes asset provenance alongside generated runtime assets.
Preserve applicable third-party notices when distributing a build.
