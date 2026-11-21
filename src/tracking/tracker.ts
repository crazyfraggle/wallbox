import { openCamera } from '../camera';
import { errorMessage, type Observation, type WorkerReply, type WorkerRequest } from '../types';

export class Tracker {
  readonly video = document.createElement('video');
  delegate = '';
  deviceId = '';
  private worker: Worker | null = null;
  private stream: MediaStream | null = null;
  private stopped = false;
  private busy = false;
  private raf = 0;
  private lastVideoTime = -1;
  private initializationReject: ((error: Error) => void) | null = null;
  private abort = new AbortController();

  constructor(
    private onResult: (observation: Observation | null, timestamp: number, reason: string) => void,
    private onError: (message: string) => void,
  ) {
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.setAttribute('aria-label', 'Mirrored local camera preview');
  }

  async start(deviceId: string): Promise<void> {
    this.stream = await openCamera(this.video, deviceId, this.abort.signal);
    if (this.stopped) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.video.srcObject = null;
      throw new Error('Camera start cancelled.');
    }
    this.deviceId = this.stream.getVideoTracks()[0].getSettings().deviceId || deviceId;
    this.stream.getVideoTracks()[0].addEventListener('ended', () => {
      if (!this.stopped) this.onError('Camera disconnected or permission revoked. Restart the camera.');
    });
    this.worker = new Worker(new URL('./face.worker.ts', import.meta.url), { type: 'module' });
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => fail('Face model initialization timed out. Check local assets and browser support.'), 30000);
      const fail = (message: string) => {
        clearTimeout(timer);
        this.initializationReject = null;
        reject(new Error(message));
      };
      this.initializationReject = (error) => fail(error.message);
      this.worker!.onerror = (event) => {
        if (this.initializationReject) fail(`Face worker failed: ${event.message}`);
        else this.onError(`Face worker failed: ${event.message}`);
      };
      this.worker!.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
        if (data.type === 'ready') {
          clearTimeout(timer);
          this.initializationReject = null;
          this.delegate = data.delegate;
          resolve();
        } else if (data.type === 'error') {
          this.busy = false;
          if (this.initializationReject) fail(data.message);
          else this.onError(data.message);
        } else {
          this.busy = false;
          this.onResult(data.observation, data.timestamp, data.reason);
        }
      };
      this.post({ type: 'init', base: new URL(import.meta.env.BASE_URL, location.href).href });
    });
    if (!this.stopped) this.pump();
  }

  private post(request: WorkerRequest, transfer: Transferable[] = []): void {
    this.worker?.postMessage(request, transfer);
  }

  private pump = (): void => {
    if (this.stopped) return;
    this.raf = requestAnimationFrame(this.pump);
    if (this.busy || this.video.readyState < 2 || this.video.currentTime === this.lastVideoTime) return;
    this.busy = true;
    this.lastVideoTime = this.video.currentTime;
    const timestamp = performance.now();
    void createImageBitmap(this.video).then((image) => {
      if (this.stopped) {
        image.close();
        return;
      }
      try {
        this.post({ type: 'frame', image, timestamp }, [image]);
      } catch (error) {
        image.close();
        this.busy = false;
        this.onError(`Could not transfer camera frame: ${errorMessage(error)}`);
      }
    }, (error: unknown) => {
      this.busy = false;
      if (!this.stopped) this.onError(`Could not read camera frame: ${errorMessage(error)}`);
    });
  };

  stop(): void {
    this.stopped = true;
    this.abort.abort();
    cancelAnimationFrame(this.raf);
    this.initializationReject?.(new Error('Camera start cancelled.'));
    this.worker?.terminate();
    this.worker = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.pause();
    this.video.srcObject = null;
    this.video.remove();
  }
}
