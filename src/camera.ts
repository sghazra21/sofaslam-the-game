import { PoseLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import wasmBinaryPath from '../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';

const MODEL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const HIPS = [23, 24] as const;

/** Reports the sideways hip position of each person seen, up to 20 times a second. Returns a stop function. */
export async function trackBodies(video: HTMLVideoElement, seen: (hips: number[]) => void): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
  const off = () => {
    for (const track of stream.getTracks()) track.stop();
    video.srcObject = null;
  };
  try {
    video.srcObject = stream;
    await video.play();
    const pose = await PoseLandmarker.createFromOptions(
      { wasmLoaderPath, wasmBinaryPath },
      { baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' }, runningMode: 'VIDEO', numPoses: 2 },
    );
    // shortcut: runs on the page's main thread; move to a worker if it makes the game stutter.
    const timer = setInterval(() => {
      if (video.readyState < 2) return;
      const { landmarks } = pose.detectForVideo(video, performance.now());
      const people = landmarks.map((points) => HIPS.map((i) => points[i]!));
      seen(people.filter((hips) => hips.every((h) => (h.visibility ?? 1) > 0.5)).map(([a, b]) => (a!.x + b!.x) / 2));
    }, 50);
    return () => {
      clearInterval(timer);
      pose.close();
      off();
    };
  } catch (error) {
    off();
    throw error;
  }
}
