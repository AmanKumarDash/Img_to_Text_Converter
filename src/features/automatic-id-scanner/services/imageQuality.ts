import type { CameraOrientation } from 'react-native-vision-camera';
import type { DocumentBounds, QualityThresholds } from '../model/scannerTypes';

export interface RoiQualityResult {
  brightness: number;
  glareRatio: number;
  sharpness: number;
  isLightingOk: boolean;
  isSharpEnough: boolean;
}

export interface StabilityEvaluationResult {
  stability: number;
  sample: number[];
}

/**
 * Samples the Y (luminance) plane of a planar YUV camera frame into a compact
 * upright grayscale buffer (e.g. 120x90) directly inside a VisionCamera worklet.
 * Avoids transferring full-resolution frames across the JS bridge.
 */
export function downsampleYPlaneWorklet(
  yBytes: Uint8Array,
  planeWidth: number,
  planeHeight: number,
  bytesPerRow: number,
  orientation: CameraOrientation,
  dstW: number,
  dstH: number,
  outGray: Uint8Array
): void {
  'worklet';
  const maxSrcIdx = yBytes.length - 1;
  const srcWMinus1 = Math.max(0, planeWidth - 1);
  const srcHMinus1 = Math.max(0, planeHeight - 1);

  for (let dy = 0; dy < dstH; dy++) {
    const vNorm = (dy + 0.5) / dstH;
    const outRow = dy * dstW;

    for (let dx = 0; dx < dstW; dx++) {
      const uNorm = (dx + 0.5) / dstW;

      let sx = 0;
      let sy = 0;
      if (orientation === 'right') {
        sx = Math.floor(vNorm * srcWMinus1);
        sy = Math.floor((1.0 - uNorm) * srcHMinus1);
      } else if (orientation === 'down') {
        sx = Math.floor((1.0 - uNorm) * srcWMinus1);
        sy = Math.floor((1.0 - vNorm) * srcHMinus1);
      } else if (orientation === 'left') {
        sx = Math.floor((1.0 - vNorm) * srcWMinus1);
        sy = Math.floor(uNorm * srcHMinus1);
      } else {
        sx = Math.floor(uNorm * srcWMinus1);
        sy = Math.floor(vNorm * srcHMinus1);
      }

      if (sx < 0) sx = 0;
      else if (sx > srcWMinus1) sx = srcWMinus1;

      if (sy < 0) sy = 0;
      else if (sy > srcHMinus1) sy = srcHMinus1;

      const idx = sy * bytesPerRow + sx;
      outGray[outRow + dx] = idx >= 0 && idx <= maxSrcIdx ? yBytes[idx] : 0;
    }
  }
}

/**
 * Fallback luminance downsampler for non-planar RGBA/BGRA frames if a device
 * streams RGB instead of planar YUV.
 */
export function downsampleRgbaLuminanceWorklet(
  rgbaBytes: Uint8Array,
  srcW: number,
  srcH: number,
  bytesPerRow: number,
  orientation: CameraOrientation,
  isBgra: boolean,
  dstW: number,
  dstH: number,
  outGray: Uint8Array
): void {
  'worklet';
  const maxIdx = rgbaBytes.length - 4;
  const srcWMinus1 = Math.max(0, srcW - 1);
  const srcHMinus1 = Math.max(0, srcH - 1);

  for (let dy = 0; dy < dstH; dy++) {
    const vNorm = (dy + 0.5) / dstH;
    const outRow = dy * dstW;

    for (let dx = 0; dx < dstW; dx++) {
      const uNorm = (dx + 0.5) / dstW;

      let sx = 0;
      let sy = 0;
      if (orientation === 'right') {
        sx = Math.floor(vNorm * srcWMinus1);
        sy = Math.floor((1.0 - uNorm) * srcHMinus1);
      } else if (orientation === 'down') {
        sx = Math.floor((1.0 - uNorm) * srcWMinus1);
        sy = Math.floor((1.0 - vNorm) * srcHMinus1);
      } else if (orientation === 'left') {
        sx = Math.floor((1.0 - vNorm) * srcWMinus1);
        sy = Math.floor(uNorm * srcHMinus1);
      } else {
        sx = Math.floor(uNorm * srcWMinus1);
        sy = Math.floor(vNorm * srcHMinus1);
      }

      const idx = sy * bytesPerRow + sx * 4;
      if (idx >= 0 && idx <= maxIdx) {
        const c0 = rgbaBytes[idx];
        const g = rgbaBytes[idx + 1];
        const c2 = rgbaBytes[idx + 2];
        const r = isBgra ? c2 : c0;
        const b = isBgra ? c0 : c2;
        outGray[outRow + dx] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      } else {
        outGray[outRow + dx] = 0;
      }
    }
  }
}

