import type {
  DocumentDetectionResult,
  ExtractedDocumentFields,
} from '../../document-detection/model/types';

/**
 * Counts OCR-extracted identity fields (excluding nationality which extractors
 * may pre-populate as a document-type default such as 'Omani' or 'Indian').
 */
export function countExtractedIdentityFields(
  fields: ExtractedDocumentFields | null
): number {
  if (!fields) return 0;
  const candidates = [
    fields.fullName,
    fields.documentNumber,
    fields.dateOfBirth,
    fields.expiryDate,
    fields.issueDate,
    fields.gender,
    fields.address,
  ];
  return candidates.filter((v) => Boolean(v && v.trim().length > 0)).length;
}

/**
 * Progressively merges newly recognized live-frame fields into accumulated fields.
 * Keeps existing non-empty values when a later frame misses a line, and upgrades
 * values when a sharper frame extracts fuller text.
 */
export function mergeProgressiveFields(
  previous: ExtractedDocumentFields | null,
  incoming: ExtractedDocumentFields
): ExtractedDocumentFields {
  if (!previous) {
    return { ...incoming };
  }

  const pickBetterText = (a: string, b: string): string => {
    const cleanA = (a || '').trim();
    const cleanB = (b || '').trim();
    if (!cleanA) return cleanB;
    if (!cleanB) return cleanA;
    return cleanB.length > cleanA.length ? cleanB : cleanA;
  };

  const pickBetterDate = (a: string, b: string): string => {
    const cleanA = (a || '').trim();
    const cleanB = (b || '').trim();
    if (!cleanA) return cleanB;
    if (!cleanB) return cleanA;
    // Prefer canonical DD-MM-YYYY (10 chars) over partial date strings
    if (cleanB.length === 10 && cleanA.length !== 10) return cleanB;
    return cleanA;
  };

  return {
    fullName: pickBetterText(previous.fullName, incoming.fullName),
    documentNumber: pickBetterText(previous.documentNumber, incoming.documentNumber),
    dateOfBirth: pickBetterDate(previous.dateOfBirth, incoming.dateOfBirth),
    nationality: previous.nationality || incoming.nationality || '',
    issueDate: pickBetterDate(previous.issueDate, incoming.issueDate),
    expiryDate: pickBetterDate(previous.expiryDate, incoming.expiryDate),
    gender: previous.gender || incoming.gender || '',
    address: pickBetterText(previous.address, incoming.address),
  };
}

/**
 * Determines whether accumulated front-side extraction is sufficient to
 * automatically open the Review & Edit screen.
 */
export function hasSufficientFrontInformation(
  detection: DocumentDetectionResult | null,
  fields: ExtractedDocumentFields | null,
  rawText: string,
  attemptCount: number
): boolean {
  if (!fields) return false;

  const hasDocNum = fields.documentNumber.trim().length >= 5;
  const hasName = fields.fullName.trim().length >= 3;
  const hasDob = fields.dateOfBirth.trim().length >= 6;
  const hasExpiry = fields.expiryDate.trim().length >= 6;
  const coreCount = countExtractedIdentityFields(fields);

  // Immediately open when document number + another key field are extracted
  if (hasDocNum && (hasName || hasDob || hasExpiry)) {
    return true;
  }

  // Or when 3+ core identity fields are populated cleanly
  if (coreCount >= 3) {
    return true;
  }

  // Or classified document with at least 2 core identity fields
  if (detection && detection.documentType !== 'UNKNOWN' && coreCount >= 2) {
    return true;
  }

  // Fallback after multiple live OCR attempts so partial cards still advance cleanly
  if (attemptCount >= 3 && (coreCount >= 1 || rawText.trim().length >= 25)) {
    return true;
  }

  return false;
}

/**
 * Checks whether back-side OCR text is essentially identical to front-side OCR text
 * (e.g., user has not flipped the card yet).
 */
export function isDuplicateOcrText(frontText: string, backText: string): boolean {
  const cleanFront = frontText.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
  const cleanBack = backText.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
  if (!cleanFront || !cleanBack) return false;

  const frontTokens = Array.from(
    new Set(cleanFront.split(/\s+/).filter((t) => t.length >= 3))
  );
  const backTokens = Array.from(
    new Set(cleanBack.split(/\s+/).filter((t) => t.length >= 3))
  );

  if (frontTokens.length < 3 || backTokens.length < 3) {
    return cleanFront === cleanBack;
  }

  const frontSet = new Set(frontTokens);
  let overlap = 0;
  for (const tok of backTokens) {
    if (frontSet.has(tok)) overlap++;
  }

  const ratio = overlap / Math.max(1, Math.min(frontTokens.length, backTokens.length));
  return ratio >= 0.8;
}

/**
 * Determines whether back-side live OCR extracted useful new information
 * to merge into the existing document record.
 */
export function hasSufficientBackInformation(
  frontRawText: string,
  backRawText: string,
  previousFields: ExtractedDocumentFields | null,
  mergedFields: ExtractedDocumentFields,
  attemptCount: number
): boolean {
  if (!backRawText || backRawText.trim().length < 6) {
    return false;
  }
  if (isDuplicateOcrText(frontRawText, backRawText)) {
    return false;
  }

  const prev = previousFields;
  if (prev) {
    const addedNewField =
      (!prev.address && Boolean(mergedFields.address)) ||
      (!prev.issueDate && Boolean(mergedFields.issueDate)) ||
      (!prev.expiryDate && Boolean(mergedFields.expiryDate)) ||
      (!prev.dateOfBirth && Boolean(mergedFields.dateOfBirth)) ||
      (!prev.documentNumber && Boolean(mergedFields.documentNumber)) ||
      (!prev.fullName && Boolean(mergedFields.fullName));

    if (addedNewField) {
      return true;
    }
  }

  return attemptCount >= 2 && backRawText.trim().length >= 15;
}
