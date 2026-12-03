import { computeSignatureDistance } from '../services/imageQuality';
import type {
  ScannerCaptureMode,
  ScannerDocumentTarget,
  ScannerMachineAction,
  ScannerMachineState,
} from './scannerTypes';

const MIN_BACK_SIGNATURE_DISTANCE = 0.09;
const MIN_BORDER_COHERENCE = 0.24;

export function getRequiresBackSideForTarget(
  target: ScannerDocumentTarget
): boolean {
  return target !== 'INDIAN_PASSPORT';
}

export function createInitialScannerState(options?: {
  captureMode?: ScannerCaptureMode;
  documentTarget?: ScannerDocumentTarget;
  requiredStableFrames?: number;
  hasPermission?: boolean;
}): ScannerMachineState {
  const target = options?.documentTarget ?? 'AUTO';
  const hasPermission = options?.hasPermission ?? true;
  return {
    phase: hasPermission ? 'scanning_front' : 'permission_required',
    activeSide: 'front',
    captureMode: options?.captureMode ?? 'auto',
    documentTarget: target,
    requiresBackSide: getRequiresBackSideForTarget(target),
    frontImageUri: null,
    backImageUri: null,
    frontSignature: null,
    frontCapturedAt: null,
    frontRemovedConfirmed: false,
    removalConfirmFrames: 0,
    backDuplicateWarning: false,
    capturedBounds: null,
    ocrStartedAt: null,
    lastOcrDurationMs: null,
    liveOcrAttemptCount: 0,
    liveRecognizedFieldsCount: 0,
    ocrCompleted: false,
    stableFrameCount: 0,
    requiredStableFrames: options?.requiredStableFrames ?? 2,
    readyToCaptureSide: null,
    skippedBackSide: false,
    detectedCategory: 'unknown',
    lastAnalysis: null,
    errorMessage: null,
  };
}

/**
 * Pure finite-state machine governing continuous live ID card detection,
 * throttled live-frame OCR progression, duplicate prevention, immediate
 * transition to Review & Edit upon sufficient extraction, and optional back scan.
 */
