import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { GeneratedPdfResult, VisitorPassData } from '../model/types';
import { QrCodeService } from './qrCodeService';

/**
 * Service for generating, saving, and sharing professional Visitor Pass PDF documents completely offline.
 * Produces standard ISO-compliant PDF 1.4 documents without requiring any external native libraries or internet access.
 */
export class VisitorPassPdfService {
  public static readonly PDF_MIME_TYPE = 'application/pdf';
  public static readonly PDF_UTI = 'com.adobe.pdf';

  /**
   * Generates a genuine, standard PDF 1.4 document for the given visitor pass,
   * writes it to local device storage, and returns the file metadata.
   */
  public static async generateAndSavePdf(
    pass: VisitorPassData
  ): Promise<GeneratedPdfResult> {
    const binaryString = this.buildPdfDocument(pass);
    const base64Data = this.stringToBase64(binaryString);

    const docDir = FileSystem.documentDirectory;
    if (!docDir) {
      throw new Error('Device document directory is unavailable.');
    }
    const cleanDir = docDir.endsWith('/') ? docDir : `${docDir}/`;
    const cleanPassNo = pass.passNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `Visitor_Pass_${cleanPassNo}.pdf`;
    const filePath = `${cleanDir}${fileName}`;

    await FileSystem.writeAsStringAsync(filePath, base64Data, {
      encoding: FileSystem.EncodingType.Base64,
    });

    const fileInfo = await FileSystem.getInfoAsync(filePath);
    const sizeBytes = fileInfo.exists && typeof fileInfo.size === 'number' ? fileInfo.size : binaryString.length;

    return {
      filePath,
      fileName,
      sizeBytes,
      passNumber: pass.passNumber,
    };
  }

  /**
   * Shares the generated PDF file using the device's native sharing sheet.
   */
  public static async sharePdf(filePath: string): Promise<void> {
    const isAvailable = await Sharing.isAvailableAsync();
    if (!isAvailable) {
      throw new Error('Native file sharing is not supported on this device.');
    }

    const info = await FileSystem.getInfoAsync(filePath);
    if (!info.exists) {
      throw new Error(`PDF file does not exist at path: ${filePath}`);
    }

    await Sharing.shareAsync(filePath, {
      mimeType: this.PDF_MIME_TYPE,
      dialogTitle: 'Share Visitor Pass PDF',
      UTI: this.PDF_UTI,
    });
  }

