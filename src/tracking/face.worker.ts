/// <reference lib="webworker" />
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { errorMessage, type WorkerReply, type WorkerRequest } from '../types';
import { observeFace } from './eye-position';

const scope = self as DedicatedWorkerGlobalScope;
let detector: FaceLandmarker | null = null;
const reply = (message: WorkerReply) => scope.postMessage(message);

scope.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  if (data.type === 'init') {
    try {
      const files = await FilesetResolver.forVisionTasks(`${data.base}mediapipe/wasm`, true);
      const options = {
        runningMode: 'VIDEO' as const,
        numFaces: 1,
        minFaceDetectionConfidence: 0.6,
        minFacePresenceConfidence: 0.6,
        minTrackingConfidence: 0.6,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      };
      let delegate = 'GPU';
      try {
        detector = await FaceLandmarker.createFromOptions(files, {
          ...options,
          baseOptions: { modelAssetPath: `${data.base}mediapipe/face_landmarker.task`, delegate: 'GPU' },
        });
      } catch (error) {
        console.warn('GPU initialization failed; attempting the worker CPU delegate.', error);
        delegate = `CPU (GPU unavailable: ${errorMessage(error)})`;
        detector = await FaceLandmarker.createFromOptions(files, {
          ...options,
          baseOptions: { modelAssetPath: `${data.base}mediapipe/face_landmarker.task`, delegate: 'CPU' },
        });
      }
      reply({ type: 'ready', delegate });
    } catch (error) {
      reply({ type: 'error', message: `Local face model could not initialize: ${errorMessage(error)}. Run npm run setup and use a supported desktop Chromium browser.` });
    }
    return;
  }
  try {
    if (!detector) throw new Error('Face detector is not initialized.');
    const result = detector.detectForVideo(data.image, data.timestamp);
    const face = result.faceLandmarks[0];
    const observation = face ? observeFace(face, data.image.width, data.image.height, data.timestamp) : null;
    reply({
      type: 'result', observation, timestamp: data.timestamp,
      reason: face ? 'Face turned, tilted, too small, or occluded' : 'No face detected',
    });
  } catch (error) {
    reply({ type: 'error', message: `Face inference failed: ${errorMessage(error)}` });
  } finally {
    data.image.close();
  }
};
