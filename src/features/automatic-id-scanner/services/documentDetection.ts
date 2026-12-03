import type {
  DocumentAspectCategory,
  DocumentBounds,
  DocumentCornerPoint,
  DocumentQualityStatus,
  FrameAnalysisResult,
  QualityThresholds,
} from '../model/scannerTypes';
import {
  computeRoiSignatureWorklet,
  evaluateFrameStabilityWorklet,
  evaluateRoiQualityWorklet,
} from './imageQuality';

export interface BoundaryDetectionResult {
  detected: boolean;
  framingOk: boolean;
  bounds: DocumentBounds | null;
  corners: DocumentCornerPoint[];
  aspectRatio: number;
  aspectCategory: DocumentAspectCategory;
  borderCoherence: number;
}

export interface FrameEvaluationOutput {
  analysis: FrameAnalysisResult;
  nextSample: number[];
}

/**
 * Measures horizontal edge continuity along [x0..x1] near y (+/- 1px tolerance).
 */
function measureHorizontalEdgeWorklet(
  gradY: Int32Array,
  x0: number,
  x1: number,
  y: number,
  dstW: number,
  dstH: number,
  thresh: number
): number {
  'worklet';
  let hits = 0;
  const count = Math.max(1, x1 - x0 + 1);
  for (let x = x0; x <= x1; x++) {
    let found = false;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = Math.max(1, Math.min(dstH - 2, y + dy));
      if (gradY[yy * dstW + x] >= thresh) {
        found = true;
        break;
      }
    }
    if (found) hits++;
  }
  return hits / count;
}

/**
 * Measures vertical edge continuity along [y0..y1] near x (+/- 1px tolerance).
 */
function measureVerticalEdgeWorklet(
  gradX: Int32Array,
  y0: number,
  y1: number,
  x: number,
  dstW: number,
  dstH: number,
  thresh: number
): number {
  'worklet';
  let hits = 0;
  const count = Math.max(1, y1 - y0 + 1);
  for (let y = y0; y <= y1; y++) {
    let found = false;
    for (let dx = -1; dx <= 1; dx++) {
      const xx = Math.max(1, Math.min(dstW - 2, x + dx));
      if (gradX[y * dstW + xx] >= thresh) {
        found = true;
        break;
      }
    }
    if (found) hits++;
  }
  return hits / count;
}

/**
 * Detects rectangular document boundaries on a compact grayscale image using
 * 3x3 Sobel gradients, directional edge projection, perimeter coherence, and
 * ISO ID-1 / TD3 Passport aspect ratio validation.
 */
