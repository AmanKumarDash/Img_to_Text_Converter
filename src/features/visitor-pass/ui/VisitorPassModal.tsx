import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { DocumentRecord } from '../../document-collection/model/types';
import {
  CreateVisitorPassInput,
  VisitorPassData,
} from '../model/types';
import { VisitorPassPdfService } from '../services/visitorPassPdfService';
import { VisitorPassService } from '../services/visitorPassService';
import VisitorDetailsForm from './VisitorDetailsForm';
import VisitorPassPreview from './VisitorPassPreview';

interface VisitorPassModalProps {
  visible: boolean;
  documentRecord: DocumentRecord | null;
  onClose: () => void;
}

export default function VisitorPassModal({
  visible,
  documentRecord,
  onClose,
}: VisitorPassModalProps) {
  const [step, setStep] = useState<'form' | 'preview'>('form');
  const [currentPass, setCurrentPass] = useState<VisitorPassData | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingPdf, setIsSavingPdf] = useState(false);
  const [isSharingPdf, setIsSharingPdf] = useState(false);

  // Reset to form whenever the modal opens with a new document
  useEffect(() => {
    if (visible && documentRecord) {
      setStep('form');
      setCurrentPass(null);
    }
  }, [visible, documentRecord?.id]);

  if (!documentRecord) {
    return null;
  }

  // Handle form submission: generates unique pass number and saves locally
  const handleFormSubmit = async (input: CreateVisitorPassInput) => {
    try {
      setIsSubmitting(true);
      const newPass = await VisitorPassService.createPass(input);
      setCurrentPass(newPass);
      setStep('preview');
    } catch (err: any) {
      console.error('Error generating visitor pass:', err);
      Alert.alert(
        'Pass Generation Failed',
        err?.message || 'Could not generate visitor pass. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Save genuine PDF locally
  const handleSavePdf = async () => {
    if (!currentPass) return;
    try {
      setIsSavingPdf(true);
      const result = await VisitorPassPdfService.generateAndSavePdf(currentPass);
      // Update pass record with saved file path
      await VisitorPassService.updatePass(currentPass.id, {
        pdfUri: result.filePath,
      });
      setCurrentPass((prev) =>
        prev ? { ...prev, pdfUri: result.filePath } : null
      );

      Alert.alert(
        '✓ PDF Saved Successfully',
        `Visitor pass saved locally.\n\nFile: ${result.fileName}\nPass No: ${result.passNumber}\nSize: ${(result.sizeBytes / 1024).toFixed(1)} KB`,
        [{ text: 'OK' }]
      );
    } catch (err: any) {
      console.error('Error saving PDF:', err);
      Alert.alert('Save Failed', err?.message || 'Failed to save PDF locally.');
    } finally {
      setIsSavingPdf(false);
    }
  };

  // Share generated PDF
  const handleSharePdf = async () => {
    if (!currentPass) return;
    try {
      setIsSharingPdf(true);
      let filePath = currentPass.pdfUri;
      if (!filePath) {
        const result = await VisitorPassPdfService.generateAndSavePdf(currentPass);
        filePath = result.filePath;
        await VisitorPassService.updatePass(currentPass.id, {
          pdfUri: filePath,
        });
        setCurrentPass((prev) =>
          prev ? { ...prev, pdfUri: filePath } : null
        );
      }
      await VisitorPassPdfService.sharePdf(filePath);
    } catch (err: any) {
      console.error('Error sharing PDF:', err);
      Alert.alert('Share Failed', err?.message || 'Failed to share PDF.');
    } finally {
      setIsSharingPdf(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.modalContainer}>
        {/* Modal Top Bar */}
        <View style={styles.modalHeader}>
          <View style={styles.modalTitleRow}>
            <Text style={styles.modalTitle}>
              {step === 'form' ? 'Generate Visitor Pass' : 'Visitor Pass Preview'}
            </Text>
            {currentPass ? (
              <View style={styles.passNoChip}>
                <Text style={styles.passNoChipText}>{currentPass.passNumber}</Text>
              </View>
            ) : null}
          </View>
          <Pressable style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeBtnText}>✕</Text>
          </Pressable>
        </View>

        {/* Modal Content */}
        {step === 'form' ? (
          <VisitorDetailsForm
            documentRecord={documentRecord}
            onSubmit={handleFormSubmit}
            onCancel={onClose}
            isSubmitting={isSubmitting}
          />
        ) : currentPass ? (
          <VisitorPassPreview
            pass={currentPass}
            onSavePdf={handleSavePdf}
            onSharePdf={handleSharePdf}
            onReturn={() => setStep('form')}
            isSavingPdf={isSavingPdf}
            isSharingPdf={isSharingPdf}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  passNoChip: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  passNoChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
    fontFamily: 'monospace',
  },
  closeBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  closeBtnText: {
    fontSize: 15,
    color: '#475569',
    fontWeight: '700',
  },
});
