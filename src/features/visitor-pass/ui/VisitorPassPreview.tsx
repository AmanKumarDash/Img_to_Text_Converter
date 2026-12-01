import React, { useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { VisitorPassData } from '../model/types';
import { QrCodeService } from '../services/qrCodeService';

interface VisitorPassPreviewProps {
  pass: VisitorPassData;
  onSavePdf: () => void;
  onSharePdf: () => void;
  onReturn: () => void;
  isSavingPdf?: boolean;
  isSharingPdf?: boolean;
}

export default function VisitorPassPreview({
  pass,
  onSavePdf,
  onSharePdf,
  onReturn,
  isSavingPdf = false,
  isSharingPdf = false,
}: VisitorPassPreviewProps) {
  // Tab toggle between Front and Back sides
  const [selectedSide, setSelectedSide] = useState<'front' | 'back'>('front');
  const [showRawJson, setShowRawJson] = useState(false);

  // Generate dynamic QR code payload and high-contrast BMP data URI
  const qrJson = useMemo(
    () => QrCodeService.generateVisitorPassQrJson(pass),
    [pass]
  );

  const qrBmpUri = useMemo(
    () => QrCodeService.generateQrBmpDataUri(qrJson, 3),
    [qrJson]
  );

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Bar: Return Button */}
      <View style={styles.topBar}>
        <Pressable style={styles.backBtn} onPress={onReturn}>
          <Text style={styles.backBtnText}>← Return to Document Details</Text>
        </Pressable>
      </View>

      {/* Side Selector Tabs (Front Side vs Back Side / QR Code) */}
      <View style={styles.sideTabsContainer}>
        <Pressable
          style={[
            styles.sideTab,
            selectedSide === 'front' && styles.sideTabActive,
          ]}
          onPress={() => setSelectedSide('front')}
        >
          <Text
            style={[
              styles.sideTabText,
              selectedSide === 'front' && styles.sideTabTextActive,
            ]}
          >
            📄 Front Side
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.sideTab,
            selectedSide === 'back' && styles.sideTabActive,
          ]}
          onPress={() => setSelectedSide('back')}
        >
          <Text
            style={[
              styles.sideTabText,
              selectedSide === 'back' && styles.sideTabTextActive,
            ]}
          >
            🔄 Back Side (QR Code)
          </Text>
        </Pressable>
      </View>

      {/* FRONT SIDE PREVIEW */}
      {selectedSide === 'front' ? (
        <View style={styles.passCard}>
          {/* Card Header Banner */}
          <View style={styles.cardHeader}>
            <View style={styles.headerTitleContainer}>
              <Text style={styles.cardHeaderTitle}>VISITOR PASS</Text>
              <Text style={styles.cardHeaderSubtitle}>
                SCHOOL PARENT & GUARDIAN OFFICIAL ENTRY PASS
              </Text>
            </View>

            {/* Pass Number Badge */}
            <View style={styles.passBadge}>
              <Text style={styles.passBadgeLabel}>PASS NUMBER</Text>
              <Text style={styles.passBadgeValue}>{pass.passNumber}</Text>
            </View>
          </View>

          {/* Gold Accent Strip */}
          <View style={styles.goldStrip} />

          {/* Card Body */}
          <View style={styles.cardBody}>
            {/* Visitor Name Spotlight */}
            <View style={styles.nameSection}>
              <Text style={styles.nameLabel}>VISITOR FULL NAME</Text>
              <Text style={styles.nameValue}>
                {pass.visitorName || 'Unnamed Visitor'}
              </Text>
            </View>

            <View style={styles.divider} />

            {/* Organized Details Grid */}
            <View style={styles.grid}>
              {/* Left Column: Visit details */}
              <View style={styles.gridCol}>
                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>RELATIONSHIP</Text>
                  <Text style={styles.detailValue}>
                    {pass.relationship || 'Visitor'}
                  </Text>
                </View>

                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>CONTACT NUMBER</Text>
                  <Text style={styles.detailValue}>
                    {pass.contactNumber || '—'}
                  </Text>
                </View>

                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>VISIT DATE</Text>
                  <Text style={[styles.detailValue, styles.highlightDate]}>
                    {pass.visitDate || '—'}
                  </Text>
                </View>

                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>PURPOSE OF VISIT</Text>
                  <Text style={styles.detailValue}>
                    {pass.purposeOfVisit || 'School Visit'}
                  </Text>
                </View>
              </View>

              {/* Right Column: Identity document details */}
              <View style={styles.gridCol}>
                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>DOCUMENT TYPE</Text>
                  <Text style={styles.detailValue}>
                    {pass.documentTypeLabel || pass.documentType}
                  </Text>
                </View>

                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>DOCUMENT NUMBER</Text>
                  <Text style={[styles.detailValue, styles.monoText]}>
                    {pass.documentNumber || '—'}
                  </Text>
                </View>

                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>NATIONALITY</Text>
                  <Text style={styles.detailValue}>
                    {pass.nationality || '—'}
                  </Text>
                </View>

                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>DATE OF BIRTH</Text>
                  <Text style={styles.detailValue}>
                    {pass.dateOfBirth || '—'}
                  </Text>
                </View>
              </View>
            </View>

            {/* Security Notice Box */}
            <View style={styles.securityBox}>
              <Text style={styles.securityTitle}>
                SECURITY NOTICE & CAMPUS GUIDELINES:
              </Text>
              <Text style={styles.securitySubtitle}>
                This pass must be presented upon request. Valid only for authorized campus zones on the date specified.
              </Text>
            </View>

            {/* Signature Placeholder Block */}
            <View style={styles.signatureRow}>
              <View style={styles.signatureCol}>
                <View style={styles.signatureLine} />
                <Text style={styles.signatureLabel}>Visitor's Signature</Text>
              </View>

              <View style={styles.signatureCol}>
                <View style={styles.signatureLine} />
                <Text style={styles.signatureLabel}>
                  Authorized Security Officer
                </Text>
              </View>
            </View>
          </View>
        </View>
      ) : (
        /* BACK SIDE PREVIEW (REVERSE SIDE WITH QR CODE) */
        <View style={styles.passCard}>
          {/* Card Header Banner */}
          <View style={styles.cardHeader}>
            <View style={styles.headerTitleContainer}>
              <Text style={styles.cardHeaderTitle}>VISITOR PASS</Text>
              <Text style={styles.cardHeaderSubtitle}>
                OFFICIAL VERIFICATION & ACCESS CONTROL (BACK SIDE)
              </Text>
            </View>

            {/* Pass Number Badge */}
            <View style={styles.passBadge}>
              <Text style={styles.passBadgeLabel}>PASS NUMBER</Text>
              <Text style={styles.passBadgeValue}>{pass.passNumber}</Text>
            </View>
          </View>

          {/* Gold Accent Strip */}
          <View style={styles.goldStrip} />

          {/* Card Body - QR Verification */}
          <View style={styles.cardBodyBack}>
            {/* Instruction Banner */}
            <View style={styles.qrInstructionBanner}>
              <Text style={styles.qrInstructionTitle}>
                Scan to View Visitor Details
              </Text>
              <Text style={styles.qrInstructionSubtitle}>
                Point any smartphone camera or QR scanner at this code to verify credentials.
              </Text>
            </View>

            {/* Centered High-Contrast QR Code */}
            <View style={styles.qrCodeWrapper}>
              <View style={styles.qrCodeContainer}>
                <Image
                  source={{ uri: qrBmpUri }}
                  style={styles.qrImage}
                  resizeMode="contain"
                />
              </View>
              <Text style={styles.qrScanPrompt}>
                📷 Scan with phone camera or barcode reader
              </Text>
            </View>

            {/* Visitor Summary Chips below QR */}
            <View style={styles.qrSummaryBox}>
              <View style={styles.qrSummaryRow}>
                <Text style={styles.qrSummaryLabel}>Visitor:</Text>
                <Text style={styles.qrSummaryValueBold}>
                  {pass.visitorName || '—'}
                </Text>
              </View>

              <View style={styles.qrSummaryRow}>
                <Text style={styles.qrSummaryLabel}>Doc #:</Text>
                <Text style={[styles.qrSummaryValue, styles.monoText]}>
                  {pass.documentTypeLabel} ({pass.documentNumber || '—'})
                </Text>
              </View>

              <View style={styles.qrSummaryRow}>
                <Text style={styles.qrSummaryLabel}>Visit Date:</Text>
                <Text style={styles.qrSummaryDate}>{pass.visitDate || '—'}</Text>
              </View>
            </View>

            {/* Privacy & Security Guidelines Notice */}
            <View style={styles.securityBox}>
              <Text style={styles.securityTitle}>
                SECURITY & VERIFICATION NOTICE:
              </Text>
              <Text style={styles.securitySubtitle}>
                This QR code encodes verified identity & visit authorization data. Must be scanned by authorized school security personnel upon campus entry and exit.
              </Text>
            </View>

            {/* Collapsible View Encoded JSON Data */}
            <Pressable
              style={styles.viewJsonToggleBtn}
              onPress={() => setShowRawJson(!showRawJson)}
            >
              <Text style={styles.viewJsonToggleText}>
                {showRawJson ? 'Hide Encoded JSON ▲' : 'View Encoded JSON Payload ▼'}
              </Text>
            </Pressable>

            {showRawJson && (
              <View style={styles.jsonPayloadBox}>
                <Text style={styles.jsonPayloadText}>{qrJson}</Text>
              </View>
            )}
          </View>
        </View>
      )}

      {/* Dotted Cut Guideline Notice */}
      <View style={styles.cutLineContainer}>
        <View style={styles.dottedLine} />
        <Text style={styles.cutLineText}>
          ✂️ Two-Sided Pass: Page 1 = Front Side, Page 2 = Back Side (with QR code)
        </Text>
      </View>

      {/* Action Buttons: Save & Share PDF */}
      <View style={styles.actionButtonsContainer}>
        <Pressable
          style={[styles.savePdfBtn, isSavingPdf && styles.btnDisabled]}
          onPress={onSavePdf}
          disabled={isSavingPdf || isSharingPdf}
        >
          <Text style={styles.savePdfBtnText}>
            {isSavingPdf ? 'Saving PDF...' : '📥 Save as PDF (2 Pages)'}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.sharePdfBtn, isSharingPdf && styles.btnDisabled]}
          onPress={onSharePdf}
          disabled={isSavingPdf || isSharingPdf}
        >
          <Text style={styles.sharePdfBtnText}>
            {isSharingPdf ? 'Preparing Share...' : '↗️ Share PDF'}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  contentContainer: {
    padding: 16,
    paddingBottom: 40,
    gap: 14,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  backBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  sideTabsContainer: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 10,
    padding: 4,
    gap: 6,
  },
  sideTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  sideTabActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  sideTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  sideTabTextActive: {
    color: '#1E40AF',
    fontWeight: '700',
  },
  passCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  cardHeader: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 20,
    paddingVertical: 18,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitleContainer: {
    flex: 1,
    marginRight: 10,
  },
  cardHeaderTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  cardHeaderSubtitle: {
    fontSize: 9,
    fontWeight: '600',
    color: '#94A3B8',
    marginTop: 2,
    letterSpacing: 0.5,
  },
  passBadge: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D97706',
    alignItems: 'flex-end',
  },
  passBadgeLabel: {
    fontSize: 8,
    fontWeight: '700',
    color: '#F59E0B',
    letterSpacing: 0.5,
  },
  passBadgeValue: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
    fontFamily: 'monospace',
    marginTop: 1,
  },
  goldStrip: {
    height: 4,
    backgroundColor: '#D97706',
  },
  cardBody: {
    padding: 20,
  },
  cardBodyBack: {
    padding: 20,
    alignItems: 'center',
  },
  nameSection: {
    marginBottom: 8,
  },
  nameLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  nameValue: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 14,
  },
  grid: {
    flexDirection: 'row',
    gap: 16,
  },
  gridCol: {
    flex: 1,
    gap: 12,
  },
  detailItem: {
    gap: 2,
  },
  detailLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
  },
  highlightDate: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  monoText: {
    fontFamily: 'monospace',
    color: '#0F172A',
    fontWeight: '700',
  },
  qrInstructionBanner: {
    alignItems: 'center',
    marginBottom: 16,
    width: '100%',
  },
  qrInstructionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1E3A8A',
    textAlign: 'center',
    marginBottom: 4,
  },
  qrInstructionSubtitle: {
    fontSize: 11,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 16,
  },
  qrCodeWrapper: {
    alignItems: 'center',
    marginBottom: 16,
  },
  qrCodeContainer: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  qrImage: {
    width: 210,
    height: 210,
  },
  qrScanPrompt: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 8,
  },
  qrSummaryBox: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
    marginBottom: 14,
  },
  qrSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  qrSummaryLabel: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  qrSummaryValue: {
    fontSize: 12,
    color: '#1E293B',
    fontWeight: '600',
  },
  qrSummaryValueBold: {
    fontSize: 12,
    color: '#0F172A',
    fontWeight: '800',
  },
  qrSummaryDate: {
    fontSize: 12,
    color: '#1D4ED8',
    fontWeight: '700',
  },
  securityBox: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  securityTitle: {
    fontSize: 9,
    fontWeight: '700',
    color: '#1E3A8A',
    marginBottom: 2,
  },
  securitySubtitle: {
    fontSize: 9,
    color: '#475569',
    lineHeight: 13,
  },
  viewJsonToggleBtn: {
    marginTop: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  viewJsonToggleText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#2563EB',
  },
  jsonPayloadBox: {
    width: '100%',
    backgroundColor: '#0F172A',
    borderRadius: 8,
    padding: 10,
    marginTop: 6,
  },
  jsonPayloadText: {
    color: '#38BDF8',
    fontSize: 10,
    fontFamily: 'monospace',
    lineHeight: 14,
  },
  signatureRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 20,
    paddingTop: 8,
  },
  signatureCol: {
    width: '45%',
    alignItems: 'center',
  },
  signatureLine: {
    width: '100%',
    height: 1,
    backgroundColor: '#94A3B8',
    marginBottom: 4,
  },
  signatureLabel: {
    fontSize: 9,
    color: '#64748B',
  },
  cutLineContainer: {
    alignItems: 'center',
    gap: 6,
    marginVertical: 4,
  },
  dottedLine: {
    width: '100%',
    height: 1,
    borderWidth: 1,
    borderColor: '#94A3B8',
    borderStyle: 'dashed',
  },
  cutLineText: {
    fontSize: 11,
    color: '#64748B',
    fontStyle: 'italic',
  },
  actionButtonsContainer: {
    flexDirection: 'row',
    gap: 12,
  },
  savePdfBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 10,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  savePdfBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  sharePdfBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 10,
    backgroundColor: '#1E40AF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1E40AF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  sharePdfBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  btnDisabled: {
    opacity: 0.6,
  },
});
