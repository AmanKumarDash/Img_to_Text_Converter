import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import type { Image as NitroImage } from 'react-native-nitro-image';
import { useSharedValue } from 'react-native-reanimated';
import {
  CommonResolutions,
  type Frame,
  HybridFrameConverter,
  useCameraDevice,
  useCameraPermission,
  useFrameOutput,
} from 'react-native-vision-camera';
import { scheduleOnRN } from 'react-native-worklets';
import {
  createInitialScannerState,
  scannerMachineReducer,
} from '../model/scannerMachine';
import {
  type AutomaticScanResult,
  DEFAULT_QUALITY_THRESHOLDS,
  type DocumentBounds,
  type FrameAnalysisResult,
  type QualityThresholds,
  type ScannerCaptureMode,
  type ScannerDocumentTarget,
} from '../model/scannerTypes';
import { analyzeGrayscaleFrameWorklet } from '../services/documentDetection';
import {
  computeSignatureDistance,
  downsampleRgbaLuminanceWorklet,
  downsampleYPlaneWorklet,
} from '../services/imageQuality';

interface AutoIdWorkletState {
  lastAnalyzedMs: number;
  lastFrameLogMs: number;
  lastOcrAttemptMs: number;
  epoch: number;
  grayBuffer: Uint8Array;
  prevSample: number[] | null;
  prevBounds: DocumentBounds | null;
}

const WORKLET_BUFFER_BYTES = 120 * 90;
const LIVE_OCR_THROTTLE_MS = 500;
const FRAME_LOG_THROTTLE_MS = 1200;
const MIN_BORDER_COHERENCE_FOR_OCR = 0.24;

function normalizeFileUri(filePath: string): string {
  if (!filePath) return '';
  return filePath.startsWith('file://') ? filePath : `file://${filePath}`;
}

export function formatFriendlyCameraError(error: unknown): string {
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
      ? error
      : '';
  const firstLine = rawMessage.split('\n')[0]?.trim() || '';
  const lower = firstLine.toLowerCase();

  if (lower.includes('permission')) {
    return 'Camera permission is required to scan your ID card automatically.';
  }
  if (lower.includes('in use') || lower.includes('already in use')) {
    return 'Camera is currently in use by another app. Close other camera apps and retry.';
  }
  if (lower.includes('not active') || lower.includes('stopped')) {
    return 'Camera session was interrupted while starting. Tap Retry Camera to continue.';
  }
  if (lower.includes('no camera') || lower.includes('unavailable')) {
    return 'Back camera is unavailable on this device right now. Tap Retry Camera to try again.';
  }
  return 'Unable to start the automatic camera right now. Please tap Retry Camera.';
}

export interface LiveOcrFrameOutcome {
  sufficient: boolean;
  fieldsCount: number;
  attemptCount: number;
  durationMs: number;
  duplicateFront?: boolean;
}

export interface UseAutomaticScannerOptions {
  initialMode?: ScannerCaptureMode;
  documentTarget?: ScannerDocumentTarget;
  thresholds?: Partial<QualityThresholds>;
  isPaused?: boolean;
  onProcessLiveFrame?: (
    imageUri: string,
    side: 'front' | 'back'
  ) => Promise<LiveOcrFrameOutcome>;
  onScanComplete?: (result: AutomaticScanResult) => void;
}