/**
 * Evaluates brightness, specular glare ratio, and discrete Laplacian focus variance
 * inside the detected document Region of Interest (ROI).
 */
export function evaluateRoiQualityWorklet(
  gray: Uint8Array,
  dstW: number,
  dstH: number,
  roiX0: number,
  roiY0: number,
  roiX1: number,
  roiY1: number,
  thresholds: QualityThresholds
): RoiQualityResult {
  'worklet';
  const safeX0 = Math.max(1, Math.min(dstW - 3, roiX0));
  const safeY0 = Math.max(1, Math.min(dstH - 3, roiY0));
  const safeX1 = Math.max(safeX0 + 2, Math.min(dstW - 1, roiX1));
  const safeY1 = Math.max(safeY0 + 2, Math.min(dstH - 1, roiY1));

  let lumaSum = 0;
  let glareCount = 0;
  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;

  for (let y = safeY0; y < safeY1; y++) {
    const rowOff = y * dstW;
    for (let x = safeX0; x < safeX1; x++) {
      const idx = rowOff + x;
      const center = gray[idx];
      lumaSum += center;
      if (center >= 242) {
        glareCount++;
      }

      const lap =
        4 * center -
        gray[idx - 1] -
        gray[idx + 1] -
        gray[idx - dstW] -
        gray[idx + dstW];
      lapSum += lap;
      lapSqSum += lap * lap;
      count++;
    }
  }

  if (count === 0) {
    return {
      brightness: 0,
      glareRatio: 0,
      sharpness: 0,
      isLightingOk: false,
      isSharpEnough: false,
    };
  }

  const brightness = lumaSum / count / 255.0;
  const glareRatio = glareCount / count;
  const meanLap = lapSum / count;
  const lapVariance = Math.max(0, lapSqSum / count - meanLap * meanLap);
  const sharpness = Math.min(1.0, lapVariance / 650.0);

  const isLightingOk =
    brightness >= thresholds.minBrightness &&
    brightness <= 0.92 &&
    glareRatio <= thresholds.maxGlareRatio;
  const isSharpEnough = sharpness >= thresholds.minSharpness;

  return {
    brightness: Math.round(brightness * 1000) / 1000,
    glareRatio: Math.round(glareRatio * 1000) / 1000,
    sharpness: Math.round(sharpness * 1000) / 1000,
    isLightingOk,
    isSharpEnough,
  };
}

/**
 * Compares successive ROI subsamples and bounding-box coordinates to compute
 * frame-to-frame motion stability [0..1].
 */
