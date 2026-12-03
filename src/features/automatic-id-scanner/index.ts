export { AutomaticScanner } from './ui/AutomaticScanner';
export type {
  AutomaticScannerController,
  AutomaticScannerProps,
} from './ui/AutomaticScanner';
export { ScannerOverlay } from './ui/ScannerOverlay';
export type { ScannerOverlayProps } from './ui/ScannerOverlay';
export { ScannerStatus } from './ui/ScannerStatus';
export type { ScannerStatusProps } from './ui/ScannerStatus';
export { FlipCardPrompt } from './ui/FlipCardPrompt';
export type { FlipCardPromptProps } from './ui/FlipCardPrompt';

export {
  formatFriendlyCameraError,
  useAutomaticScanner,
  type LiveOcrFrameOutcome,
} from './hooks/useAutomaticScanner';
export type { UseAutomaticScannerOptions } from './hooks/useAutomaticScanner';

export {
  createInitialScannerState,
  getRequiresBackSideForTarget,
  scannerMachineReducer,
} from './model/scannerMachine';

export {
  DEFAULT_QUALITY_THRESHOLDS,
  type AutomaticScanResult,
  type DocumentAspectCategory,
  type DocumentBounds,
  type DocumentCornerPoint,
  type DocumentQualityStatus,
  type FrameAnalysisResult,
  type FrameQualityMetrics,
  type QualityThresholds,
  type ScannerCaptureMode,
  type ScannerDocumentTarget,
  type ScannerMachineAction,
  type ScannerMachineState,
  type ScannerPhase,
} from './model/scannerTypes';

export {
  analyzeGrayscaleFrameWorklet,
  detectDocumentBoundaryWorklet,
  type BoundaryDetectionResult,
  type FrameEvaluationOutput,
} from './services/documentDetection';

export {
  computeRoiSignatureWorklet,
  computeSignatureDistance,
  downsampleRgbaLuminanceWorklet,
  downsampleYPlaneWorklet,
  evaluateFrameStabilityWorklet,
  evaluateRoiQualityWorklet,
  type RoiQualityResult,
  type StabilityEvaluationResult,
} from './services/imageQuality';

export {
  countExtractedIdentityFields,
  hasSufficientBackInformation,
  hasSufficientFrontInformation,
  isDuplicateOcrText,
  mergeProgressiveFields,
} from './services/liveOcrProcessor';
