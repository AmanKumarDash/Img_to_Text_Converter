import React from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Camera } from 'react-native-vision-camera';
import {
  type LiveOcrFrameOutcome,
  useAutomaticScanner,
} from '../hooks/useAutomaticScanner';
import type {
  AutomaticScanResult,
  QualityThresholds,
  ScannerCaptureMode,
  ScannerDocumentTarget,
} from '../model/scannerTypes';
import { ScannerOverlay } from './ScannerOverlay';
import { ScannerStatus } from './ScannerStatus';

export type AutomaticScannerController = ReturnType<typeof useAutomaticScanner>;

export interface AutomaticScannerProps {
  controller?: AutomaticScannerController;
  initialMode?: ScannerCaptureMode;
  documentTarget?: ScannerDocumentTarget;
  thresholds?: Partial<QualityThresholds>;
  onProcessLiveFrame?: (
    imageUri: string,
    side: 'front' | 'back'
  ) => Promise<LiveOcrFrameOutcome>;
  onScanComplete?: (result: AutomaticScanResult) => void;
  onCancel?: () => void;
  onOpenCollection?: () => void;
  collectionCount?: number;
}

export function AutomaticScanner({
  controller,
  initialMode = 'auto',
  documentTarget = 'AUTO',
  thresholds,
  onProcessLiveFrame,
  onScanComplete,
  onCancel,
  onOpenCollection,
  collectionCount = 0,
}: AutomaticScannerProps) {
  const internalScanner = useAutomaticScanner({
    initialMode,
    documentTarget,
    thresholds,
    onProcessLiveFrame,
    onScanComplete,
  });

  const {
    state,
    device,
    hasPermission,
    requestPermission,
    isCameraActive,
    isLiveOcrRunning,
    cameraInstanceKey,
    cameraOutputs,
    torchEnabled,
    torchMode,
    canUseTorch,
    cameraErrorMessage,
    stableProgress,
    retryOcr,
    rescanCurrentSide,
    retryCamera,
    toggleTorch,
    handleCameraStarted,
    handleCameraStopped,
    handleCameraError,
  } = controller ?? internalScanner;

  if (!hasPermission) {
    return (
      <View style={styles.centeredContainer}>
        <Text style={styles.permissionTitle}>Camera Permission Needed</Text>
        <Text style={styles.permissionCopy}>
          Camera access is required to scan your identity documents automatically.
        </Text>
        <TouchableOpacity
          style={styles.primaryActionButton}
          onPress={() => void requestPermission()}
        >
          <Text style={styles.primaryActionText}>Grant Permission</Text>
        </TouchableOpacity>
        {onOpenCollection ? (
          <TouchableOpacity
            style={styles.secondaryActionButton}
            onPress={onOpenCollection}
          >
            <Text style={styles.secondaryActionText}>
              View Collection ({collectionCount})
            </Text>
          </TouchableOpacity>
        ) : null}
        {onCancel ? (
          <TouchableOpacity style={styles.secondaryActionButton} onPress={onCancel}>
            <Text style={styles.secondaryActionText}>Cancel</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  // Hard native OCR error recovery with Retry & Rescan options
  if (state.phase === 'ocr_error') {
    const activeUri =
      state.activeSide === 'back' ? state.backImageUri : state.frontImageUri;
    return (
      <View style={styles.centeredContainer}>
        {activeUri ? (
          <Image
            source={{ uri: activeUri }}
            style={styles.errorThumb}
            resizeMode="cover"
          />
        ) : null}
        <Text style={styles.errorTitle}>Could Not Extract Details</Text>
        <Text style={styles.permissionCopy}>
          {state.errorMessage ||
            'No readable text was detected. Ensure the card is sharp, well-lit, and retry.'}
        </Text>
        <TouchableOpacity
          style={styles.primaryActionButton}
          onPress={retryOcr}
        >
          <Text style={styles.primaryActionText}>Retry Live Scan</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.secondaryActionButton}
          onPress={rescanCurrentSide}
        >
          <Text style={styles.secondaryActionText}>
            {state.activeSide === 'back' ? 'Scan Back Side Again' : 'Scan Card Again'}
          </Text>
        </TouchableOpacity>
        {onCancel ? (
          <TouchableOpacity style={styles.subtleLinkButton} onPress={onCancel}>
            <Text style={styles.subtleLinkText}>Cancel</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  // Friendly recovery UI if automatic VisionCamera initialization genuinely fails
  if (!device || cameraErrorMessage) {
    return (
      <View style={styles.centeredContainer}>
        <Text style={styles.errorTitle}>Camera Unavailable</Text>
        <Text style={styles.permissionCopy}>
          {cameraErrorMessage ??
            'Looking for the back camera on this device. Tap Retry Camera to restart the live scanner.'}
        </Text>
        <TouchableOpacity
          style={styles.primaryActionButton}
          onPress={retryCamera}
        >
          <Text style={styles.primaryActionText}>Retry Camera</Text>
        </TouchableOpacity>
        {onOpenCollection ? (
          <TouchableOpacity
            style={styles.secondaryActionButton}
            onPress={onOpenCollection}
          >
            <Text style={styles.secondaryActionText}>
              View Collection ({collectionCount})
            </Text>
          </TouchableOpacity>
        ) : null}
        {onCancel ? (
          <TouchableOpacity style={styles.subtleLinkButton} onPress={onCancel}>
            <Text style={styles.subtleLinkText}>Cancel</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  const showLiveOcrIndicator =
    isLiveOcrRunning ||
    state.liveRecognizedFieldsCount > 0 ||
    state.phase === 'processing_scan';

  return (
    <View style={styles.container}>
      <Camera
        key={cameraInstanceKey}
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={isCameraActive}
        outputs={cameraOutputs}
        torchMode={torchMode}
        enableNativeTapToFocusGesture
        onStarted={handleCameraStarted}
        onStopped={handleCameraStopped}
        onError={handleCameraError}
      />

      <ScannerOverlay
        phase={state.phase}
        captureMode={state.captureMode}
        documentTarget={state.documentTarget}
        analysis={state.lastAnalysis}
        stableProgress={stableProgress}
      />

      {/* Minimal top header: Cancel / Flash / Collection — no manual Capture button */}
      <View style={styles.topControls}>
        <View style={styles.topActionRow}>
          {onCancel ? (
            <TouchableOpacity style={styles.chipButton} onPress={onCancel}>
              <Text style={styles.chipButtonText}>
                {state.activeSide === 'back' ? 'Cancel Back' : 'Close'}
              </Text>
            </TouchableOpacity>
          ) : (
            <View />
          )}

          <View style={styles.topRightActions}>
            {canUseTorch ? (
              <TouchableOpacity
                style={[styles.chipButton, torchEnabled && styles.chipButtonActive]}
                onPress={toggleTorch}
              >
                <Text style={styles.chipButtonText}>
                  {torchEnabled ? 'Flash On' : 'Flash'}
                </Text>
              </TouchableOpacity>
            ) : null}

            {onOpenCollection && state.activeSide === 'front' ? (
              <TouchableOpacity
                style={styles.chipButton}
                onPress={onOpenCollection}
              >
                <Text style={styles.chipButtonText}>
                  Collection ({collectionCount})
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        <ScannerStatus
          phase={state.phase}
          captureMode={state.captureMode}
          documentTarget={state.documentTarget}
          analysis={state.lastAnalysis}
          backDuplicateWarning={state.backDuplicateWarning}
          errorMessage={state.errorMessage}
        />
      </View>

      {/* Non-blocking live OCR progression HUD while card stays in frame */}
      {showLiveOcrIndicator ? (
        <View pointerEvents="none" style={styles.bottomExtractingContainer}>
          <View style={styles.detectedPill}>
            <Text style={styles.detectedPillText}>ID Card Detected</Text>
          </View>
          <View style={styles.extractingBar}>
            <ActivityIndicator size="small" color="#4ADE80" />
            <Text style={styles.extractingBarText}>
              {state.liveRecognizedFieldsCount > 0
                ? `Reading ${state.liveRecognizedFieldsCount} field${
                    state.liveRecognizedFieldsCount > 1 ? 's' : ''
                  } from live frames...`
                : state.activeSide === 'back'
                ? 'Reading back side live...'
                : 'Extracting information...'}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  centeredContainer: {
    flex: 1,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 14,
  },
  permissionTitle: {
    color: '#F8FAFC',
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  errorTitle: {
    color: '#FCA5A5',
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  permissionCopy: {
    color: '#CBD5E1',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 320,
  },
  errorThumb: {
    width: 180,
    height: 114,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#475569',
    marginBottom: 4,
  },
  primaryActionButton: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 12,
    minWidth: 210,
    alignItems: 'center',
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryActionButton: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#475569',
    minWidth: 210,
    alignItems: 'center',
  },
  secondaryActionText: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '600',
  },
  subtleLinkButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  subtleLinkText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  topControls: {
    position: 'absolute',
    top: 44,
    left: 0,
    right: 0,
    gap: 12,
  },
  topActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  topRightActions: {
    flexDirection: 'row',
    gap: 8,
  },
  chipButton: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  chipButtonActive: {
    backgroundColor: 'rgba(37, 99, 235, 0.9)',
    borderColor: '#60A5FA',
  },
  chipButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  bottomExtractingContainer: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 34,
    alignItems: 'center',
    gap: 10,
  },
  detectedPill: {
    backgroundColor: 'rgba(22, 163, 74, 0.92)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  detectedPillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  extractingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.4)',
  },
  extractingBarText: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '600',
  },
});
