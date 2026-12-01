import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { DocumentRecord } from '../../document-collection/model/types';
import { CreateVisitorPassInput, VisitorRelationship } from '../model/types';

interface VisitorDetailsFormProps {
  documentRecord: DocumentRecord;
  onSubmit: (input: CreateVisitorPassInput) => void;
  onCancel: () => void;
  isSubmitting?: boolean;
}

const RELATIONSHIPS: VisitorRelationship[] = [
  'Father',
  'Mother',
  'Guardian',
  'Other',
];

const PURPOSE_PRESETS = [
  'Parent-Teacher Meeting',
  'Student Pickup',
  'Fee Payment',
  'Administrative Meeting',
  'General Inquiry',
];

export default function VisitorDetailsForm({
  documentRecord,
  onSubmit,
  onCancel,
  isSubmitting = false,
}: VisitorDetailsFormProps) {
  // Format today's date as YYYY-MM-DD
  const getTodayDate = (): string => {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  // Prefill Visitor Name from document holder, but allow complete editing
  const [visitorName, setVisitorName] = useState(documentRecord.fullName || '');
  const [relationship, setRelationship] = useState<VisitorRelationship | string>('Father');
  const [customRelationship, setCustomRelationship] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [purposeOfVisit, setPurposeOfVisit] = useState('Parent-Teacher Meeting');
  const [visitDate, setVisitDate] = useState(getTodayDate());

  // Validation error state
  const [errors, setErrors] = useState<Record<string, string>>({});

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!visitorName.trim()) {
      newErrors.visitorName = 'Visitor name is required.';
    }

    if (relationship === 'Other' && !customRelationship.trim()) {
      newErrors.relationship = 'Please specify the relationship.';
    }

    if (!contactNumber.trim()) {
      newErrors.contactNumber = 'Contact number is required.';
    }

    if (!purposeOfVisit.trim()) {
      newErrors.purposeOfVisit = 'Purpose of visit is required.';
    }

    if (!visitDate.trim()) {
      newErrors.visitDate = 'Visit date is required.';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = () => {
    if (!validate()) return;

    const resolvedRelationship =
      relationship === 'Other' ? customRelationship.trim() : relationship;

    const input: CreateVisitorPassInput = {
      sourceDocumentId: documentRecord.id,
      visitorName: visitorName.trim(),
      relationship: resolvedRelationship,
      contactNumber: contactNumber.trim(),
      purposeOfVisit: purposeOfVisit.trim(),
      visitDate: visitDate.trim(),
      // Verified document holder details prefilled from DocumentRecord
      documentHolderName: documentRecord.fullName || '—',
      documentType: documentRecord.documentType,
      documentTypeLabel: documentRecord.documentTypeLabel || documentRecord.documentType,
      documentNumber: documentRecord.documentNumber || '—',
      nationality: documentRecord.nationality || '—',
      dateOfBirth: documentRecord.dateOfBirth || '—',
    };

    // Mandatory Privacy Confirmation Notice
    Alert.alert(
      '⚠️ Privacy Notice: Encoded QR Code',
      'The reverse (back) side of this visitor pass includes a QR code encoding visitor information (Visitor Name, Contact Number, Document Number, Date of Birth, and Purpose of Visit) for security verification.\n\nPlease note: Anyone who scans this QR code with a camera or scanner app can read this encoded information.\n\nDo you want to proceed with generating this visitor pass?',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Confirm & Generate',
          style: 'default',
          onPress: () => onSubmit(input),
        },
      ]
    );
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.keyboardContainer}
    >
      <ScrollView
        style={styles.scrollContainer}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Header Notice */}
        <View style={styles.headerNotice}>
          <Text style={styles.noticeIcon}>🏫</Text>
          <View style={styles.noticeTextContainer}>
            <Text style={styles.noticeTitle}>School Parent & Guardian Visit</Text>
            <Text style={styles.noticeSubtitle}>
              Generate an official school visitor pass using verified identity information.
            </Text>
          </View>
        </View>

        {/* Section 1: Linked Document Information (Read-only summary) */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>1. Verified Document Details</Text>
            <View style={styles.docTypeBadge}>
              <Text style={styles.docTypeBadgeText}>
                {documentRecord.documentTypeLabel || documentRecord.documentType}
              </Text>
            </View>
          </View>

          <View style={styles.docGrid}>
            <View style={styles.docField}>
              <Text style={styles.fieldLabel}>ID Holder Name</Text>
              <Text style={styles.fieldValue}>{documentRecord.fullName || '—'}</Text>
            </View>

            <View style={styles.docField}>
              <Text style={styles.fieldLabel}>Document Number</Text>
              <Text style={[styles.fieldValue, styles.monoValue]}>
                {documentRecord.documentNumber || '—'}
              </Text>
            </View>

            <View style={styles.docField}>
              <Text style={styles.fieldLabel}>Nationality</Text>
              <Text style={styles.fieldValue}>{documentRecord.nationality || '—'}</Text>
            </View>

            <View style={styles.docField}>
              <Text style={styles.fieldLabel}>Date of Birth</Text>
              <Text style={styles.fieldValue}>{documentRecord.dateOfBirth || '—'}</Text>
            </View>
          </View>
        </View>

        {/* Section 2: Visitor Details (Editable) */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>2. Visitor Information</Text>

          {/* Visitor Name */}
          <View style={styles.inputGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.inputLabel}>Visitor Name *</Text>
              <Text style={styles.labelHint}>
                (Edit if visitor differs from ID holder)
              </Text>
            </View>
            <TextInput
              style={[styles.input, errors.visitorName && styles.inputError]}
              value={visitorName}
              onChangeText={(val) => {
                setVisitorName(val);
                if (errors.visitorName) {
                  setErrors((prev) => ({ ...prev, visitorName: '' }));
                }
              }}
              placeholder="Full name of actual visitor"
              placeholderTextColor="#94A3B8"
            />
            {errors.visitorName ? (
              <Text style={styles.errorText}>{errors.visitorName}</Text>
            ) : null}
          </View>

          {/* Relationship Chips */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Relationship to Student *</Text>
            <View style={styles.chipsContainer}>
              {RELATIONSHIPS.map((rel) => {
                const isSelected = relationship === rel;
                return (
                  <Pressable
                    key={rel}
                    style={[styles.chip, isSelected && styles.chipSelected]}
                    onPress={() => {
                      setRelationship(rel);
                      if (errors.relationship) {
                        setErrors((prev) => ({ ...prev, relationship: '' }));
                      }
                    }}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        isSelected && styles.chipTextSelected,
                      ]}
                    >
                      {rel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {relationship === 'Other' && (
              <TextInput
                style={[
                  styles.input,
                  styles.customRelInput,
                  errors.relationship && styles.inputError,
                ]}
                value={customRelationship}
                onChangeText={(val) => {
                  setCustomRelationship(val);
                  if (errors.relationship) {
                    setErrors((prev) => ({ ...prev, relationship: '' }));
                  }
                }}
                placeholder="Specify relationship (e.g. Uncle, Aunt, Grandparent)"
                placeholderTextColor="#94A3B8"
              />
            )}
            {errors.relationship ? (
              <Text style={styles.errorText}>{errors.relationship}</Text>
            ) : null}
          </View>

          {/* Contact Number */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Contact Phone Number *</Text>
            <TextInput
              style={[styles.input, errors.contactNumber && styles.inputError]}
              value={contactNumber}
              onChangeText={(val) => {
                setContactNumber(val);
                if (errors.contactNumber) {
                  setErrors((prev) => ({ ...prev, contactNumber: '' }));
                }
              }}
              placeholder="+968 9123 4567 or +91 98765 43210"
              placeholderTextColor="#94A3B8"
              keyboardType="phone-pad"
            />
            {errors.contactNumber ? (
              <Text style={styles.errorText}>{errors.contactNumber}</Text>
            ) : null}
          </View>

          {/* Visit Date */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Visit Date * (YYYY-MM-DD)</Text>
            <TextInput
              style={[styles.input, errors.visitDate && styles.inputError]}
              value={visitDate}
              onChangeText={(val) => {
                setVisitDate(val);
                if (errors.visitDate) {
                  setErrors((prev) => ({ ...prev, visitDate: '' }));
                }
              }}
              placeholder="YYYY-MM-DD"
              placeholderTextColor="#94A3B8"
            />
            {errors.visitDate ? (
              <Text style={styles.errorText}>{errors.visitDate}</Text>
            ) : null}
          </View>

          {/* Purpose of Visit */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Purpose of Visit *</Text>
            <View style={styles.presetChipsRow}>
              {PURPOSE_PRESETS.map((p) => {
                const isSelected = purposeOfVisit === p;
                return (
                  <Pressable
                    key={p}
                    style={[
                      styles.presetChip,
                      isSelected && styles.presetChipSelected,
                    ]}
                    onPress={() => {
                      setPurposeOfVisit(p);
                      if (errors.purposeOfVisit) {
                        setErrors((prev) => ({ ...prev, purposeOfVisit: '' }));
                      }
                    }}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        isSelected && styles.presetChipTextSelected,
                      ]}
                    >
                      {p}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              style={[styles.input, errors.purposeOfVisit && styles.inputError]}
              value={purposeOfVisit}
              onChangeText={(val) => {
                setPurposeOfVisit(val);
                if (errors.purposeOfVisit) {
                  setErrors((prev) => ({ ...prev, purposeOfVisit: '' }));
                }
              }}
              placeholder="Or enter custom visit purpose"
              placeholderTextColor="#94A3B8"
            />
            {errors.purposeOfVisit ? (
              <Text style={styles.errorText}>{errors.purposeOfVisit}</Text>
            ) : null}
          </View>
        </View>

        {/* Privacy & QR Code Banner */}
        <View style={styles.qrPrivacyNotice}>
          <Text style={styles.qrPrivacyIcon}>🔒</Text>
          <View style={styles.qrPrivacyTextContainer}>
            <Text style={styles.qrPrivacyTitle}>QR Code & Privacy Notice</Text>
            <Text style={styles.qrPrivacySubtitle}>
              Generating this pass creates a scannable QR code on the back side containing visitor information for school verification. Anyone who scans the QR code can read its contents.
            </Text>
          </View>
        </View>

        {/* Action Buttons */}
        <View style={styles.actionRow}>
          <Pressable
            style={styles.cancelBtn}
            onPress={onCancel}
            disabled={isSubmitting}
          >
            <Text style={styles.cancelBtnText}>Cancel</Text>
          </Pressable>

          <Pressable
            style={[styles.submitBtn, isSubmitting && styles.submitBtnDisabled]}
            onPress={handleSubmit}
            disabled={isSubmitting}
          >
            <Text style={styles.submitBtnText}>
              {isSubmitting ? 'Generating Pass...' : '🎫 Generate Visitor Pass'}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
  },
  scrollContainer: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
  },
  headerNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  qrPrivacyNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#FFFBEB',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  qrPrivacyIcon: {
    fontSize: 20,
    marginTop: 1,
  },
  qrPrivacyTextContainer: {
    flex: 1,
  },
  qrPrivacyTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
    marginBottom: 3,
  },
  qrPrivacySubtitle: {
    fontSize: 11,
    color: '#B45309',
    lineHeight: 16,
  },
  noticeIcon: {
    fontSize: 26,
  },
  noticeTextContainer: {
    flex: 1,
  },
  noticeTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E3A8A',
    marginBottom: 2,
  },
  noticeSubtitle: {
    fontSize: 12,
    color: '#3B82F6',
    lineHeight: 16,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 10,
  },
  docTypeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: '#F1F5F9',
    borderRadius: 6,
  },
  docTypeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  docGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    backgroundColor: '#F8FAFC',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  docField: {
    width: '47%',
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  fieldValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
  },
  monoValue: {
    fontFamily: 'monospace',
    color: '#0F172A',
  },
  inputGroup: {
    marginBottom: 14,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 6,
  },
  labelHint: {
    fontSize: 11,
    color: '#64748B',
    fontStyle: 'italic',
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  inputError: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  errorText: {
    fontSize: 11,
    color: '#EF4444',
    marginTop: 4,
    fontWeight: '500',
  },
  chipsContainer: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  chip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipSelected: {
    backgroundColor: '#1E40AF',
    borderColor: '#1E40AF',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  chipTextSelected: {
    color: '#FFFFFF',
  },
  customRelInput: {
    marginTop: 6,
  },
  presetChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  presetChipSelected: {
    backgroundColor: '#DBEAFE',
    borderColor: '#3B82F6',
  },
  presetChipText: {
    fontSize: 11,
    fontWeight: '500',
    color: '#475569',
  },
  presetChipTextSelected: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
  submitBtn: {
    flex: 2,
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
  submitBtnDisabled: {
    opacity: 0.6,
  },
  submitBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