export function evaluateFrameStabilityWorklet(
  gray: Uint8Array,
  dstW: number,
  dstH: number,
  roiX0: number,
  roiY0: number,
  roiX1: number,
  roiY1: number,
  prevSample: number[] | null,
  currentBounds: DocumentBounds | null,
  prevBounds: DocumentBounds | null
): StabilityEvaluationResult {
  'worklet';
  const gridW = 16;
  const gridH = 10;
  const sample: number[] = new Array(gridW * gridH);
  const spanX = Math.max(1, roiX1 - roiX0);
  const spanY = Math.max(1, roiY1 - roiY0);

  for (let gy = 0; gy < gridH; gy++) {
    const sy = Math.min(dstH - 1, roiY0 + Math.floor((gy * spanY) / gridH));
    const rowOff = sy * dstW;
    for (let gx = 0; gx < gridW; gx++) {
      const sx = Math.min(dstW - 1, roiX0 + Math.floor((gx * spanX) / gridW));
      sample[gy * gridW + gx] = gray[rowOff + sx];
    }
  }

  if (!prevSample || prevSample.length !== sample.length) {
    return { stability: 0, sample };
  }

  let diffSum = 0;
  for (let i = 0; i < sample.length; i++) {
    diffSum += Math.abs(sample[i] - prevSample[i]);
  }
  const meanPixelMotion = diffSum / sample.length / 255.0;

  let boundsShift = 0.08;
  if (prevBounds && currentBounds) {
    const dx = Math.abs(currentBounds.x - prevBounds.x);
    const dy = Math.abs(currentBounds.y - prevBounds.y);
    const dw = Math.abs(currentBounds.width - prevBounds.width);
    const dh = Math.abs(currentBounds.height - prevBounds.height);
    boundsShift = Math.max(Math.max(dx, dy), Math.max(dw, dh));
  }

  const rawStability = 1.0 - (meanPixelMotion * 5.5 + boundsShift * 4.0);
  const clamped = Math.max(0, Math.min(1, rawStability));

  return {
    stability: Math.round(clamped * 1000) / 1000,
    sample,
  };
}

/**
 * Computes a compact 4x4 normalized luminance signature (16 numbers) of the document ROI.
 * Used to detect when the front side has been flipped/replaced with the back side,
 * preventing accidental duplicate front-side captures.
 */
export function computeRoiSignatureWorklet(
  gray: Uint8Array,
  dstW: number,
  dstH: number,
  roiX0: number,
  roiY0: number,
  roiX1: number,
  roiY1: number
): number[] {
  'worklet';
  const cols = 4;
  const rows = 4;
  const bins: number[] = new Array(cols * rows);
  const spanX = Math.max(cols, roiX1 - roiX0);
  const spanY = Math.max(rows, roiY1 - roiY0);

  let globalMean = 0;
  for (let by = 0; by < rows; by++) {
    const yStart = roiY0 + Math.floor((by * spanY) / rows);
    const yEnd = Math.min(dstH, roiY0 + Math.floor(((by + 1) * spanY) / rows));
    for (let bx = 0; bx < cols; bx++) {
      const xStart = roiX0 + Math.floor((bx * spanX) / cols);
      const xEnd = Math.min(dstW, roiX0 + Math.floor(((bx + 1) * spanX) / cols));

      let sum = 0;
      let count = 0;
      for (let y = yStart; y < yEnd; y++) {
        const rowOff = y * dstW;
        for (let x = xStart; x < xEnd; x++) {
          sum += gray[rowOff + x];
          count++;
        }
      }
      const val = count > 0 ? sum / count / 255.0 : 0;
      bins[by * cols + bx] = val;
      globalMean += val;
    }
  }

  globalMean /= bins.length;
  for (let i = 0; i < bins.length; i++) {
    // Mean-centered signature reduces sensitivity to overall room lighting changes
    bins[i] = Math.round((bins[i] - globalMean) * 1000) / 1000;
  }
  return bins;
}

/**
 * Computes normalized L1 distance [0..1] between two 16-bin ROI signatures.
 */
export function computeSignatureDistance(
  sigA: number[] | null,
  sigB: number[] | null
): number {
  if (!sigA || !sigB || sigA.length === 0 || sigA.length !== sigB.length) {
    return 1.0;
  }
  let diffSum = 0;
  for (let i = 0; i < sigA.length; i++) {
    diffSum += Math.abs(sigA[i] - sigB[i]);
  }
  return Math.min(1.0, (diffSum / sigA.length) * 3.0);
}
