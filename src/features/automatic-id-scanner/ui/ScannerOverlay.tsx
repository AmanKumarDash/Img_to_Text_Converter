import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  type LayoutChangeEvent,
  StyleSheet,
  View,
} from 'react-native';
import type {
  DocumentQualityStatus,
  FrameAnalysisResult,
  ScannerCaptureMode,
  ScannerDocumentTarget,
  ScannerPhase,
} from '../model/scannerTypes';

export interface ScannerOverlayProps {
  phase: ScannerPhase;
  captureMode: ScannerCaptureMode;
  documentTarget: ScannerDocumentTarget;
  analysis: FrameAnalysisResult | null;
  stableProgress: number;
}

function getFrameAccentColor(
  phase: ScannerPhase,
  captureMode: ScannerCaptureMode,
  status: DocumentQualityStatus | undefined
): string {
  if (phase === 'capturing_front' || phase === 'capturing_back') {
    return '#22C55E';
  }
  if (captureMode === 'manual') {
    return '#F8FAFC';
  }
  if (status === 'ready') {
    return '#22C55E';
  }
  if (
    status === 'too_dark' ||
    status === 'glare_detected' ||
    status === 'blurry' ||
    status === 'unstable' ||
    status === 'poor_framing'
  ) {
    return '#F59E0B';
  }
  return '#4ADE80';
}

export function ScannerOverlay({
  phase,
  captureMode,
  documentTarget,
  analysis,
  stableProgress,
}: ScannerOverlayProps) {
  const scanAnim = useRef(new Animated.Value(0)).current;
  const [guideHeight, setGuideHeight] = useState(210);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanAnim, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(scanAnim, {
          toValue: 0,
          duration: 1400,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [scanAnim]);

  const handleGuideLayout = (event: LayoutChangeEvent) => {
    const h = event.nativeEvent.layout.height;
    if (h > 40) {
      setGuideHeight(h);
    }
  };

  const scanLineTranslateY = scanAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [10, Math.max(24, guideHeight - 14)],
  });

  const isPassport =
    documentTarget === 'INDIAN_PASSPORT' ||
    (documentTarget === 'AUTO' && analysis?.aspectCategory === 'passport');

  const accentColor = getFrameAccentColor(
    phase,
    captureMode,
    analysis?.quality.qualityStatus
  );

  const showDetectedBounds =
    captureMode === 'auto' &&
    Boolean(analysis?.detected && analysis.bounds) &&
    phase !== 'completed';

  const detectedBounds = analysis?.bounds;
  const showLiveSweep =
    phase === 'scanning_front' ||
    phase === 'scanning_back' ||
    phase === 'capturing_front' ||
    phase === 'capturing_back';

  return (
    <View pointerEvents="none" style={styles.container}>
      {/* Live detected document contour in normalized viewport percentages */}
      {showDetectedBounds && detectedBounds ? (
        <View
          style={[
            styles.detectedBoundsBox,
            {
              left: `${Math.max(2, Math.min(94, detectedBounds.x * 100))}%`,
              top: `${Math.max(4, Math.min(92, detectedBounds.y * 100))}%`,
              width: `${Math.max(6, Math.min(96, detectedBounds.width * 100))}%`,
              height: `${Math.max(6, Math.min(92, detectedBounds.height * 100))}%`,
              borderColor: accentColor,
            },
          ]}
        />
      ) : null}

      {/* Centered target alignment frame */}
      <View style={styles.guideWrapper}>
        <View
          onLayout={handleGuideLayout}
          style={[
            styles.guideBox,
            isPassport ? styles.passportRatio : styles.idCardRatio,
            { borderColor: 'rgba(74, 222, 128, 0.35)' },
          ]}
        >
          <View
            style={[
              styles.corner,
              styles.topLeft,
              { borderColor: accentColor },
            ]}
          />
          <View
            style={[
              styles.corner,
              styles.topRight,
              { borderColor: accentColor },
            ]}
          />
          <View
            style={[
              styles.corner,
              styles.bottomLeft,
              { borderColor: accentColor },
            ]}
          />
          <View
            style={[
              styles.corner,
              styles.bottomRight,
              { borderColor: accentColor },
            ]}
          />

          {/* Subtle moving horizontal scan line across live preview */}
          {showLiveSweep ? (
            <Animated.View
              style={[
                styles.liveScanLineContainer,
                { transform: [{ translateY: scanLineTranslateY }] },
              ]}
            >
              <View style={styles.liveScanLineGlow} />
              <View style={styles.liveScanLineCore} />
            </Animated.View>
          ) : null}

          {/* Auto-capture hold-steady progress bar along bottom edge of guide */}
          {captureMode === 'auto' &&
          (phase === 'scanning_front' || phase === 'scanning_back') &&
          stableProgress > 0 ? (
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.round(stableProgress * 100)}%`,
                    backgroundColor: accentColor,
                  },
                ]}
              />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const CORNER_SIZE = 28;
const CORNER_THICKNESS = 4;

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  guideWrapper: {
    width: '88%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideBox: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: 'rgba(34, 197, 94, 0.05)',
    position: 'relative',
    overflow: 'hidden',
  },
  idCardRatio: {
    aspectRatio: 1.586,
  },
  passportRatio: {
    aspectRatio: 1.42,
  },
  detectedBoundsBox: {
    position: 'absolute',
    borderWidth: 2,
    borderRadius: 10,
    backgroundColor: 'rgba(34, 197, 94, 0.08)',
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
  },
  topLeft: {
    top: -1,
    left: -1,
    borderTopWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderTopLeftRadius: 14,
  },
  topRight: {
    top: -1,
    right: -1,
    borderTopWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderTopRightRadius: 14,
  },
  bottomLeft: {
    bottom: -1,
    left: -1,
    borderBottomWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderBottomLeftRadius: 14,
  },
  bottomRight: {
    bottom: -1,
    right: -1,
    borderBottomWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderBottomRightRadius: 14,
  },
  liveScanLineContainer: {
    position: 'absolute',
    left: 6,
    right: 6,
    height: 12,
    justifyContent: 'center',
  },
  liveScanLineGlow: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(74, 222, 128, 0.25)',
  },
  liveScanLineCore: {
    height: 2,
    marginHorizontal: 4,
    borderRadius: 1,
    backgroundColor: 'rgba(134, 239, 172, 0.9)',
  },
  progressTrack: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 10,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
});