export function detectDocumentBoundaryWorklet(
  gray: Uint8Array,
  dstW: number,
  dstH: number,
  uprightWidth: number,
  uprightHeight: number
): BoundaryDetectionResult {
  'worklet';
  const size = dstW * dstH;
  const gradX = new Int32Array(size);
  const gradY = new Int32Array(size);

  let gradSum = 0;
  let interiorCount = 0;

  for (let y = 1; y < dstH - 1; y++) {
    const rowOff = y * dstW;
    for (let x = 1; x < dstW - 1; x++) {
      const idx = rowOff + x;
      const p00 = gray[idx - dstW - 1];
      const p01 = gray[idx - dstW];
      const p02 = gray[idx - dstW + 1];
      const p10 = gray[idx - 1];
      const p12 = gray[idx + 1];
      const p20 = gray[idx + dstW - 1];
      const p21 = gray[idx + dstW];
      const p22 = gray[idx + dstW + 1];

      const gx = -p00 + p02 - 2 * p10 + 2 * p12 - p20 + p22;
      const gy = -p00 - 2 * p01 - p02 + p20 + 2 * p21 + p22;
      const ax = Math.abs(gx);
      const ay = Math.abs(gy);

      gradX[idx] = ax;
      gradY[idx] = ay;
      gradSum += ax + ay;
      interiorCount++;
    }
  }

  const meanGrad = interiorCount > 0 ? gradSum / interiorCount : 0;
  const edgeThreshold = Math.max(28, meanGrad * 1.5);
  const horizThresh = Math.floor(edgeThreshold * 0.45);
  const vertThresh = Math.floor(edgeThreshold * 0.45);

  const minX = Math.max(2, Math.floor(dstW * 0.02));
  const maxX = Math.min(dstW - 3, Math.floor(dstW * 0.98));
  const minY = Math.max(2, Math.floor(dstH * 0.03));
  const maxY = Math.min(dstH - 3, Math.floor(dstH * 0.97));

  const xScanStart = Math.floor(dstW * 0.16);
  const xScanEnd = Math.floor(dstW * 0.84);
  const xScanSpan = Math.max(1, xScanEnd - xScanStart + 1);

  let bestTopY = -1;
  let bestTopScore = 0;
  const topLimit = Math.floor(dstH * 0.48);
  for (let y = minY; y <= topLimit; y++) {
    let hits = 0;
    const rowOff = y * dstW;
    for (let x = xScanStart; x <= xScanEnd; x++) {
      if (gradY[rowOff + x] >= horizThresh) hits++;
    }
    const score = hits / xScanSpan;
    if (score > bestTopScore) {
      bestTopScore = score;
      bestTopY = y;
    }
  }

  let bestBotY = -1;
  let bestBotScore = 0;
  const botStart = Math.floor(dstH * 0.52);
  for (let y = botStart; y <= maxY; y++) {
    let hits = 0;
    const rowOff = y * dstW;
    for (let x = xScanStart; x <= xScanEnd; x++) {
      if (gradY[rowOff + x] >= horizThresh) hits++;
    }
    const score = hits / xScanSpan;
    if (score > bestBotScore) {
      bestBotScore = score;
      bestBotY = y;
    }
  }

  if (bestTopY < 0 || bestBotY <= bestTopY + 12) {
    return {
      detected: false,
      framingOk: false,
      bounds: null,
      corners: [],
      aspectRatio: 0,
      aspectCategory: 'unknown',
      borderCoherence: 0,
    };
  }

  // Pass 2: Scan vertical left/right edges strictly within the detected top..bottom rows
  // so table texture outside the card never dilutes side boundary coherence.
  const yScanStart = Math.min(bestBotY - 4, bestTopY + 2);
  const yScanEnd = Math.max(yScanStart + 4, bestBotY - 2);
  const yScanSpan = Math.max(1, yScanEnd - yScanStart + 1);

  let bestLeftX = -1;
  let bestLeftScore = 0;
  const leftLimit = Math.floor(dstW * 0.46);
  for (let x = minX; x <= leftLimit; x++) {
    let hits = 0;
    for (let y = yScanStart; y <= yScanEnd; y++) {
      if (gradX[y * dstW + x] >= vertThresh) hits++;
    }
    const score = hits / yScanSpan;
    if (score > bestLeftScore) {
      bestLeftScore = score;
      bestLeftX = x;
    }
  }

  let bestRightX = -1;
  let bestRightScore = 0;
  const rightStart = Math.floor(dstW * 0.54);
  for (let x = rightStart; x <= maxX; x++) {
    let hits = 0;
    for (let y = yScanStart; y <= yScanEnd; y++) {
      if (gradX[y * dstW + x] >= vertThresh) hits++;
    }
    const score = hits / yScanSpan;
    if (score > bestRightScore) {
      bestRightScore = score;
      bestRightX = x;
    }
  }

  if (bestLeftX < 0 || bestRightX <= bestLeftX + 12) {
    return {
      detected: false,
      framingOk: false,
      bounds: null,
      corners: [],
      aspectRatio: 0,
      aspectCategory: 'unknown',
      borderCoherence: 0,
    };
  }

  const rectThresh = Math.floor(edgeThreshold * 0.38);
  const topCoh = measureHorizontalEdgeWorklet(
    gradY,
    bestLeftX,
    bestRightX,
    bestTopY,
    dstW,
    dstH,
    rectThresh
  );
  const botCoh = measureHorizontalEdgeWorklet(
    gradY,
    bestLeftX,
    bestRightX,
    bestBotY,
    dstW,
    dstH,
    rectThresh
  );
  const leftCoh = measureVerticalEdgeWorklet(
    gradX,
    bestTopY,
    bestBotY,
    bestLeftX,
    dstW,
    dstH,
    rectThresh
  );
  const rightCoh = measureVerticalEdgeWorklet(
    gradX,
    bestTopY,
    bestBotY,
    bestRightX,
    dstW,
    dstH,
    rectThresh
  );

  const minSideCoherence = Math.min(
    Math.min(topCoh, botCoh),
    Math.min(leftCoh, rightCoh)
  );
  const avgCoherence = (topCoh + botCoh + leftCoh + rightCoh) / 4.0;

  const normX = bestLeftX / dstW;
  const normY = bestTopY / dstH;
  const normW = (bestRightX - bestLeftX) / dstW;
  const normH = (bestBotY - bestTopY) / dstH;
  const areaRatio = normW * normH;

  const physW = normW * Math.max(1, uprightWidth);
  const physH = normH * Math.max(1, uprightHeight);
  const aspectRatio = Math.max(physW, physH) / Math.max(1, Math.min(physW, physH));

  const validEdges = avgCoherence >= 0.22 && minSideCoherence >= 0.12;
  const validAspect = aspectRatio >= 1.15 && aspectRatio <= 1.95;
  const validArea = areaRatio >= 0.12 && areaRatio <= 0.90;

  if (!validEdges || !validAspect || !validArea) {
    return {
      detected: false,
      framingOk: false,
      bounds: null,
      corners: [],
      aspectRatio: 0,
      aspectCategory: 'unknown',
      borderCoherence: Math.round(avgCoherence * 1000) / 1000,
    };
  }

  const bounds: DocumentBounds = {
    x: Math.round(normX * 1000) / 1000,
    y: Math.round(normY * 1000) / 1000,
    width: Math.round(normW * 1000) / 1000,
    height: Math.round(normH * 1000) / 1000,
  };

  const corners: DocumentCornerPoint[] = [
    { x: bounds.x, y: bounds.y },
    { x: Math.round((bounds.x + bounds.width) * 1000) / 1000, y: bounds.y },
    {
      x: Math.round((bounds.x + bounds.width) * 1000) / 1000,
      y: Math.round((bounds.y + bounds.height) * 1000) / 1000,
    },
    { x: bounds.x, y: Math.round((bounds.y + bounds.height) * 1000) / 1000 },
  ];

  let aspectCategory: DocumentAspectCategory = 'unknown';
  if (aspectRatio >= 1.46 && aspectRatio <= 1.88) {
    aspectCategory = 'id_card';
  } else if (aspectRatio >= 1.20 && aspectRatio < 1.46) {
    aspectCategory = 'passport';
  }

  // Verify card is inside the green alignment region and not clipped by edges.
  const centerX = normX + normW * 0.5;
  const centerY = normY + normH * 0.5;
  const insideAlignmentRegion =
    Math.abs(centerX - 0.5) <= 0.22 && Math.abs(centerY - 0.5) <= 0.24;

  const framingOk =
    insideAlignmentRegion &&
    areaRatio >= 0.14 &&
    areaRatio <= 0.86 &&
    normX >= 0.02 &&
    normY >= 0.03 &&
    normX + normW <= 0.98 &&
    normY + normH <= 0.97 &&
    aspectRatio >= 1.22 &&
    aspectRatio <= 1.86;

  return {
    detected: true,
    framingOk,
    bounds,
    corners,
    aspectRatio: Math.round(aspectRatio * 100) / 100,
    aspectCategory,
    borderCoherence: Math.round(avgCoherence * 1000) / 1000,
  };
}

