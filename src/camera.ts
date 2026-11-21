import { errorMessage } from './types';

export async function openCamera(video: HTMLVideoElement, deviceId: string, signal: AbortSignal): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Camera access requires a supported browser on HTTPS or localhost.');
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 },
      },
    });
  } catch (error) {
    throw new Error(`Camera could not start: ${errorMessage(error)}. Allow camera permission or use simulation.`);
  }
  if (signal.aborted) {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error('Camera start cancelled.');
  }
  video.srcObject = stream;
  let onAbort: () => void = () => {};
  try {
    await new Promise<void>((resolve, reject) => {
      onAbort = () => reject(new Error('Camera start cancelled.'));
      signal.addEventListener('abort', onAbort, { once: true });
      void video.play().then(resolve, reject);
    });
    return stream;
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    video.pause();
    video.srcObject = null;
    throw new Error(`Camera video could not play: ${errorMessage(error)}`);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}
