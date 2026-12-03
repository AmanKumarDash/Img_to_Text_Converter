import type { SupportedDocumentType } from '../../document-detection/model/types';

/**
 * Capture workflow mode:
 * - 'auto': Continuously analyzes VisionCamera frames and captures automatically when ready.
 * - 'manual': User triggers capture manually (or falls back to standard capture).
 */
export type ScannerCaptureMode = 'auto' | 'manual';

/**
 * Target document workflow hint.
 * - 'AUTO': Detect dynamically (ID cards require front+back; Indian Passport skips forced back scan).
 * - 'OMAN_ID': Oman Identity Card (front + back workflow).
 * - 'OMAN_DL': Oman Driving Licence (front + back workflow).
 * - 'INDIAN_PASSPORT': Indian Passport info page (no forced back-side scan).
 */
export type ScannerDocumentTarget = 'AUTO' | Exclude<SupportedDocumentType, 'UNKNOWN'>;

/**
 * High-level phase of the Automatic ID Scanner state machine.
 */
export type ScannerPhase =
  | 'initializing'
  | 'permission_required'
  | 'scanning_front'
  | 'capturing_front'
  | 'waiting_flip'
  | 'scanning_back'
  | 'capturing_back'
  | 'processing_scan'
  | 'ocr_error'
  | 'completed'
  | 'manual_fallback'
  | 'error';

/**
 * Normalized bounding box relative to upright view/frame coordinates [0.0 .. 1.0].
 */
export interface DocumentBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Normalized 2D corner coordinate [0.0 .. 1.0].
 */
export interface DocumentCornerPoint {
  x: number;
  y: number;
}

/**
 * Diagnostic quality status evaluated per camera frame.
 */
export type DocumentQualityStatus =
  | 'searching'
  | 'poor_framing'
  | 'too_dark'
  | 'glare_detected'
  | 'blurry'
  | 'unstable'
  | 'ready';

/**
 * Broad document aspect ratio classification.
 */
export type DocumentAspectCategory = 'id_card' | 'passport' | 'unknown';

/**
 * Configurable thresholds controlling automatic capture readiness.
 */
export interface QualityThresholds {
  analysisIntervalMs: number;
  requiredStableFrames: number;
  minBrightness: number;
  maxGlareRatio: number;
  minSharpness: number;
  minStability: number;
}

export const DEFAULT_QUALITY_THRESHOLDS: QualityThresholds = {
  analysisIntervalMs: 120,
  requiredStableFrames: 2,
  minBrightness: 0.16,
  maxGlareRatio: 0.24,
  minSharpness: 0.10,
  minStability: 0.68,
};

/**
 * Quality scores for a single evaluated camera frame.
 */
export interface FrameQualityMetrics {
  brightness: number; // 0..1 normalized luma
  glareRatio: number; // 0..1 saturated pixel ratio
  sharpness: number; // 0..1 normalized Laplacian focus score
  stability: number; // 0..1 normalized frame-to-frame steadiness
  isLightingOk: boolean;
  isSharpEnough: boolean;
  isStableEnough: boolean;
  qualityStatus: DocumentQualityStatus;
  message: string;
}

/**
 * Compact analysis summary emitted from VisionCamera Frame Output worklet to React JS.
 * Never carries full-resolution pixel arrays.
 */
export interface FrameAnalysisResult {
  detected: boolean;
  framingOk: boolean;
  aspectRatio: number;
  aspectCategory: DocumentAspectCategory;
  bounds: DocumentBounds | null;
  corners: DocumentCornerPoint[];
  borderCoherence: number;
  confidence: number;
  quality: FrameQualityMetrics;
  /** Compact 16-bin perceptual ROI fingerprint used for flip / duplicate prevention */
  signature: number[];
  timestamp: number;
}

/**
 * Final captured images produced by the scanner session.
 */
export interface AutomaticScanResult {
  frontImageUri: string;
  backImageUri?: string;
  skippedBackSide: boolean;
  captureMode: ScannerCaptureMode;
  detectedCategory: DocumentAspectCategory;
  capturedAt: string;
}

/**
 * State managed by the pure scannerMachine reducer.
 */
export interface ScannerMachineState {
  phase: ScannerPhase;
  activeSide: 'front' | 'back';
  captureMode: ScannerCaptureMode;
  documentTarget: ScannerDocumentTarget;
  requiresBackSide: boolean;
  frontImageUri: string | null;
  backImageUri: string | null;
  frontSignature: number[] | null;
  frontCapturedAt: number | null;
  frontRemovedConfirmed: boolean;
  removalConfirmFrames: number;
  backDuplicateWarning: boolean;
  capturedBounds: DocumentBounds | null;
  ocrStartedAt: number | null;
  lastOcrDurationMs: number | null;
  liveOcrAttemptCount: number;
  liveRecognizedFieldsCount: number;
  ocrCompleted: boolean;
  stableFrameCount: number;
  requiredStableFrames: number;
  readyToCaptureSide: 'front' | 'back' | null;
  skippedBackSide: boolean;
  detectedCategory: DocumentAspectCategory;
  lastAnalysis: FrameAnalysisResult | null;
  errorMessage: string | null;
}

export type ScannerMachineAction =
  | { type: 'SET_PERMISSION_REQUIRED'; required: boolean }
  | { type: 'FRAME_EVALUATED'; analysis: FrameAnalysisResult }
  | { type: 'CAPTURE_STARTED'; side: 'front' | 'back' }
  | {
      type: 'FRONT_CAPTURE_SUCCEEDED';
      uri: string;
      signature: number[] | null;
      bounds?: DocumentBounds | null;
      requiresBackSide?: boolean;
      timestamp?: number;
    }
  | {
      type: 'BACK_CAPTURE_SUCCEEDED';
      uri: string;
      bounds?: DocumentBounds | null;
      timestamp?: number;
    }
  | { type: 'CAPTURE_FAILED'; side: 'front' | 'back'; message: string }
  | {
      type: 'LIVE_OCR_PROGRESS';
      attemptCount: number;
      fieldsCount: number;
      durationMs: number;
      duplicateWarning?: boolean;
    }
  | { type: 'OCR_SUCCEEDED'; durationMs?: number; fieldsCount?: number }
  | { type: 'OCR_FAILED'; message: string }
  | { type: 'RETRY_OCR'; timestamp?: number }
  | { type: 'START_BACK_SCAN' }
  | { type: 'RESCAN_CURRENT_SIDE' }
  | { type: 'SKIP_BACK_SIDE' }
  | { type: 'RETAKE_FRONT' }
  | { type: 'SET_CAPTURE_MODE'; mode: ScannerCaptureMode }
  | { type: 'SET_DOCUMENT_TARGET'; target: ScannerDocumentTarget }
  | { type: 'ENTER_MANUAL_FALLBACK' }
  | { type: 'RESET'; keepMode?: boolean };
