import { expect, test } from '@playwright/test';

function syntheticCamera(): void {
  navigator.mediaDevices.getUserMedia = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext('2d')!;
    let tick = 0;
    const timer = setInterval(() => {
      ctx.fillStyle = tick++ % 2 ? '#222' : '#333';
      ctx.fillRect(0, 0, 640, 480);
    }, 33);
    const stream = canvas.captureStream(30);
    const track = stream.getVideoTracks()[0];
    const getSettings = track.getSettings.bind(track);
    track.getSettings = () => ({ ...getSettings(), deviceId: 'synthetic-camera' });
    const originalStop = track.stop.bind(track);
    track.stop = () => { clearInterval(timer); originalStop(); };
    return stream;
  };
}

test('simulation renders without camera access, with controls and validation', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.locator('#status')).toContainText('Simulation');
  await page.locator('#showDebug').check();
  await page.locator('#simX').fill('0.1');
  await expect(page.locator('#debug')).toContainText('View (m): 0.100');
  await page.locator('#animate').check();
  await page.waitForTimeout(150);
  await expect(page.locator('#debug')).not.toContainText('View (m): 0.100, 0.000');
  await page.locator('#toggle').click();
  await expect(page.locator('#panel')).toBeHidden();
  await page.keyboard.press('h');
  await expect(page.locator('#panel')).toBeVisible();
  await page.locator('#ipd').fill('1');
  await page.locator('#width').click();
  await expect(page.locator('#message')).toContainText('realistic');
  await expect(page.locator('#capture')).toBeDisabled();
  await expect(page.locator('#live')).toBeDisabled();
  expect(errors).toEqual([]);
});

test('denied camera access is explicit and restartable', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Test denied', 'NotAllowedError'));
  });
  await page.goto('/');
  await page.locator('#start').click();
  await expect(page.locator('#message')).toContainText('Allow camera permission');
  await expect(page.locator('#start')).toBeEnabled();
  await expect(page.locator('#stop')).toBeDisabled();
  await expect(page.locator('#status')).toContainText('Simulation');
});

test('fullscreen requires explicit physical-display confirmation and exits safely', async ({ page }) => {
  await page.goto('/');
  await page.locator('#displayConfirmed').check();
  await page.locator('#fullscreen').click();
  await expect(page.locator('#fullscreen')).toHaveText('Exit fullscreen');
  await expect(page.locator('#displayConfirmed')).not.toBeChecked();
  await expect(page.locator('#message')).toContainText('Confirm');
  await page.locator('#fullscreen').click();
  await expect(page.locator('#fullscreen')).toHaveText('Enter fullscreen');
  await expect(page.locator('#status')).toContainText('not physically calibrated');
});

test('real local model runs in a worker, returns no-face observations, and stops/restarts', async ({ browser, baseURL }) => {
  test.setTimeout(90000);
  const context = await browser.newContext({
    permissions: ['camera'],
  });
  const page = await context.newPage();
  const errors: string[] = [];
  const externalRequests: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (!request.url().startsWith(baseURL!) && !request.url().startsWith('blob:')) externalRequests.push(request.url());
  });
  // Synthetic camera data, not a real person or a substitute for hardware acceptance.
  await page.addInitScript(syntheticCamera);
  await page.goto(baseURL!);
  await page.locator('#showDebug').check();
  await page.locator('#start').click();
  await expect(page.locator('#message')).toContainText('Camera ready', { timeout: 40000 });
  await expect(page.locator('#debug')).toContainText('No face detected', { timeout: 20000 });
  await expect(page.locator('#debug')).not.toContainText('Inference: 0.0 Hz');
  await page.locator('#stop').click();
  await expect(page.locator('#start')).toBeEnabled();
  await expect(page.locator('#preview video')).toHaveCount(0);
  await expect(page.locator('#debug')).toContainText('Delegate: none');
  await page.locator('#start').click();
  await expect(page.locator('#message')).toContainText('Camera ready', { timeout: 40000 });
  await page.locator('#stop').click();
  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
  await context.close();
});

