import { SupportedDocumentType } from '../../document-detection/model/types';

/**
 * Standard relationships for school parent/guardian visits.
 */
export type VisitorRelationship =
  | 'Father'
  | 'Mother'
  | 'Guardian'
  | 'Other';

/**
 * Persisted Visitor Pass record data model.
 * Completely decoupled from DocumentRecord to ensure original identity records remain untouched.
 */
export interface VisitorPassData {
  id: string; // Internal unique identifier
  passNumber: string; // Unique human-readable pass number: VIS-YYYY-XXXX
  sourceDocumentId: string; // ID of the DocumentRecord from which it was generated

  // Editable visitor details (the person visiting may differ from the document holder)
  visitorName: string;
  relationship: VisitorRelationship | string;
  contactNumber: string;
  purposeOfVisit: string;
  visitDate: string; // e.g. "2026-11-26" or "26-11-2026"

  // Extracted identity document details
  documentHolderName: string;
  documentType: SupportedDocumentType;
  documentTypeLabel: string;
  documentNumber: string;
  nationality: string;
  dateOfBirth: string;

  // Metadata
  createdAt: string; // ISO 8601 timestamp
  pdfUri?: string; // Local cached file URI if generated
}

/**
 * Input required to create a new Visitor Pass.
 */
export interface CreateVisitorPassInput {
  sourceDocumentId: string;
  visitorName: string;
  relationship: VisitorRelationship | string;
  contactNumber: string;
  purposeOfVisit: string;
  visitDate: string;

  // Document details prefilled from DocumentRecord
  documentHolderName: string;
  documentType: SupportedDocumentType;
  documentTypeLabel: string;
  documentNumber: string;
  nationality: string;
  dateOfBirth: string;
}

/**
 * Result returned after generating and writing a PDF file.
 */
export interface GeneratedPdfResult {
  filePath: string;
  fileName: string;
  sizeBytes: number;
  passNumber: string;
}
