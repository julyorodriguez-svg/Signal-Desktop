// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// Camera and face recognition for the lock window. Loaded on demand: the
// recognition library is large. Everything runs locally; the models come
// from the main process.

import * as faceapi from '@vladmandic/face-api';

import type { AppLockApiType, AppLockFaceNetType } from './types.std.ts';

export type FaceFrameType = Readonly<
  // 'far' is a face too small in the image to be told apart reliably
  | { kind: 'none' | 'many' | 'far' }
  | { kind: 'face'; descriptor: Array<number> }
>;

type WeightSpecsType = Parameters<typeof faceapi.tf.io.decodeWeights>[1];
type NetType = Readonly<{
  loadFromWeightMap: (weights: faceapi.tf.NamedTensorMap) => void;
}>;

const MIN_FACE_WIDTH_RATIO = 0.18;
const MIN_FACE_SCORE = 0.6;

let modelsPromise: Promise<void> | undefined;

async function loadNet(
  api: AppLockApiType,
  name: AppLockFaceNetType,
  net: NetType
): Promise<void> {
  const { specs, data } = await api.getFaceModel(name);
  const buffer = new ArrayBuffer(data.byteLength);
  new Uint8Array(buffer).set(data);
  net.loadFromWeightMap(
    faceapi.tf.io.decodeWeights(buffer, specs as WeightSpecsType)
  );
}

async function loadModels(api: AppLockApiType): Promise<void> {
  // Missing from the library's type definitions
  const tf = faceapi.tf as unknown as Readonly<{
    setBackend: (name: 'webgl' | 'cpu') => Promise<boolean>;
    ready: () => Promise<void>;
  }>;
  try {
    if (!(await tf.setBackend('webgl'))) {
      throw new Error('WebGL backend not available');
    }
  } catch {
    // Slower, but works without a GPU
    await tf.setBackend('cpu');
  }
  await tf.ready();
  await Promise.all([
    loadNet(api, 'tiny_face_detector', faceapi.nets.tinyFaceDetector),
    loadNet(api, 'face_landmark_68', faceapi.nets.faceLandmark68Net),
    loadNet(api, 'face_recognition', faceapi.nets.faceRecognitionNet),
  ]);
}

export class FaceCamera {
  readonly #api: AppLockApiType;
  readonly #video: HTMLVideoElement;
  #stream: MediaStream | undefined;

  constructor(api: AppLockApiType, video: HTMLVideoElement) {
    this.#api = api;
    this.#video = video;
  }

  // Rejects with a DOMException if the camera can't be used
  async start(): Promise<void> {
    if (this.#stream) {
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        facingMode: 'user',
      },
    });
    this.#stream = stream;
    try {
      this.#video.srcObject = stream;
      await this.#video.play();
      modelsPromise ??= loadModels(this.#api);
      await modelsPromise;
    } catch (error) {
      modelsPromise = undefined;
      this.stop();
      throw error;
    }
  }

  stop(): void {
    const stream = this.#stream;
    this.#stream = undefined;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
    this.#video.srcObject = null;
  }

  isRunning(): boolean {
    return this.#stream != null;
  }

  async read(): Promise<FaceFrameType> {
    const video = this.#video;
    if (!this.#stream || video.videoWidth === 0) {
      return { kind: 'none' };
    }

    const faces = await faceapi
      .detectAllFaces(
        video,
        new faceapi.TinyFaceDetectorOptions({
          inputSize: 320,
          scoreThreshold: MIN_FACE_SCORE,
        })
      )
      .withFaceLandmarks()
      .withFaceDescriptors();

    if (faces.length === 0) {
      return { kind: 'none' };
    }
    if (faces.length > 1) {
      return { kind: 'many' };
    }
    const [face] = faces;
    if (
      !face ||
      face.detection.box.width < video.videoWidth * MIN_FACE_WIDTH_RATIO
    ) {
      return { kind: 'far' };
    }
    return { kind: 'face', descriptor: Array.from(face.descriptor) };
  }
}

export function faceDistance(
  a: ReadonlyArray<number>,
  b: ReadonlyArray<number>
): number {
  return faceapi.euclideanDistance(Array.from(a), Array.from(b));
}
