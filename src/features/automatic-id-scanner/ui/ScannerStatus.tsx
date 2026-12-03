import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type {
  FrameAnalysisResult,
  ScannerCaptureMode,
  ScannerDocumentTarget,
  ScannerPhase,
} from '../model/scannerTypes';

export interface ScannerStatusProps {
  phase: ScannerPhase;
  captureMode: ScannerCaptureMode;
  documentTarget: ScannerDocumentTarget;
  analysis: FrameAnalysisResult | null;
  backDuplicateWarning?: boolean;
  errorMessage: string | null;
}

function getPhaseLabel(
  phase: ScannerPhase,
  documentTarget: ScannerDocumentTarget
): string {
  if (documentTarget === 'INDIAN_PASSPORT' && phase === 'scanning_front') {
    return 'PASSPORT PHOTO PAGE';
  }
  switch (phase) {
    case 'scanning_front':
      return 'FRONT SIDE';
    case 'capturing_front':
      return 'ID CARD DETECTED';
    case 'scanning_back':
      return 'BACK SIDE';
    case 'capturing_back':
      return 'ID CARD DETECTED';
    case 'processing_scan':
      return 'ID CARD DETECTED';
    case 'ocr_error':
      return 'EXTRACTION ERROR';
    case 'completed':
      return 'SCAN COMPLETE';
    case 'manual_fallback':
      return 'MANUAL FALLBACK';
    case 'permission_required':
      return 'CAMERA PERMISSION';
    case 'error':
      return 'SCANNER ERROR';
    default:
      return 'INITIALIZING';
  }
}

function getPrimaryMessage(
  phase: ScannerPhase,
  captureMode: ScannerCaptureMode,
  documentTarget: ScannerDocumentTarget,
  analysis: FrameAnalysisResult | null,
  backDuplicateWarning: boolean
): string {
  if (phase === 'capturing_front' || phase === 'capturing_back') {
    return 'ID Card Detected';
  }
  if (phase === 'processing_scan') {
    return 'Extracting Information...';
  }
  if (phase === 'scanning_back' && backDuplicateWarning) {
    return 'Please turn the card over to show the back side.';
  }
  if (captureMode === 'manual') {
    return phase === 'scanning_back'
      ? 'Align the back side inside the frame.'
      : 'Align your document inside the frame.';
  }

  if (analysis?.quality.message) {
    return analysis.quality.message;
  }

  if (phase === 'scanning_back') {
    return 'Place the back side of your ID card inside the frame.';
  }
  if (documentTarget === 'INDIAN_PASSPORT') {
    return 'Place your passport photo page inside the frame.';
  }
  return 'Place your ID card inside the frame.';
}

export function ScannerStatus({
  phase,
  captureMode,
  documentTarget,
  analysis,
  backDuplicateWarning = false,
  errorMessage,
}: ScannerStatusProps) {
  const phaseLabel = getPhaseLabel(phase, documentTarget);
  const statusMessage = getPrimaryMessage(
    phase,
    captureMode,
    documentTarget,
    analysis,
    backDuplicateWarning
  );

  const showMetrics =
    captureMode === 'auto' &&
    Boolean(analysis?.detected) &&
    (phase === 'scanning_front' || phase === 'scanning_back');

  const isReady = analysis?.quality.qualityStatus === 'ready' && !backDuplicateWarning;

  return (
    <View pointerEvents="none" style={styles.wrapper}>
      <View style={styles.badgeRow}>
        <View
          style={[
            styles.phaseBadge,
            isReady ? styles.phaseBadgeReady : styles.phaseBadgeNeutral,
          ]}
        >
          <Text style={styles.phaseBadgeText}>{phaseLabel}</Text>
        </View>
        <View style={styles.modeBadge}>
          <Text style={styles.modeBadgeText}>AUTO SCAN</Text>
        </View>
      </View>

      <View style={styles.messageCard}>
        <Text style={styles.messageText}>{statusMessage}</Text>
      </View>

      {showMetrics && analysis ? (
        <View style={styles.metricsRow}>
          <QualityPill label="Light" ok={analysis.quality.isLightingOk} />
          <QualityPill label="Sharp" ok={analysis.quality.isSharpEnough} />
          <QualityPill label="Steady" ok={analysis.quality.isStableEnough} />
        </View>
      ) : null}

      {errorMessage ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      ) : null}
    </View>
  );
}

function QualityPill({ label, ok }: { label: string; ok: boolean }) {
  return (
    <View style={[styles.pill, ok ? styles.pillOk : styles.pillWarn]}>
      <Text style={[styles.pillText, ok ? styles.pillTextOk : styles.pillTextWarn]}>
        {ok ? 'OK' : '!'} {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  phaseBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  phaseBadgeNeutral: {
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  phaseBadgeReady: {
    backgroundColor: 'rgba(22, 163, 74, 0.88)',
  },
  phaseBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  modeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(37, 99, 235, 0.82)',
  },
  modeBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  messageCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 9,
    maxWidth: '94%',
  },
  messageText: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillOk: {
    backgroundColor: 'rgba(22, 163, 74, 0.25)',
    borderColor: 'rgba(34, 197, 94, 0.65)',
  },
  pillWarn: {
    backgroundColor: 'rgba(217, 119, 6, 0.25)',
    borderColor: 'rgba(245, 158, 11, 0.65)',
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  pillTextOk: {
    color: '#86EFAC',
  },
  pillTextWarn: {
    color: '#FCD34D',
  },
  errorBanner: {
    backgroundColor: 'rgba(185, 28, 28, 0.9)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    maxWidth: '94%',
  },
  errorText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
});