test('calibration drives the movement check, persists safely, and invalidates on geometry changes', async ({ page }) => {
  await page.addInitScript(syntheticCamera);
  await page.addInitScript(() => {
    const eye = { x: 0, y: 0, z: 0.6 };
    window.addEventListener('synthetic-move', () => { eye.x = 0.1; eye.y = 0.05; eye.z = 0.8; });
    class SyntheticWorker {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onerror = null;
      stopped = false;
      postMessage(request: { type: string; image?: ImageBitmap; timestamp?: number }): void {
        const timestamp = request.timestamp ?? 0;
        const data = request.type === 'init'
          ? { type: 'ready', delegate: 'Synthetic observations (UI test only)' }
          : {
            type: 'result', timestamp, reason: '',
            observation: {
              u: 320 - 600 * eye.x / eye.z,
              v: 240 + 600 * (0.165 - eye.y) / eye.z,
              separation: 600 * 0.063 / eye.z, width: 640, height: 480, timestamp,
            },
          };
        request.image?.close();
        queueMicrotask(() => {
          if (!this.stopped) this.onmessage?.({ data });
        });
      }
      terminate(): void { this.stopped = true; }
    }
    Object.defineProperty(window, 'Worker', { value: SyntheticWorker });
  });
  await page.goto('/');
  await page.locator('#start').click();
  await expect(page.locator('#message')).toContainText('Camera ready');
  await page.locator('#fullscreen').click();
  await page.locator('#displayConfirmed').check();
  await page.locator('#capture').click();
  await expect(page.locator('#message')).toContainText('Reference captured', { timeout: 10000 });
  await expect(page.locator('#status')).toContainText('Movement-check preview (unverified)');
  await page.locator('#showDebug').check();
  await page.evaluate(() => window.dispatchEvent(new Event('synthetic-move')));
  await expect(page.locator('#debug')).toContainText('Raw (m): 0.100, 0.050, 0.800');
  await page.locator('#verified').check();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('wallbox-calibration-v1')!));
  expect(saved.verified).toBe(true);
  expect(saved.reference.separation).toBeCloseTo(63);
  await expect(page.locator('#status')).toContainText('Head tracking | Tracking');
  await page.locator('#fullscreen').click();
  await expect(page.locator('#live')).not.toBeChecked();
  await page.reload();
  await expect(page.locator('#message')).toContainText('Saved reference loaded');
  await expect(page.locator('#displayConfirmed')).not.toBeChecked();
  await expect(page.locator('#live')).toBeDisabled();
  await page.locator('#start').click();
  await expect(page.locator('#message')).toContainText('Camera ready');
  await page.locator('#fullscreen').click();
  await page.locator('#displayConfirmed').check();
  await page.locator('#width').fill('1');
  await page.locator('#height').click();
  await expect(page.locator('#message')).toContainText('realistic');
  await page.locator('#displayConfirmed').check();
  await expect(page.locator('#capture')).toBeDisabled();
  await expect(page.locator('#live')).toBeDisabled();
  await expect(page.locator('#verified')).not.toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('wallbox-calibration-v1'))).toBeNull();
  await page.locator('#stop').click();
});

test('stopping pending permission releases a stream even if permission resolves later', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise((resolve) => {
      window.addEventListener('resolve-permission', () => {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        const stream = canvas.captureStream();
        const track = stream.getVideoTracks()[0];
        const stop = track.stop.bind(track);
        track.stop = () => { document.body.dataset.trackStopped = 'true'; stop(); };
        resolve(stream);
      }, { once: true });
    });
  });
  await page.goto('/');
  await page.locator('#start').click();
  await expect(page.locator('#stop')).toBeEnabled();
  await page.locator('#stop').click();
  await page.evaluate(() => window.dispatchEvent(new Event('resolve-permission')));
  await expect(page.locator('body')).toHaveAttribute('data-track-stopped', 'true');
  await expect(page.locator('#start')).toBeEnabled();
  await expect(page.locator('#message')).toContainText('Camera stopped');
});