  /**
   * Constructs the raw PDF 1.4 binary content with vector styling, typography, and card borders.
   * Produces a 2-page document: Page 1 = Front Side, Page 2 = Back Side (with Vector QR Code).
   * Standard A4 page size: 595.28 x 841.89 points.
   */
  public static buildPdfDocument(pass: VisitorPassData): string {
    const pageWidth = 595.28;
    const pageHeight = 841.89;

    // Stream commands for Page 1 (Front Side) and Page 2 (Back Side)
    const streamFront = this.generateFrontContentStream(pass, pageWidth, pageHeight);
    const streamBack = this.generateBackContentStream(pass, pageWidth, pageHeight);

    // PDF Object graph (2 pages)
    const objects: string[] = [];

    // Object 1: Catalog
    objects[1] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj`;

    // Object 2: Pages container (2 pages)
    objects[2] = `2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj`;

    // Object 3: Page 1 (Front Side)
    objects[3] = `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth.toFixed(2)} ${pageHeight.toFixed(2)}] /Resources 5 0 R /Contents 6 0 R >>\nendobj`;

    // Object 4: Page 2 (Back Side - QR Code)
    objects[4] = `4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth.toFixed(2)} ${pageHeight.toFixed(2)}] /Resources 5 0 R /Contents 7 0 R >>\nendobj`;

    // Object 5: Resources (Standard Helvetica and Helvetica-Bold)
    objects[5] = `5 0 obj\n<< /Font << /F1 8 0 R /F2 9 0 R >> /ProcSet [/PDF /Text /ImageB /ImageC /ImageI] >>\nendobj`;

    // Object 6: Content Stream - Front Side
    objects[6] = `6 0 obj\n<< /Length ${streamFront.length} >>\nstream\n${streamFront}\nendstream\nendobj`;

    // Object 7: Content Stream - Back Side (with Vector QR Code)
    objects[7] = `7 0 obj\n<< /Length ${streamBack.length} >>\nstream\n${streamBack}\nendstream\nendobj`;

    // Object 8: Standard Helvetica (F1)
    objects[8] = `8 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj`;

    // Object 9: Standard Helvetica-Bold (F2)
    objects[9] = `9 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj`;

    // Assemble PDF with exact cross-reference table (Objects 1 through 9)
    let pdf = `%PDF-1.4\n%\xE2\xE3\xCF\xD3\n`;
    const offsets: number[] = [0];

    for (let i = 1; i <= 9; i++) {
      offsets[i] = pdf.length;
      pdf += `${objects[i]}\n`;
    }

    const xrefOffset = pdf.length;
    pdf += `xref\n0 10\n0000000000 65535 f \n`;

    for (let i = 1; i <= 9; i++) {
      const off = String(offsets[i]).padStart(10, '0');
      pdf += `${off} 00000 n \n`;
    }

    pdf += `trailer\n<< /Size 10 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

    return pdf;
  }

  /**
   * Helper to escape PDF string literals for WinAnsi.
   */
  private static escapePdf(text?: string): string {
    if (!text) return '';
    return text
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)')
      .replace(/[^\x20-\x7E]/g, ' '); // Clean non-ASCII for WinAnsi
  }

  /**
   * Generates the PDF stream instructions for the visitor pass FRONT SIDE layout.
   */
  private static generateFrontContentStream(
    pass: VisitorPassData,
    pageWidth: number,
    pageHeight: number
  ): string {
    const lines: string[] = [];

    // Helper to escape PDF string literals
    const esc = (text?: string): string => {
      if (!text) return '';
      return text
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)')
        .replace(/[^\x20-\x7E]/g, ' '); // Clean non-ASCII for WinAnsi
    };

    // Card dimensions (Top half of A4 page)
    const cardMargin = 40;
    const cardWidth = pageWidth - cardMargin * 2; // 515.28
    const cardHeight = 490;
    const cardX = cardMargin;
    const cardY = pageHeight - cardMargin - cardHeight; // 841.89 - 40 - 490 = 311.89

    // 1. Outer Card Background (White) with subtle border
    lines.push(`q`);
    lines.push(`0.98 0.98 0.99 rg`); // Card bg
    lines.push(`${cardX} ${cardY} ${cardWidth} ${cardHeight} re f`);
    lines.push(`0.80 0.83 0.88 RG`); // Card border color
    lines.push(`1.5 w`);
    lines.push(`${cardX} ${cardY} ${cardWidth} ${cardHeight} re S`);
    lines.push(`Q`);

    // 2. Header Banner (Deep Navy #1E293B)
    const headerHeight = 70;
    const headerY = cardY + cardHeight - headerHeight;
    lines.push(`q`);
    lines.push(`0.10 0.16 0.28 rg`); // Navy #1A2942
    lines.push(`${cardX} ${headerY} ${cardWidth} ${headerHeight} re f`);

    // Gold decorative accent bar under header
    lines.push(`0.85 0.65 0.13 rg`); // Gold accent
    lines.push(`${cardX} ${headerY - 3} ${cardWidth} 3 re f`);
    lines.push(`Q`);

    // Header Text
    lines.push(`BT`);
    lines.push(`/F2 20 Tf`); // Bold 20pt
    lines.push(`1 1 1 rg`); // White text
    lines.push(`${cardX + 24} ${headerY + 40} Td`);
    lines.push(`(VISITOR PASS) Tj`);
    lines.push(`ET`);

    lines.push(`BT`);
    lines.push(`/F1 9 Tf`); // Regular 9pt
    lines.push(`0.82 0.86 0.92 rg`); // Soft white/gray
    lines.push(`${cardX + 25} ${headerY + 22} Td`);
    lines.push(`(SCHOOL PARENT & GUARDIAN OFFICIAL ENTRY PASS) Tj`);
    lines.push(`ET`);

    // Pass Number Badge in Header (Right side)
    const badgeWidth = 145;
    const badgeHeight = 32;
    const badgeX = cardX + cardWidth - badgeWidth - 20;
    const badgeY = headerY + 19;
    lines.push(`q`);
    lines.push(`0.15 0.23 0.38 rg`);
    lines.push(`${badgeX} ${badgeY} ${badgeWidth} ${badgeHeight} re f`);
    lines.push(`0.85 0.65 0.13 RG`);
    lines.push(`1 w`);
    lines.push(`${badgeX} ${badgeY} ${badgeWidth} ${badgeHeight} re S`);
    lines.push(`Q`);

    lines.push(`BT`);
    lines.push(`/F2 8 Tf`);
    lines.push(`0.90 0.75 0.20 rg`);
    lines.push(`${badgeX + 12} ${badgeY + 18} Td`);
    lines.push(`(PASS NUMBER) Tj`);
    lines.push(`ET`);

    lines.push(`BT`);
    lines.push(`/F2 11 Tf`);
    lines.push(`1 1 1 rg`);
    lines.push(`${badgeX + 12} ${badgeY + 6} Td`);
    lines.push(`(${esc(pass.passNumber)}) Tj`);
    lines.push(`ET`);

    // 3. Visitor Name Spotlight Section
    const nameSectionY = headerY - 50;
    lines.push(`BT`);
    lines.push(`/F1 9 Tf`);
    lines.push(`0.40 0.45 0.53 rg`); // Slate gray
    lines.push(`${cardX + 24} ${nameSectionY + 20} Td`);
    lines.push(`(VISITOR FULL NAME) Tj`);
    lines.push(`ET`);

    lines.push(`BT`);
    lines.push(`/F2 16 Tf`);
    lines.push(`0.08 0.12 0.20 rg`); // Dark ink
    lines.push(`${cardX + 24} ${nameSectionY} Td`);
    lines.push(`(${esc(pass.visitorName || 'Unnamed Visitor')}) Tj`);
    lines.push(`ET`);

    // Thin separator line
    lines.push(`q`);
    lines.push(`0.88 0.90 0.94 RG`);
    lines.push(`0.8 w`);
    lines.push(`${cardX + 24} ${nameSectionY - 12} m ${cardX + cardWidth - 24} ${nameSectionY - 12} l S`);
    lines.push(`Q`);

    // 4. Two-Column Information Layout
    const colLeftX = cardX + 24;
    const colRightX = cardX + 265;
    let fieldY = nameSectionY - 36;
    const fieldSpacing = 32;

    // Helper for rendering key-value row
    const renderField = (x: number, y: number, label: string, value: string, isMono = false) => {
      lines.push(`BT`);
      lines.push(`/F1 8 Tf`);
      lines.push(`0.45 0.50 0.58 rg`);
      lines.push(`${x} ${y + 11} Td`);
      lines.push(`(${esc(label.toUpperCase())}) Tj`);
      lines.push(`ET`);

      lines.push(`BT`);
      lines.push(`/${isMono ? 'F2' : 'F2'} 10 Tf`);
      lines.push(`0.12 0.16 0.24 rg`);
      lines.push(`${x} ${y} Td`);
      lines.push(`(${esc(value || 'None')}) Tj`);
      lines.push(`ET`);
    };

    // Row 1
    renderField(colLeftX, fieldY, 'Relationship', pass.relationship || 'Visitor');
    renderField(colRightX, fieldY, 'Document Type', pass.documentTypeLabel || pass.documentType);

    // Row 2
    fieldY -= fieldSpacing;
    renderField(colLeftX, fieldY, 'Contact Number', pass.contactNumber || '—');
    renderField(colRightX, fieldY, 'Document Number', pass.documentNumber || '—', true);

    // Row 3
    fieldY -= fieldSpacing;
    renderField(colLeftX, fieldY, 'Visit Date', pass.visitDate || '—');
    renderField(colRightX, fieldY, 'Nationality', pass.nationality || '—');

    // Row 4
    fieldY -= fieldSpacing;
    renderField(colLeftX, fieldY, 'Purpose of Visit', pass.purposeOfVisit || 'School Visit');
    renderField(colRightX, fieldY, 'Date of Birth', pass.dateOfBirth || '—');

    // 5. Security & Instructions Box
    const noticeBoxY = fieldY - 58;
    const noticeBoxHeight = 38;
    const noticeBoxWidth = cardWidth - 48;
    lines.push(`q`);
    lines.push(`0.94 0.96 0.98 rg`); // Very light blue-gray
    lines.push(`${cardX + 24} ${noticeBoxY} ${noticeBoxWidth} ${noticeBoxHeight} re f`);
    lines.push(`0.82 0.86 0.92 RG`);
    lines.push(`0.6 w`);
    lines.push(`${cardX + 24} ${noticeBoxY} ${noticeBoxWidth} ${noticeBoxHeight} re S`);
    lines.push(`Q`);

    lines.push(`BT`);
    lines.push(`/F2 7.5 Tf`);
    lines.push(`0.15 0.25 0.40 rg`);
    lines.push(`${cardX + 34} ${noticeBoxY + 23} Td`);
    lines.push(`(SECURITY NOTICE & CAMPUS GUIDELINES:) Tj`);
    lines.push(`ET`);

    lines.push(`BT`);
    lines.push(`/F1 7.5 Tf`);
    lines.push(`0.30 0.35 0.42 rg`);
    lines.push(`${cardX + 34} ${noticeBoxY + 10} Td`);
    lines.push(`(This pass must be presented upon request. Valid only for authorized campus zones on the date specified.) Tj`);
    lines.push(`ET`);

    // 6. Signature & Authorization Block
    const sigY = noticeBoxY - 45;
    const sigLineWidth = 180;

    // Visitor Signature line
    lines.push(`q`);
    lines.push(`0.65 0.70 0.78 RG`);
    lines.push(`0.8 w`);
    lines.push(`${colLeftX} ${sigY + 12} m ${colLeftX + sigLineWidth} ${sigY + 12} l S`);
    lines.push(`Q`);

    lines.push(`BT`);
    lines.push(`/F1 8 Tf`);
    lines.push(`0.40 0.45 0.55 rg`);
    lines.push(`${colLeftX} ${sigY} Td`);
    lines.push(`(Visitor's Signature) Tj`);
    lines.push(`ET`);

    // Security Officer Signature line
    lines.push(`q`);
    lines.push(`0.65 0.70 0.78 RG`);
    lines.push(`0.8 w`);
    lines.push(`${colRightX} ${sigY + 12} m ${colRightX + sigLineWidth} ${sigY + 12} l S`);
    lines.push(`Q`);

    lines.push(`BT`);
    lines.push(`/F1 8 Tf`);
    lines.push(`0.40 0.45 0.55 rg`);
    lines.push(`${colRightX} ${sigY} Td`);
    lines.push(`(Authorized Security Officer) Tj`);
    lines.push(`ET`);

    // 7. Cut / Fold Dotted Guideline below the card for printing on A4 paper
    const cutLineY = cardY - 25;
    lines.push(`q`);
    lines.push(`[3 3] 0 d`); // Dotted dash pattern
    lines.push(`0.70 0.75 0.80 RG`);
    lines.push(`0.8 w`);
    lines.push(`${cardMargin} ${cutLineY} m ${pageWidth - cardMargin} ${cutLineY} l S`);
    lines.push(`Q`);

    lines.push(`BT`);
    lines.push(`/F1 7 Tf`);
    lines.push(`0.55 0.60 0.68 rg`);
    lines.push(`${cardMargin + 140} ${cutLineY - 11} Td`);
    lines.push(`(--- Cut or fold along this line for badge lanyard insertion ---) Tj`);
    lines.push(`ET`);

    return lines.join('\n');
  }

  /**
   * Generates the PDF stream instructions for the visitor pass BACK SIDE (Reverse) layout.
   * Prominently displays the vector QR code with the instruction: "Scan to View Visitor Details".
   */
  private static generateBackContentStream(
    pass: VisitorPassData,
    pageWidth: number,
    pageHeight: number
  ): string {
    const lines: string[] = [];
    const esc = (text?: string): string => this.escapePdf(text);

    // Card dimensions (Matching Front Side on A4 page)
    const cardMargin = 40;
    const cardWidth = pageWidth - cardMargin * 2; // 515.28
    const cardHeight = 490;
    const cardX = cardMargin;
    const cardY = pageHeight - cardMargin - cardHeight; // 311.89

    // 1. Outer Card Background (White) with subtle border
    lines.push(`q`);
    lines.push(`0.98 0.98 0.99 rg`);
    lines.push(`${cardX} ${cardY} ${cardWidth} ${cardHeight} re f`);
    lines.push(`0.80 0.83 0.88 RG`);
    lines.push(`1.5 w`);
    lines.push(`${cardX} ${cardY} ${cardWidth} ${cardHeight} re S`);
    lines.push(`Q`);

    // 2. Header Banner (Deep Navy #1A2942)
    const headerHeight = 70;
    const headerY = cardY + cardHeight - headerHeight;
    lines.push(`q`);
    lines.push(`0.10 0.16 0.28 rg`);
    lines.push(`${cardX} ${headerY} ${cardWidth} ${headerHeight} re f`);

    // Gold decorative accent bar under header
    lines.push(`0.85 0.65 0.13 rg`);
    lines.push(`${cardX} ${headerY - 3} ${cardWidth} 3 re f`);
    lines.push(`Q`);

    // Header Text
    lines.push(`BT`);
    lines.push(`/F2 20 Tf`);
    lines.push(`1 1 1 rg`);
    lines.push(`${cardX + 24} ${headerY + 40} Td`);
    lines.push(`(VISITOR PASS) Tj`);
    lines.push(`ET`);

    lines.push(`BT`);
    lines.push(`/F1 9 Tf`);
    lines.push(`0.82 0.86 0.92 rg`);
    lines.push(`${cardX + 25} ${headerY + 22} Td`);
    lines.push(`(OFFICIAL VERIFICATION & ACCESS CONTROL - BACK SIDE) Tj`);
    lines.push(`ET`);

    // Pass Number Badge in Header (Right side)
    const badgeWidth = 145;
    const badgeHeight = 32;
    const badgeX = cardX + cardWidth - badgeWidth - 20;
    const badgeY = headerY + 19;
    lines.push(`q`);
    lines.push(`0.15 0.23 0.38 rg`);
    lines.push(`${badgeX} ${badgeY} ${badgeWidth} ${badgeHeight} re f`);
    lines.push(`0.85 0.65 0.13 RG`);
    lines.push(`1 w`);
    lines.push(`${badgeX} ${badgeY} ${badgeWidth} ${badgeHeight} re S`);
    lines.push(`Q`);

    lines.push(`BT`);
    lines.push(`/F2 8 Tf`);
    lines.push(`0.90 0.75 0.20 rg`);
    lines.push(`${badgeX + 12} ${badgeY + 18} Td`);
    lines.push(`(PASS NUMBER) Tj`);
    lines.push(`ET`);

    lines.push(`BT`);
    lines.push(`/F2 11 Tf`);
    lines.push(`1 1 1 rg`);
    lines.push(`${badgeX + 12} ${badgeY + 6} Td`);
    lines.push(`(${esc(pass.passNumber)}) Tj`);
    lines.push(`ET`);

    // 3. Instruction Header: "Scan to View Visitor Details"
    const instructionY = headerY - 30;
    lines.push(`BT`);
    lines.push(`/F2 13 Tf`);
    lines.push(`0.10 0.20 0.40 rg`);
    lines.push(`${cardX + 24} ${instructionY} Td`);
    lines.push(`(Scan to View Visitor Details) Tj`);
    lines.push(`ET`);

    lines.push(`BT`);
    lines.push(`/F1 8.5 Tf`);
    lines.push(`0.40 0.45 0.53 rg`);
    lines.push(`${cardX + 24} ${instructionY - 14} Td`);
    lines.push(`(Present this QR code to school security personnel upon campus entry and exit) Tj`);
    lines.push(`ET`);

    // 4. Centered White QR Box & Vector QR Code
    const qrBoxSize = 220;
    const qrBoxX = cardX + (cardWidth - qrBoxSize) / 2; // ~187.64
    const qrBoxY = cardY + 115;

    // White box for QR code with clean subtle border
    lines.push(`q`);
    lines.push(`1 1 1 rg`);
    lines.push(`${qrBoxX} ${qrBoxY} ${qrBoxSize} ${qrBoxSize} re f`);
    lines.push(`0.80 0.84 0.90 RG`);
    lines.push(`1 w`);
    lines.push(`${qrBoxX} ${qrBoxY} ${qrBoxSize} ${qrBoxSize} re S`);
    lines.push(`Q`);

    // Generate vector QR code
    const qrJson = QrCodeService.generateVisitorPassQrJson(pass);
    const qrPadding = 12;
    const qrRenderSize = qrBoxSize - qrPadding * 2; // 196 pt
    const qrRenderX = qrBoxX + qrPadding;
    const qrRenderY = qrBoxY + qrPadding;

    const qrVectorStream = QrCodeService.generateQrVectorPdfStream(
      qrJson,
      qrRenderX,
      qrRenderY,
      qrRenderSize,
      2
    );
    lines.push(qrVectorStream);

    // 5. Visitor Summary Line below QR Box
    const summaryY = qrBoxY - 24;
    lines.push(`BT`);
    lines.push(`/F2 9.5 Tf`);
    lines.push(`0.08 0.12 0.20 rg`);
    lines.push(`${cardX + 24} ${summaryY} Td`);
    lines.push(`(VISITOR: ${esc(pass.visitorName)}) Tj`);
    lines.push(`ET`);

    lines.push(`BT`);
    lines.push(`/F1 8.5 Tf`);
    lines.push(`0.35 0.40 0.50 rg`);
    lines.push(`${cardX + 24} ${summaryY - 14} Td`);
    lines.push(`(DOCUMENT: ${esc(pass.documentTypeLabel)} - ${esc(pass.documentNumber)}   |   VISIT DATE: ${esc(pass.visitDate)}) Tj`);
    lines.push(`ET`);

    // 6. Security Notice Box
    const noticeBoxY = cardY + 20;
    const noticeBoxHeight = 36;
    const noticeBoxWidth = cardWidth - 48;
    lines.push(`q`);
    lines.push(`0.94 0.96 0.98 rg`);
    lines.push(`${cardX + 24} ${noticeBoxY} ${noticeBoxWidth} ${noticeBoxHeight} re f`);
    lines.push(`0.82 0.86 0.92 RG`);
    lines.push(`0.6 w`);
    lines.push(`${cardX + 24} ${noticeBoxY} ${noticeBoxWidth} ${noticeBoxHeight} re S`);
    lines.push(`Q`);

    lines.push(`BT`);
    lines.push(`/F2 7.5 Tf`);
    lines.push(`0.15 0.25 0.40 rg`);
    lines.push(`${cardX + 34} ${noticeBoxY + 21} Td`);
    lines.push(`(SECURITY & VERIFICATION NOTICE:) Tj`);
    lines.push(`ET`);

    lines.push(`BT`);
    lines.push(`/F1 7.5 Tf`);
    lines.push(`0.30 0.35 0.42 rg`);
    lines.push(`${cardX + 34} ${noticeBoxY + 9} Td`);
    lines.push(`(This QR code encodes verified identity & visit authorization data. Must be scanned by authorized school security.) Tj`);
    lines.push(`ET`);

    // 7. Cut / Fold Dotted Guideline below card
    const cutLineY = cardY - 25;
    lines.push(`q`);
    lines.push(`[3 3] 0 d`);
    lines.push(`0.70 0.75 0.80 RG`);
    lines.push(`0.8 w`);
    lines.push(`${cardMargin} ${cutLineY} m ${pageWidth - cardMargin} ${cutLineY} l S`);
    lines.push(`Q`);

    lines.push(`BT`);
    lines.push(`/F1 7 Tf`);
    lines.push(`0.55 0.60 0.68 rg`);
    lines.push(`${cardMargin + 140} ${cutLineY - 11} Td`);
    lines.push(`(--- Cut or fold along this line for badge lanyard insertion ---) Tj`);
    lines.push(`ET`);

    return lines.join('\n');
  }

  /**
   * Fast, reliable Base64 string encoding for standard JavaScript environments.
   */
  private static stringToBase64(binaryStr: string): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let output = '';
    const len = binaryStr.length;

    for (let i = 0; i < len; i += 3) {
      const b0 = binaryStr.charCodeAt(i) & 0xff;
      const b1 = i + 1 < len ? binaryStr.charCodeAt(i + 1) & 0xff : 0;
      const b2 = i + 2 < len ? binaryStr.charCodeAt(i + 2) & 0xff : 0;

      output += chars.charAt(b0 >> 2);
      output += chars.charAt(((b0 & 3) << 4) | (b1 >> 4));
      output += i + 1 < len ? chars.charAt(((b1 & 15) << 2) | (b2 >> 6)) : '=';
      output += i + 2 < len ? chars.charAt(b2 & 63) : '=';
    }

    return output;
  }
}
