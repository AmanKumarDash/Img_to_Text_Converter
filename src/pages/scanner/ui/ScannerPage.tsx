import React, { useCallback, useRef, useState } from 'react';
import { Alert, SafeAreaView, StyleSheet } from 'react-native';

import {
  AutomaticScanner,
  countExtractedIdentityFields,
  hasSufficientBackInformation,
  hasSufficientFrontInformation,
  isDuplicateOcrText,
  mergeProgressiveFields,
  useAutomaticScanner,
  type LiveOcrFrameOutcome,
} from '../../../features/automatic-id-scanner';
import {
  CollectionScreen,
  NewDocumentRecordInput,
  useDocumentCollection,
} from '../../../features/document-collection';
import {
  DocumentDetectionResult,
  DocumentDetectionService,
  DocumentFieldExtractor,
  ExtractedDocumentFields,
  ReviewDocumentModal,
} from '../../../features/document-detection';
import { GeneratedWorkbookResult } from '../../../features/export-excel/model/types';
import { ExcelService } from '../../../features/export-excel/services/excelService';
import WorkbookStatusModal from '../../../features/export-excel/ui/WorkbookStatusModal';
import { OfflineOCRService } from '../../../features/ocr/services/offlineOCRService';

function mergeFieldsPreservingEdits(
  existing: ExtractedDocumentFields | null,
  extracted: ExtractedDocumentFields
): ExtractedDocumentFields {
  if (!existing) {
    return extracted;
  }
  return {
    fullName: existing.fullName || extracted.fullName,
    documentNumber: existing.documentNumber || extracted.documentNumber,
    dateOfBirth: existing.dateOfBirth || extracted.dateOfBirth,
    nationality: existing.nationality || extracted.nationality,
    issueDate: existing.issueDate || extracted.issueDate,
    expiryDate: existing.expiryDate || extracted.expiryDate,
    gender: existing.gender || extracted.gender,
    address: existing.address || extracted.address,
  };
}