/**
 * Full on-device per-frame document boundary + quality analysis pipeline.
 * Runs synchronously inside the VisionCamera worklet on a tiny downsampled buffer.
 */
export function analyzeGrayscaleFrameWorklet(
  gray: Uint8Array,
  dstW: number,
  dstH: number,
  uprightWidth: number,
  uprightHeight: number,
  thresholds: QualityThresholds,
  prevSample: number[] | null,
  prevBounds: DocumentBounds | null,
  timestamp: number
): FrameEvaluationOutput {
  'worklet';
  const boundary = detectDocumentBoundaryWorklet(
    gray,
    dstW,
    dstH,
    uprightWidth,
    uprightHeight
  );

  const rawX0 = boundary.bounds
    ? Math.max(2, Math.min(dstW - 4, Math.floor(boundary.bounds.x * dstW)))
    : Math.floor(dstW * 0.12);
  const rawY0 = boundary.bounds
    ? Math.max(2, Math.min(dstH - 4, Math.floor(boundary.bounds.y * dstH)))
    : Math.floor(dstH * 0.22);
  const rawX1 = boundary.bounds
    ? Math.max(
        rawX0 + 4,
        Math.min(dstW - 2, Math.floor((boundary.bounds.x + boundary.bounds.width) * dstW))
      )
    : Math.floor(dstW * 0.88);
  const rawY1 = boundary.bounds
    ? Math.max(
        rawY0 + 4,
        Math.min(dstH - 2, Math.floor((boundary.bounds.y + boundary.bounds.height) * dstH))
      )
    : Math.floor(dstH * 0.78);

  // Inset quality/OCR ROI slightly inward so background border transitions do not
  // artificially inflate card interior sharpness, glare, or lighting metrics.
  const insetX = boundary.bounds ? Math.max(2, Math.floor((rawX1 - rawX0) * 0.08)) : 0;
  const insetY = boundary.bounds ? Math.max(2, Math.floor((rawY1 - rawY0) * 0.08)) : 0;
  const roiX0 = Math.min(rawX1 - 4, rawX0 + insetX);
  const roiY0 = Math.min(rawY1 - 4, rawY0 + insetY);
  const roiX1 = Math.max(roiX0 + 4, rawX1 - insetX);
  const roiY1 = Math.max(roiY0 + 4, rawY1 - insetY);

  const roiQuality = evaluateRoiQualityWorklet(
    gray,
    dstW,
    dstH,
    roiX0,
    roiY0,
    roiX1,
    roiY1,
    thresholds
  );

  const stabilityRes = evaluateFrameStabilityWorklet(
    gray,
    dstW,
    dstH,
    roiX0,
    roiY0,
    roiX1,
    roiY1,
    prevSample,
    boundary.bounds,
    prevBounds
  );

  const signature = computeRoiSignatureWorklet(
    gray,
    dstW,
    dstH,
    roiX0,
    roiY0,
    roiX1,
    roiY1
  );

  const isStableEnough = stabilityRes.stability >= thresholds.minStability;
  const lightingLow = roiQuality.brightness < thresholds.minBrightness;
  const glareTooHigh =
    roiQuality.brightness > 0.92 || roiQuality.glareRatio > thresholds.maxGlareRatio;
  const boundaryClear = boundary.borderCoherence >= 0.24;

  let qualityStatus: DocumentQualityStatus = 'searching';
  let message = 'Place your ID card inside the frame.';

  if (!boundary.detected || !boundary.bounds) {
    qualityStatus = 'searching';
    message = 'Place your ID card inside the frame.';
  } else if (!boundary.framingOk || !boundaryClear) {
    qualityStatus = 'poor_framing';
    message = 'Show the complete ID card.';
  } else if (lightingLow) {
    qualityStatus = 'too_dark';
    message = 'Move to a brighter area.';
  } else if (glareTooHigh) {
    qualityStatus = 'glare_detected';
    message = 'Glare detected — tilt card slightly to reduce glare.';
  } else if (!roiQuality.isSharpEnough || !isStableEnough) {
    qualityStatus = !roiQuality.isSharpEnough ? 'blurry' : 'unstable';
    message = 'Hold your ID card steady.';
  } else {
    qualityStatus = 'ready';
    message = 'ID Card Detected — Hold steady...';
  }

  let confidence = 0;
  if (boundary.detected) {
    const lightScore = roiQuality.isLightingOk ? 1.0 : 0.35;
    const sharpScore = Math.min(
      1.0,
      roiQuality.sharpness / Math.max(0.01, thresholds.minSharpness * 1.4)
    );
    const rawConf =
      lightScore * 0.25 +
      sharpScore * 0.3 +
      stabilityRes.stability * 0.2 +
      boundary.borderCoherence * 0.25;
    confidence = Math.max(0, Math.min(1, Math.round(rawConf * 100) / 100));
  }

  return {
    analysis: {
      detected: boundary.detected,
      framingOk: boundary.framingOk,
      aspectRatio: boundary.aspectRatio,
      aspectCategory: boundary.aspectCategory,
      bounds: boundary.bounds,
      corners: boundary.corners,
      borderCoherence: boundary.borderCoherence,
      confidence,
      quality: {
        brightness: roiQuality.brightness,
        glareRatio: roiQuality.glareRatio,
        sharpness: roiQuality.sharpness,
        stability: stabilityRes.stability,
        isLightingOk: roiQuality.isLightingOk,
        isSharpEnough: roiQuality.isSharpEnough,
        isStableEnough,
        qualityStatus,
        message,
      },
      signature,
      timestamp,
    },
    nextSample: stabilityRes.sample,
  };
}