export function useAutomaticScanner(options: UseAutomaticScannerOptions = {}) {
  const {
    initialMode = 'auto',
    documentTarget = 'AUTO',
    thresholds: customThresholds,
    isPaused = false,
    onProcessLiveFrame,
    onScanComplete,
  } = options;

  const mergedThresholds = useMemo<QualityThresholds>(
    () => ({
      ...DEFAULT_QUALITY_THRESHOLDS,
      ...customThresholds,
    }),
    [customThresholds]
  );

  const device = useCameraDevice('back');
  const {
    status: permissionStatus,
    hasPermission,
    canRequestPermission,
    requestPermission,
  } = useCameraPermission();

  const [isAppActive, setIsAppActive] = useState(
    () => AppState.currentState === 'active'
  );
  const [isSessionStarted, setIsSessionStarted] = useState(false);
  const [isLiveOcrRunning, setIsLiveOcrRunning] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [hasToggledTorch, setHasToggledTorch] = useState(false);
  const [cameraInstanceKey, setCameraInstanceKey] = useState(0);
  const [cameraErrorMessage, setCameraErrorMessage] = useState<string | null>(null);

  const [state, dispatch] = useReducer(
    scannerMachineReducer,
    {
      captureMode: initialMode,
      documentTarget,
      requiredStableFrames: mergedThresholds.requiredStableFrames,
      hasPermission,
    },
    createInitialScannerState
  );

  const isSessionStartedRef = useRef(false);
  const isCameraActiveRef = useRef(false);
  const isOcrQueueBusyRef = useRef(false);
  const consecutiveHardErrorsRef = useRef(0);
  const activeSideRef = useRef<'front' | 'back'>(state.activeSide);
  const frontSignatureRef = useRef<number[] | null>(state.frontSignature);
  const completedSideRef = useRef<boolean>(false);
  const scanGenerationRef = useRef(0);
  const lastDeliveredKeyRef = useRef<string | null>(null);
  const lastDetectionLogMsRef = useRef(0);
  const keptWinningUrisRef = useRef<Set<string>>(new Set());

  const onProcessLiveFrameRef = useRef(onProcessLiveFrame);
  const onScanCompleteRef = useRef(onScanComplete);
  onProcessLiveFrameRef.current = onProcessLiveFrame;
  onScanCompleteRef.current = onScanComplete;

  activeSideRef.current = state.activeSide;
  frontSignatureRef.current = state.frontSignature;

  useEffect(() => {
    dispatch({ type: 'SET_PERMISSION_REQUIRED', required: !hasPermission });
  }, [hasPermission]);

  useEffect(() => {
    if (!hasPermission && canRequestPermission) {
      void requestPermission();
    }
  }, [hasPermission, canRequestPermission, requestPermission]);

  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        setIsAppActive(nextState === 'active');
      }
    );
    return () => subscription.remove();
  }, []);

  const isAnalysisPhase =
    state.phase === 'scanning_front' || state.phase === 'scanning_back';

  const isCameraActive =
    isAppActive &&
    !isPaused &&
    hasPermission &&
    Boolean(device) &&
    !cameraErrorMessage &&
    isAnalysisPhase;

  isCameraActiveRef.current = isCameraActive;

  useEffect(() => {
    if (!isCameraActive) {
      isSessionStartedRef.current = false;
      setIsSessionStarted(false);
      setTorchEnabled(false);
      setHasToggledTorch(false);
    }
  }, [isCameraActive]);

  const shouldAnalyzeFrames =
    isCameraActive &&
    isSessionStarted &&
    state.captureMode === 'auto' &&
    isAnalysisPhase;

  const isAnalysisActiveSV = useSharedValue(shouldAnalyzeFrames);
  const isLiveOcrBusySV = useSharedValue(false);
  const thresholdsSV = useSharedValue<QualityThresholds>(mergedThresholds);
  const workletEpochSV = useSharedValue(0);

  useEffect(() => {
    isAnalysisActiveSV.value = shouldAnalyzeFrames;
  }, [isAnalysisActiveSV, shouldAnalyzeFrames]);

  useEffect(() => {
    thresholdsSV.value = mergedThresholds;
  }, [thresholdsSV, mergedThresholds]);

  const logFrameReceivedOnJS = useCallback(
    (width: number, height: number, orientation: string, pixelFormat: string) => {
      console.log(
        `[LiveIDScanner] Camera frame received: ${width}x${height} orientation=${orientation} pixelFormat=${pixelFormat}`
      );
    },
    []
  );

  const handleFrameAnalysisOnJS = useCallback((analysis: FrameAnalysisResult) => {
    if (analysis.detected && analysis.bounds) {
      const now = Date.now();
      if (now - lastDetectionLogMsRef.current >= 900) {
        lastDetectionLogMsRef.current = now;
        console.log(
          `[LiveIDScanner] Document detected: category=${analysis.aspectCategory} coherence=${analysis.borderCoherence} quality=${analysis.quality.qualityStatus} (${analysis.quality.message})`
        );
        console.log(
          `[LiveIDScanner] Document boundary coordinates: ${JSON.stringify(
            analysis.bounds
          )}`
        );
      }
    }
    dispatch({ type: 'FRAME_EVALUATED', analysis });
  }, []);

  const handleLiveFrameCandidateOnJS = useCallback(
    async (
      nitroImage: NitroImage,
      analysis: FrameAnalysisResult,
      frameEpoch: number
    ) => {
      let tempFilePath: string | null = null;
      let tempFileUri = '';
      const generationAtStart = scanGenerationRef.current;
      const side = activeSideRef.current;

      try {
        // Guard against duplicate/post-completion invocation or stale epoch
        if (
          completedSideRef.current ||
          isOcrQueueBusyRef.current ||
          !isCameraActiveRef.current
        ) {
          return;
        }

        // Duplicate-front guard when scanning optional back side
        if (side === 'back' && frontSignatureRef.current) {
          const sigDist = computeSignatureDistance(
            frontSignatureRef.current,
            analysis.signature
          );
          if (sigDist < 0.09) {
            dispatch({ type: 'FRAME_EVALUATED', analysis });
            return;
          }
        }

        isOcrQueueBusyRef.current = true;
        setIsLiveOcrRunning(true);
        dispatch({ type: 'FRAME_EVALUATED', analysis });

        console.log(
          `[LiveIDScanner] Document detected: category=${analysis.aspectCategory} coherence=${analysis.borderCoherence} quality=${analysis.quality.qualityStatus}`
        );
        if (analysis.bounds) {
          console.log(
            `[LiveIDScanner] Document boundary coordinates: ${JSON.stringify(
              analysis.bounds
            )}`
          );
        }

        const startMs = Date.now();
        tempFilePath = await nitroImage.saveToTemporaryFileAsync('jpg', 88);
        tempFileUri = normalizeFileUri(tempFilePath);

        if (!tempFileUri || !onProcessLiveFrameRef.current) {
          return;
        }

        console.log(
          `[LiveIDScanner] OCR processing started: side=${side} image=${nitroImage.width}x${nitroImage.height} uri=${tempFileUri}`
        );

        const outcome = await onProcessLiveFrameRef.current(tempFileUri, side);
        const totalDuration = Date.now() - startMs;
        consecutiveHardErrorsRef.current = 0;

        console.log(
          `[LiveIDScanner] OCR processing completed: side=${side} durationMs=${outcome.durationMs} (withFrameExportMs=${totalDuration}) attempt=${outcome.attemptCount} fieldsCount=${outcome.fieldsCount} sufficient=${outcome.sufficient}`
        );

        if (
          generationAtStart !== scanGenerationRef.current ||
          completedSideRef.current
        ) {
          return;
        }

        if (outcome.sufficient) {
          completedSideRef.current = true;
          isAnalysisActiveSV.value = false;
          keptWinningUrisRef.current.add(tempFileUri);
          tempFileUri = ''; // Prevent cleanup in finally because Preview & Collection use it!

          setTorchEnabled(false);
          setHasToggledTorch(false);
          workletEpochSV.value += 1;

          if (side === 'front') {
            dispatch({
              type: 'FRONT_CAPTURE_SUCCEEDED',
              uri: Array.from(keptWinningUrisRef.current).slice(-1)[0],
              signature: analysis.signature,
              bounds: analysis.bounds,
              timestamp: Date.now(),
            });
          } else {
            dispatch({
              type: 'BACK_CAPTURE_SUCCEEDED',
              uri: Array.from(keptWinningUrisRef.current).slice(-1)[0],
              bounds: analysis.bounds,
              timestamp: Date.now(),
            });
          }

          dispatch({
            type: 'OCR_SUCCEEDED',
            durationMs: outcome.durationMs,
            fieldsCount: outcome.fieldsCount,
          });
        } else {
          dispatch({
            type: 'LIVE_OCR_PROGRESS',
            attemptCount: outcome.attemptCount,
            fieldsCount: outcome.fieldsCount,
            durationMs: outcome.durationMs,
            duplicateWarning: outcome.duplicateFront,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[LiveIDScanner] Live OCR attempt notice: ${msg}`);

        const isHardLinkingError =
          msg.includes('development build') ||
          msg.includes('NativeModules') ||
          msg.includes('linked');
        if (isHardLinkingError) {
          consecutiveHardErrorsRef.current += 1;
        } else {
          consecutiveHardErrorsRef.current = 0;
        }

        if (
          consecutiveHardErrorsRef.current >= 2 &&
          generationAtStart === scanGenerationRef.current
        ) {
          dispatch({ type: 'OCR_FAILED', message: msg });
        }
      } finally {
        try {
          nitroImage.dispose();
        } catch {
          // Ignore double-dispose
        }
        if (tempFileUri && !keptWinningUrisRef.current.has(tempFileUri)) {
          void FileSystem.deleteAsync(tempFileUri, { idempotent: true }).catch(
            () => {}
          );
        }
        isOcrQueueBusyRef.current = false;
        setIsLiveOcrRunning(false);
        isLiveOcrBusySV.value = false;
      }
    },
    [isAnalysisActiveSV, isLiveOcrBusySV, workletEpochSV]
  );

  const handleWorkletFrame = useCallback(
    (frame: Frame) => {
      'worklet';
      try {
        if (!isAnalysisActiveSV.value) {
          return;
        }
        if (!frame.isValid || frame.width <= 0 || frame.height <= 0) {
          return;
        }

        const thresholds = thresholdsSV.value;
        const now = Date.now();
        const globalObj = globalThis as {
          __autoIdScannerWorkletState?: AutoIdWorkletState;
        };
        let workState = globalObj.__autoIdScannerWorkletState;
        if (!workState) {
          workState = {
            lastAnalyzedMs: 0,
            lastFrameLogMs: 0,
            lastOcrAttemptMs: 0,
            epoch: -1,
            grayBuffer: new Uint8Array(WORKLET_BUFFER_BYTES),
            prevSample: null,
            prevBounds: null,
          };
          globalObj.__autoIdScannerWorkletState = workState;
        }

        const currentEpoch = workletEpochSV.value;
        if (workState.epoch !== currentEpoch) {
          workState.epoch = currentEpoch;
          workState.prevSample = null;
          workState.prevBounds = null;
          workState.lastAnalyzedMs = 0;
          workState.lastOcrAttemptMs = 0;
        }

        if (now - workState.lastFrameLogMs >= FRAME_LOG_THROTTLE_MS) {
          workState.lastFrameLogMs = now;
          scheduleOnRN(
            logFrameReceivedOnJS,
            frame.width,
            frame.height,
            frame.orientation,
            frame.pixelFormat
          );
        }

        if (now - workState.lastAnalyzedMs < thresholds.analysisIntervalMs) {
          return;
        }
        workState.lastAnalyzedMs = now;

        const isRotated =
          frame.orientation === 'right' || frame.orientation === 'left';
        const uprightW = isRotated ? frame.height : frame.width;
        const uprightH = isRotated ? frame.width : frame.height;
        const isPortrait = uprightH > uprightW;
        const dstW = isPortrait ? 90 : 120;
        const dstH = isPortrait ? 120 : 90;

        let hasLuminance = false;
        if (frame.isPlanar) {
          const planes = frame.getPlanes();
          if (planes.length > 0 && planes[0].isValid) {
            const yPlane = planes[0];
            const buffer = yPlane.getPixelBuffer();
            const yBytes = new Uint8Array(buffer);
            downsampleYPlaneWorklet(
              yBytes,
              yPlane.width,
              yPlane.height,
              yPlane.bytesPerRow,
              frame.orientation,
              dstW,
              dstH,
              workState.grayBuffer
            );
            hasLuminance = true;
          }
        } else {
          const fmt = frame.pixelFormat;
          if (fmt === 'rgb-bgra-8-bit' || fmt === 'rgb-rgba-8-bit') {
            const buffer = frame.getPixelBuffer();
            const rgbaBytes = new Uint8Array(buffer);
            const bytesPerRow = Math.max(
              frame.width * 4,
              Math.floor(rgbaBytes.length / Math.max(1, frame.height))
            );
            downsampleRgbaLuminanceWorklet(
              rgbaBytes,
              frame.width,
              frame.height,
              bytesPerRow,
              frame.orientation,
              fmt === 'rgb-bgra-8-bit',
              dstW,
              dstH,
              workState.grayBuffer
            );
            hasLuminance = true;
          }
        }

        if (!hasLuminance) {
          return;
        }

        const evaluated = analyzeGrayscaleFrameWorklet(
          workState.grayBuffer,
          dstW,
          dstH,
          uprightW,
          uprightH,
          thresholds,
          workState.prevSample,
          workState.prevBounds,
          now
        );

        workState.prevSample = evaluated.nextSample;
        workState.prevBounds = evaluated.analysis.bounds;

        const canTriggerLiveOcr =
          !isLiveOcrBusySV.value &&
          now - workState.lastOcrAttemptMs >= LIVE_OCR_THROTTLE_MS &&
          evaluated.analysis.detected &&
          evaluated.analysis.framingOk &&
          evaluated.analysis.borderCoherence >= MIN_BORDER_COHERENCE_FOR_OCR &&
          evaluated.analysis.quality.isLightingOk &&
          evaluated.analysis.quality.sharpness >= thresholds.minSharpness &&
          evaluated.analysis.quality.stability >= thresholds.minStability;

        if (canTriggerLiveOcr) {
          isLiveOcrBusySV.value = true;
          workState.lastOcrAttemptMs = now;
          try {
            const nitroImage = HybridFrameConverter.convertFrameToImage(frame);
            scheduleOnRN(
              handleLiveFrameCandidateOnJS,
              nitroImage,
              evaluated.analysis,
              currentEpoch
            );
            return;
          } catch {
            isLiveOcrBusySV.value = false;
          }
        }

        scheduleOnRN(handleFrameAnalysisOnJS, evaluated.analysis);
      } finally {
        frame.dispose();
      }
    },
    [
      handleFrameAnalysisOnJS,
      handleLiveFrameCandidateOnJS,
      isAnalysisActiveSV,
      isLiveOcrBusySV,
      logFrameReceivedOnJS,
      thresholdsSV,
      workletEpochSV,
    ]
  );

  // Request high-detail 4:3 YUV frames (without preview-downscale cap) so live
  // selected frames retain crisp small text for ML Kit OCR without Photo UseCase swaps.
  const frameOutput = useFrameOutput({
    pixelFormat: 'yuv',
    targetResolution: CommonResolutions.FHD_4_3,
    enablePreviewSizedOutputBuffers: false,
    dropFramesWhileBusy: true,
    onFrame: handleWorkletFrame,
  });

  const cameraOutputs = useMemo(() => [frameOutput], [frameOutput]);

  // Open extracted-information preview automatically once live OCR gathers sufficient fields.
  useEffect(() => {
    if (state.phase !== 'completed' || !state.frontImageUri) {
      return;
    }

    const resultKey = `${state.activeSide}|${state.frontImageUri}|${
      state.backImageUri ?? ''
    }`;
    if (lastDeliveredKeyRef.current === resultKey) {
      return;
    }
    lastDeliveredKeyRef.current = resultKey;
    setTorchEnabled(false);
    setHasToggledTorch(false);

    console.log(
      `[LiveIDScanner] Review screen opened: side=${state.activeSide} fieldsRecognized=${state.liveRecognizedFieldsCount} lastOcrMs=${state.lastOcrDurationMs}`
    );

    onScanCompleteRef.current?.({
      frontImageUri: state.frontImageUri,
      backImageUri: state.backImageUri ?? undefined,
      skippedBackSide: state.skippedBackSide,
      captureMode: state.captureMode,
      detectedCategory: state.detectedCategory,
      capturedAt: new Date().toISOString(),
    });
  }, [
    state.activeSide,
    state.backImageUri,
    state.captureMode,
    state.detectedCategory,
    state.frontImageUri,
    state.lastOcrDurationMs,
    state.liveRecognizedFieldsCount,
    state.phase,
    state.skippedBackSide,
  ]);

  const retryOcr = useCallback(() => {
    completedSideRef.current = false;
    consecutiveHardErrorsRef.current = 0;
    isOcrQueueBusyRef.current = false;
    isLiveOcrBusySV.value = false;
    setIsLiveOcrRunning(false);
    setCameraErrorMessage(null);
    scanGenerationRef.current += 1;
    workletEpochSV.value += 1;
    dispatch({ type: 'RETRY_OCR', timestamp: Date.now() });
  }, [isLiveOcrBusySV, workletEpochSV]);

  const startBackScan = useCallback(() => {
    completedSideRef.current = false;
    lastDeliveredKeyRef.current = null;
    consecutiveHardErrorsRef.current = 0;
    isOcrQueueBusyRef.current = false;
    isLiveOcrBusySV.value = false;
    setIsLiveOcrRunning(false);
    setCameraErrorMessage(null);
    scanGenerationRef.current += 1;
    workletEpochSV.value += 1;
    dispatch({ type: 'START_BACK_SCAN' });
  }, [isLiveOcrBusySV, workletEpochSV]);

  const rescanCurrentSide = useCallback(() => {
    completedSideRef.current = false;
    lastDeliveredKeyRef.current = null;
    consecutiveHardErrorsRef.current = 0;
    isOcrQueueBusyRef.current = false;
    isLiveOcrBusySV.value = false;
    setIsLiveOcrRunning(false);
    setCameraErrorMessage(null);
    scanGenerationRef.current += 1;
    workletEpochSV.value += 1;
    dispatch({ type: 'RESCAN_CURRENT_SIDE' });
  }, [isLiveOcrBusySV, workletEpochSV]);

  const skipBackSide = useCallback(() => {
    completedSideRef.current = true;
    dispatch({ type: 'SKIP_BACK_SIDE' });
  }, []);

  const retakeFront = useCallback(() => {
    completedSideRef.current = false;
    lastDeliveredKeyRef.current = null;
    consecutiveHardErrorsRef.current = 0;
    isOcrQueueBusyRef.current = false;
    isLiveOcrBusySV.value = false;
    setIsLiveOcrRunning(false);
    setCameraErrorMessage(null);
    scanGenerationRef.current += 1;
    workletEpochSV.value += 1;
    dispatch({ type: 'RETAKE_FRONT' });
  }, [isLiveOcrBusySV, workletEpochSV]);

  const setTargetDocument = useCallback(
    (target: ScannerDocumentTarget) => {
      workletEpochSV.value += 1;
      dispatch({ type: 'SET_DOCUMENT_TARGET', target });
    },
    [workletEpochSV]
  );

  const resetScanner = useCallback(
    (keepMode = false) => {
      scanGenerationRef.current += 1;
      completedSideRef.current = false;
      lastDeliveredKeyRef.current = null;
      consecutiveHardErrorsRef.current = 0;
      isOcrQueueBusyRef.current = false;
      isLiveOcrBusySV.value = false;
      isSessionStartedRef.current = false;
      setIsSessionStarted(false);
      setIsLiveOcrRunning(false);
      setTorchEnabled(false);
      setHasToggledTorch(false);
      setCameraErrorMessage(null);
      workletEpochSV.value += 1;

      keptWinningUrisRef.current.clear();

      dispatch({ type: 'RESET', keepMode });
    },
    [isLiveOcrBusySV, workletEpochSV]
  );

  const retryCamera = useCallback(() => {
    completedSideRef.current = false;
    consecutiveHardErrorsRef.current = 0;
    isOcrQueueBusyRef.current = false;
    isLiveOcrBusySV.value = false;
    isSessionStartedRef.current = false;
    setIsSessionStarted(false);
    setIsLiveOcrRunning(false);
    setTorchEnabled(false);
    setHasToggledTorch(false);
    setCameraErrorMessage(null);
    setCameraInstanceKey((k) => k + 1);
    scanGenerationRef.current += 1;
    workletEpochSV.value += 1;
    dispatch({ type: 'RESCAN_CURRENT_SIDE' });
  }, [isLiveOcrBusySV, workletEpochSV]);

  const toggleTorch = useCallback(() => {
    if (!device?.hasTorch || !isSessionStartedRef.current) return;
    setHasToggledTorch(true);
    setTorchEnabled((prev) => !prev);
  }, [device?.hasTorch]);

  const handleCameraStarted = useCallback(() => {
    isSessionStartedRef.current = true;
    setIsSessionStarted(true);
    setCameraErrorMessage(null);
  }, []);

  const handleCameraStopped = useCallback(() => {
    isSessionStartedRef.current = false;
    setIsSessionStarted(false);
  }, []);

  const handleCameraError = useCallback((error: Error) => {
    const msgLower = (error?.message || '').toLowerCase();
    if (!isCameraActiveRef.current && msgLower.includes('not active')) {
      return;
    }
    setCameraErrorMessage(formatFriendlyCameraError(error));
    isSessionStartedRef.current = false;
    setIsSessionStarted(false);
    setTorchEnabled(false);
    setHasToggledTorch(false);
  }, []);

  const torchMode: 'on' | 'off' | undefined =
    isSessionStarted && isCameraActive && device?.hasTorch && hasToggledTorch
      ? torchEnabled
        ? 'on'
        : 'off'
      : undefined;

  const stableProgress = useMemo(() => {
    if (state.requiredStableFrames <= 0) return 0;
    return Math.min(1, state.stableFrameCount / state.requiredStableFrames);
  }, [state.requiredStableFrames, state.stableFrameCount]);

  return {
    state,
    device,
    hasPermission,
    canRequestPermission,
    permissionStatus,
    requestPermission,
    isCameraActive,
    isSessionStarted,
    isLiveOcrRunning,
    cameraInstanceKey,
    cameraOutputs,
    torchEnabled,
    torchMode,
    canUseTorch: Boolean(device?.hasTorch) && isSessionStarted,
    cameraErrorMessage,
    stableProgress,
    retryOcr,
    startBackScan,
    rescanCurrentSide,
    skipBackSide,
    retakeFront,
    setTargetDocument,
    resetScanner,
    retryCamera,
    toggleTorch,
    handleCameraStarted,
    handleCameraStopped,
    handleCameraError,
  };
}