export function scannerMachineReducer(
  state: ScannerMachineState,
  action: ScannerMachineAction
): ScannerMachineState {
  switch (action.type) {
    case 'SET_PERMISSION_REQUIRED': {
      if (action.required) {
        return { ...state, phase: 'permission_required' };
      }
      if (state.phase === 'permission_required' || state.phase === 'initializing') {
        return {
          ...state,
          phase: state.activeSide === 'back' ? 'scanning_back' : 'scanning_front',
        };
      }
      return state;
    }

    case 'SET_DOCUMENT_TARGET': {
      return {
        ...state,
        documentTarget: action.target,
        requiresBackSide: getRequiresBackSideForTarget(action.target),
      };
    }

    case 'SET_CAPTURE_MODE': {
      return {
        ...state,
        captureMode: action.mode,
        stableFrameCount: 0,
        readyToCaptureSide: null,
      };
    }

    case 'ENTER_MANUAL_FALLBACK': {
      return state;
    }

    case 'FRAME_EVALUATED': {
      const { analysis } = action;
      const detectedCategory =
        analysis.detected && analysis.aspectCategory !== 'unknown'
          ? analysis.aspectCategory
          : state.detectedCategory;

      if (state.phase !== 'scanning_front' && state.phase !== 'scanning_back') {
        return {
          ...state,
          detectedCategory,
          lastAnalysis: analysis,
        };
      }

      if (state.captureMode === 'manual') {
        return {
          ...state,
          stableFrameCount: 0,
          readyToCaptureSide: null,
          detectedCategory,
          lastAnalysis: analysis,
        };
      }

      if (state.phase === 'scanning_front' && state.frontImageUri) {
        return {
          ...state,
          stableFrameCount: 0,
          readyToCaptureSide: null,
          detectedCategory,
          lastAnalysis: analysis,
        };
      }
      if (state.phase === 'scanning_back' && state.backImageUri) {
        return {
          ...state,
          stableFrameCount: 0,
          readyToCaptureSide: null,
          detectedCategory,
          lastAnalysis: analysis,
        };
      }

      const frameQualifies =
        analysis.detected &&
        analysis.framingOk &&
        analysis.borderCoherence >= MIN_BORDER_COHERENCE &&
        analysis.quality.qualityStatus === 'ready';

      if (!frameQualifies) {
        return {
          ...state,
          backDuplicateWarning: false,
          stableFrameCount: 0,
          readyToCaptureSide: null,
          detectedCategory,
          lastAnalysis: analysis,
        };
      }

      if (state.phase === 'scanning_back' && state.frontSignature) {
        const sigDist = computeSignatureDistance(
          state.frontSignature,
          analysis.signature
        );
        if (sigDist < MIN_BACK_SIGNATURE_DISTANCE) {
          return {
            ...state,
            backDuplicateWarning: true,
            stableFrameCount: 0,
            readyToCaptureSide: null,
            detectedCategory,
            lastAnalysis: analysis,
          };
        }
      }

      const nextStableCount = Math.min(
        state.requiredStableFrames,
        state.stableFrameCount + 1
      );
      const isReady = nextStableCount >= state.requiredStableFrames;
      const targetSide: 'front' | 'back' | null = isReady
        ? state.phase === 'scanning_back'
          ? 'back'
          : 'front'
        : null;

      return {
        ...state,
        backDuplicateWarning: false,
        stableFrameCount: nextStableCount,
        readyToCaptureSide: targetSide,
        detectedCategory,
        lastAnalysis: analysis,
      };
    }

    case 'LIVE_OCR_PROGRESS': {
      return {
        ...state,
        liveOcrAttemptCount: action.attemptCount,
        liveRecognizedFieldsCount: Math.max(
          state.liveRecognizedFieldsCount,
          action.fieldsCount
        ),
        lastOcrDurationMs: action.durationMs,
        backDuplicateWarning: Boolean(action.duplicateWarning),
      };
    }

    case 'CAPTURE_STARTED': {
      return {
        ...state,
        activeSide: action.side,
        phase: action.side === 'front' ? 'capturing_front' : 'capturing_back',
        readyToCaptureSide: null,
        stableFrameCount: 0,
        errorMessage: null,
      };
    }

    case 'FRONT_CAPTURE_SUCCEEDED': {
      const now = action.timestamp ?? Date.now();
      return {
        ...state,
        phase: 'processing_scan',
        activeSide: 'front',
        requiresBackSide: action.requiresBackSide ?? state.requiresBackSide,
        frontImageUri: action.uri,
        frontSignature: action.signature,
        frontCapturedAt: now,
        capturedBounds: action.bounds ?? state.lastAnalysis?.bounds ?? null,
        ocrStartedAt: now,
        ocrCompleted: false,
        backDuplicateWarning: false,
        skippedBackSide: false,
        stableFrameCount: 0,
        readyToCaptureSide: null,
        errorMessage: null,
      };
    }

    case 'BACK_CAPTURE_SUCCEEDED': {
      const now = action.timestamp ?? Date.now();
      return {
        ...state,
        phase: 'processing_scan',
        activeSide: 'back',
        backImageUri: action.uri,
        capturedBounds: action.bounds ?? state.lastAnalysis?.bounds ?? null,
        ocrStartedAt: now,
        ocrCompleted: false,
        backDuplicateWarning: false,
        skippedBackSide: false,
        stableFrameCount: 0,
        readyToCaptureSide: null,
        errorMessage: null,
      };
    }

    case 'CAPTURE_FAILED': {
      const recoveryPhase =
        action.side === 'back' ? 'scanning_back' : 'scanning_front';
      return {
        ...state,
        phase: recoveryPhase,
        activeSide: action.side,
        stableFrameCount: 0,
        readyToCaptureSide: null,
        errorMessage: action.message,
      };
    }

    case 'OCR_SUCCEEDED': {
      return {
        ...state,
        phase: 'completed',
        ocrCompleted: true,
        lastOcrDurationMs: action.durationMs ?? state.lastOcrDurationMs,
        liveRecognizedFieldsCount:
          action.fieldsCount ?? state.liveRecognizedFieldsCount,
        errorMessage: null,
      };
    }

    case 'OCR_FAILED': {
      return {
        ...state,
        phase: 'ocr_error',
        ocrCompleted: false,
        errorMessage: action.message,
      };
    }

    case 'RETRY_OCR': {
      const now = action.timestamp ?? Date.now();
      return {
        ...state,
        phase: state.activeSide === 'back' ? 'scanning_back' : 'scanning_front',
        ocrStartedAt: now,
        liveOcrAttemptCount: 0,
        ocrCompleted: false,
        errorMessage: null,
      };
    }

    case 'START_BACK_SCAN': {
      if (!state.frontImageUri) {
        return state;
      }
      return {
        ...state,
        phase: 'scanning_back',
        activeSide: 'back',
        backImageUri: null,
        backDuplicateWarning: false,
        capturedBounds: null,
        ocrStartedAt: null,
        liveOcrAttemptCount: 0,
        liveRecognizedFieldsCount: 0,
        ocrCompleted: false,
        stableFrameCount: 0,
        readyToCaptureSide: null,
        errorMessage: null,
      };
    }

    case 'RESCAN_CURRENT_SIDE': {
      if (state.activeSide === 'back' && state.frontImageUri) {
        return {
          ...state,
          phase: 'scanning_back',
          backImageUri: null,
          backDuplicateWarning: false,
          capturedBounds: null,
          ocrStartedAt: null,
          liveOcrAttemptCount: 0,
          liveRecognizedFieldsCount: 0,
          ocrCompleted: false,
          stableFrameCount: 0,
          readyToCaptureSide: null,
          errorMessage: null,
        };
      }
      return {
        ...state,
        phase: 'scanning_front',
        activeSide: 'front',
        frontImageUri: null,
        backImageUri: null,
        frontSignature: null,
        frontCapturedAt: null,
        capturedBounds: null,
        ocrStartedAt: null,
        liveOcrAttemptCount: 0,
        liveRecognizedFieldsCount: 0,
        ocrCompleted: false,
        stableFrameCount: 0,
        readyToCaptureSide: null,
        errorMessage: null,
      };
    }

    case 'SKIP_BACK_SIDE': {
      if (!state.frontImageUri) {
        return state;
      }
      return {
        ...state,
        phase: 'completed',
        backImageUri: null,
        skippedBackSide: true,
        stableFrameCount: 0,
        readyToCaptureSide: null,
      };
    }

    case 'RETAKE_FRONT': {
      return {
        ...state,
        phase: 'scanning_front',
        activeSide: 'front',
        frontImageUri: null,
        backImageUri: null,
        frontSignature: null,
        frontCapturedAt: null,
        frontRemovedConfirmed: false,
        removalConfirmFrames: 0,
        backDuplicateWarning: false,
        capturedBounds: null,
        ocrStartedAt: null,
        lastOcrDurationMs: null,
        liveOcrAttemptCount: 0,
        liveRecognizedFieldsCount: 0,
        ocrCompleted: false,
        stableFrameCount: 0,
        readyToCaptureSide: null,
        skippedBackSide: false,
        errorMessage: null,
      };
    }

    case 'RESET': {
      return createInitialScannerState({
        captureMode: action.keepMode ? state.captureMode : 'auto',
        documentTarget: state.documentTarget,
        requiredStableFrames: state.requiredStableFrames,
        hasPermission: state.phase !== 'permission_required',
      });
    }

    default:
      return state;
  }
}
