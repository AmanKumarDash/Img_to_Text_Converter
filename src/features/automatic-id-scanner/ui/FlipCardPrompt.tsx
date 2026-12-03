import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

export interface FlipCardPromptProps {
  frontImageUri: string | null;
  onSkipBackSide: () => void;
  onRetakeFront: () => void;
}

export function FlipCardPrompt({
  frontImageUri,
  onSkipBackSide,
  onRetakeFront,
}: FlipCardPromptProps) {
  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        {frontImageUri ? (
          <Image
            source={{ uri: frontImageUri }}
            style={styles.thumbnail}
            resizeMode="cover"
          />
        ) : null}
        <View style={styles.copyColumn}>
          <Text style={styles.title}>Front Side Captured</Text>
          <Text style={styles.subtitle}>
            Turn the card over now. The camera stays open and will scan the back side automatically.
          </Text>
        </View>
      </View>

      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={onRetakeFront}
          activeOpacity={0.8}
        >
          <Text style={styles.secondaryButtonText}>Retake Front</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.primaryButton}
          onPress={onSkipBackSide}
          activeOpacity={0.8}
        >
          <Text style={styles.primaryButtonText}>Skip Back Side</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderRadius: 16,
    padding: 14,
    marginHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.55)',
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  thumbnail: {
    width: 68,
    height: 44,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    backgroundColor: '#1E293B',
  },
  copyColumn: {
    flex: 1,
    gap: 4,
  },
  title: {
    color: '#38BDF8',
    fontSize: 15,
    fontWeight: '700',
  },
  subtitle: {
    color: '#E2E8F0',
    fontSize: 13,
    lineHeight: 18,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.5)',
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
  },
  primaryButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#2563EB',
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