export default function ScannerPage() {
  // Captured images & raw texts for the active single DocumentRecord draft
  const [frontImage, setFrontImage] = useState<string | null>(null);
  const [backImage, setBackImage] = useState<string | null>(null);
  const [detectionResult, setDetectionResult] =
    useState<DocumentDetectionResult | null>(null);
  const [extractedFields, setExtractedFields] =
    useState<ExtractedDocumentFields | null>(null);
  const [frontRawText, setFrontRawText] = useState<string>('');
  const [backRawText, setBackRawText] = useState<string>('');
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [showCollectionScreen, setShowCollectionScreen] = useState(false);

  // Refs avoid stale closures during progressive live-frame OCR callbacks
  const frontRawTextRef = useRef<string>('');
  const backRawTextRef = useRef<string>('');
  const detectionResultRef = useRef<DocumentDetectionResult | null>(null);
  const editedFieldsRef = useRef<ExtractedDocumentFields | null>(null);
  const frontAttemptCountRef = useRef(0);
  const backAttemptCountRef = useRef(0);

  const {
    records,
    addRecord,
    updateRecord,
    deleteRecord,
    clearCollection,
  } = useDocumentCollection();

  const [workbookResult, setWorkbookResult] =
    useState<GeneratedWorkbookResult | null>(null);
  const [workbookError, setWorkbookError] = useState<string | null>(null);
  const [showWorkbookModal, setShowWorkbookModal] = useState(false);

  const handleExportCollection = () => {
    try {
      setWorkbookError(null);
      if (records.length === 0) {
        Alert.alert('Empty Collection', 'No documents in collection to export.');
        return;
      }
      const result = ExcelService.generateCollectionWorkbook(records);
      setWorkbookResult(result);
      setShowWorkbookModal(true);
    } catch (err: any) {
      console.error('Collection export error:', err);
      setWorkbookError(err?.message || 'Failed to export document collection.');
      setShowWorkbookModal(true);
    }
  };

  /**
   * Processes selected live camera frames continuously with offline ML Kit OCR,
   * progressively accumulates extracted fields, and signals sufficiency to
   * automatically open ReviewDocumentModal once complete information is ready.
   */
  const handleProcessLiveFrame = useCallback(
    async (imageUri: string, side: 'front' | 'back'): Promise<LiveOcrFrameOutcome> => {
      const startedAt = Date.now();
      const ocrResult = await OfflineOCRService.recognizeText(imageUri);
      const durationMs = Date.now() - startedAt;

      console.log(
        `[LiveIDScanner] Raw OCR text (${side}):\n${ocrResult.rawText}`
      );

      if (side === 'front') {
        frontAttemptCountRef.current += 1;
        const attemptCount = frontAttemptCountRef.current;

        const frontText = ocrResult.rawText;
        const detected = DocumentDetectionService.detectDocumentType(frontText);
        const frameFields = DocumentFieldExtractor.extractDualSideFields(
          detected.documentType,
          frontText,
          ''
        );

        const prevDet = detectionResultRef.current;
        const effectiveDetection =
          detected.documentType === 'UNKNOWN' &&
          prevDet &&
          prevDet.documentType !== 'UNKNOWN'
            ? { ...prevDet, rawText: frontText }
            : detected;

        const mergedFields = mergeProgressiveFields(
          editedFieldsRef.current,
          frameFields
        );
        const fieldsCount = countExtractedIdentityFields(mergedFields);
        const sufficient = hasSufficientFrontInformation(
          effectiveDetection,
          mergedFields,
          frontText,
          attemptCount
        );

        console.log(
          `[LiveIDScanner] Extracted fields (front attempt #${attemptCount}): type=${effectiveDetection.documentType} confidence=${effectiveDetection.confidence} fields=${JSON.stringify(
            mergedFields
          )}`
        );

        frontRawTextRef.current = frontText;
        detectionResultRef.current = effectiveDetection;
        editedFieldsRef.current = mergedFields;

        setFrontRawText(frontText);
        setDetectionResult(effectiveDetection);
        setExtractedFields(mergedFields);
        if (sufficient) {
          setFrontImage(imageUri);
        }

        return {
          sufficient,
          fieldsCount,
          attemptCount,
          durationMs,
        };
      }

      // Optional Back-Side Live Frame OCR: check duplicate vs front, then merge into SAME record
      const backText = ocrResult.rawText;
      const currentFrontText = frontRawTextRef.current;

      if (isDuplicateOcrText(currentFrontText, backText)) {
        console.log(
          `[LiveIDScanner] Extracted fields (back): skipped duplicate front-side text`
        );
        return {
          sufficient: false,
          fieldsCount: countExtractedIdentityFields(editedFieldsRef.current),
          attemptCount: backAttemptCountRef.current,
          durationMs,
          duplicateFront: true,
        };
      }

      backAttemptCountRef.current += 1;
      const attemptCount = backAttemptCountRef.current;
      const combinedRaw = backText
        ? `${currentFrontText}\n--- BACK SIDE ---\n${backText}`
        : currentFrontText;

      const detectedCombined =
        DocumentDetectionService.detectDocumentType(combinedRaw);
      const prevDet = detectionResultRef.current;
      const effectiveDetection =
        detectedCombined.documentType === 'UNKNOWN' &&
        prevDet &&
        prevDet.documentType !== 'UNKNOWN'
          ? { ...prevDet, rawText: combinedRaw }
          : detectedCombined;

      const combinedFields = DocumentFieldExtractor.extractDualSideFields(
        effectiveDetection.documentType,
        currentFrontText,
        backText
      );
      const prevFields = editedFieldsRef.current;
      const mergedFields = mergeFieldsPreservingEdits(prevFields, combinedFields);
      const fieldsCount = countExtractedIdentityFields(mergedFields);
      const sufficient = hasSufficientBackInformation(
        currentFrontText,
        backText,
        prevFields,
        mergedFields,
        attemptCount
      );

      console.log(
        `[LiveIDScanner] Extracted fields (back attempt #${attemptCount}): type=${effectiveDetection.documentType} fields=${JSON.stringify(
          mergedFields
        )}`
      );

      backRawTextRef.current = backText;
      detectionResultRef.current = effectiveDetection;
      editedFieldsRef.current = mergedFields;

      setBackRawText(backText);
      setDetectionResult(effectiveDetection);
      setExtractedFields(mergedFields);
      if (sufficient) {
        setBackImage(imageUri);
      }

      return {
        sufficient,
        fieldsCount,
        attemptCount,
        durationMs,
      };
    },
    []
  );

  const handleScanReady = useCallback(() => {
    setShowReviewModal(true);
  }, []);

  const scanner = useAutomaticScanner({
    initialMode: 'auto',
    documentTarget: 'AUTO',
    isPaused: showCollectionScreen || showReviewModal,
    onProcessLiveFrame: handleProcessLiveFrame,
    onScanComplete: handleScanReady,
  });

  const handleReset = useCallback(() => {
    frontRawTextRef.current = '';
    backRawTextRef.current = '';
    detectionResultRef.current = null;
    editedFieldsRef.current = null;
    frontAttemptCountRef.current = 0;
    backAttemptCountRef.current = 0;

    setFrontImage(null);
    setBackImage(null);
    setFrontRawText('');
    setBackRawText('');
    setDetectionResult(null);
    setExtractedFields(null);
    setShowReviewModal(false);

    scanner.resetScanner(false);
  }, [scanner]);

  const handleStartOptionalBackScan = useCallback(
    (currentEditedFields: ExtractedDocumentFields) => {
      editedFieldsRef.current = currentEditedFields;
      backAttemptCountRef.current = 0;
      setExtractedFields(currentEditedFields);
      setShowReviewModal(false);
      scanner.startBackScan();
    },
    [scanner]
  );

  const handleCancelBackScan = useCallback(() => {
    scanner.skipBackSide();
    setShowReviewModal(true);
  }, [scanner]);

  const handleSaveToCollection = async (input: NewDocumentRecordInput) => {
    try {
      setShowReviewModal(false);
      await addRecord(input);
      const newTotal = records.length + 1;
      const sideLabel = input.backImageUri ? 'Front & Back' : 'Front Only';

      Alert.alert(
        'Saved to Collection',
        `Record #${newTotal} (${input.documentTypeLabel} • ${sideLabel}) saved. Total records: ${newTotal}.`,
        [
          {
            text: 'Scan Next Document',
            onPress: handleReset,
          },
          {
            text: 'View Collection',
            onPress: () => {
              handleReset();
              setShowCollectionScreen(true);
            },
          },
        ]
      );
    } catch (err: any) {
      Alert.alert(
        'Save Error',
        err?.message || 'Failed to save record to collection.'
      );
    }
  };

  if (showCollectionScreen) {
    return (
      <>
        <CollectionScreen
          records={records}
          onScanNext={() => {
            setShowCollectionScreen(false);
            handleReset();
          }}
          onExportExcel={handleExportCollection}
          onUpdateRecord={(id, updates) => updateRecord(id, updates)}
          onDeleteRecord={(id) => deleteRecord(id)}
          onClearCollection={clearCollection}
          onBack={() => setShowCollectionScreen(false)}
        />
        <WorkbookStatusModal
          visible={showWorkbookModal}
          result={workbookResult}
          error={workbookError}
          onClose={() => setShowWorkbookModal(false)}
        />
      </>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <AutomaticScanner
        controller={scanner}
        onOpenCollection={
          !showReviewModal ? () => setShowCollectionScreen(true) : undefined
        }
        collectionCount={records.length}
        onCancel={
          scanner.state.activeSide === 'back' ? handleCancelBackScan : undefined
        }
      />

      <ReviewDocumentModal
        visible={showReviewModal}
        frontImageUri={frontImage}
        backImageUri={backImage}
        detectionResult={detectionResult}
        initialFields={extractedFields}
        frontRawText={frontRawText}
        backRawText={backRawText}
        nextIndex={records.length + 1}
        onSaveToCollection={handleSaveToCollection}
        onScanBackSide={handleStartOptionalBackScan}
        onDiscard={handleReset}
      />

      <WorkbookStatusModal
        visible={showWorkbookModal}
        result={workbookResult}
        error={workbookError}
        onClose={() => setShowWorkbookModal(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
});
