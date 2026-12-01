import QRCode from 'qrcode';
import { VisitorPassData } from '../model/types';

/**
 * Standardized JSON structure encoded into the QR code on the back of the Visitor Pass.
 * Contains all 10 required visitor and verified identity fields.
 */
export interface VisitorPassQrPayload {
  passNumber: string;
  visitorName: string;
  relationship: string;
  documentType: string;
  documentNumber: string;
  nationality: string;
  dateOfBirth: string;
  contactNumber: string;
  purposeOfVisit: string;
  visitDate: string;
}

export class QrCodeService {
  /**
   * Generates the structured object payload for the QR code.
   */
  public static generateVisitorPassQrPayload(
    pass: VisitorPassData
  ): VisitorPassQrPayload {
    return {
      passNumber: pass.passNumber || '—',
      visitorName: pass.visitorName || '—',
      relationship: pass.relationship || 'Visitor',
      documentType: pass.documentTypeLabel || pass.documentType || '—',
      documentNumber: pass.documentNumber || '—',
      nationality: pass.nationality || '—',
      dateOfBirth: pass.dateOfBirth || '—',
      contactNumber: pass.contactNumber || '—',
      purposeOfVisit: pass.purposeOfVisit || 'School Visit',
      visitDate: pass.visitDate || '—',
    };
  }

  /**
   * Serializes the QR payload into a compact JSON string.
   */
  public static generateVisitorPassQrJson(pass: VisitorPassData): string {
    const payload = this.generateVisitorPassQrPayload(pass);
    return JSON.stringify(payload);
  }

  /**
   * Generates the QR code module matrix completely offline in pure JavaScript.
   * Uses Error Correction Level 'M' (~15% recovery) for optimal balance of density and scanning reliability.
   */
  public static getQrMatrix(text: string): {
    size: number;
    get: (row: number, col: number) => boolean;
  } {
    const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    return {
      size,
      get: (row: number, col: number) => !!qr.modules.get(row, col),
    };
  }

  /**
   * Generates a standard 1-bit monochrome BMP Data URI (data:image/bmp;base64,...) in pure JS.
   * Completely self-contained: requires NO HTML canvas, DOM, or native dependencies.
   * High-contrast, sharp, and natively supported by React Native <Image />.
   *
   * @param text Encoded string (JSON payload)
   * @param margin Quiet zone modules around the QR code (standard is at least 2-4)
   */
  public static generateQrBmpDataUri(text: string, margin = 2): string {
    const matrix = this.getQrMatrix(text);
    const size = matrix.size;
    const fullSize = size + margin * 2;
    // Each row in BMP must be padded to a multiple of 4 bytes (32 bits)
    const rowBytes = Math.ceil(fullSize / 32) * 4;
    const pixelArraySize = rowBytes * fullSize;
    const fileSize = 62 + pixelArraySize; // 14 (BMP header) + 40 (DIB header) + 8 (Palette) = 62 bytes

    // Allocate binary buffer
    const bytes = new Uint8Array(fileSize);
    const view = new DataView(bytes.buffer);

    // 1. BMP File Header (14 bytes)
    bytes[0] = 0x42; // 'B'
    bytes[1] = 0x4d; // 'M'
    view.setUint32(2, fileSize, true); // Total file size
    view.setUint32(6, 0, true); // Reserved
    view.setUint32(10, 62, true); // Offset to pixel array

    // 2. DIB Header (BITMAPINFOHEADER - 40 bytes)
    view.setUint32(14, 40, true); // Header size
    view.setInt32(18, fullSize, true); // Width
    view.setInt32(22, fullSize, true); // Height (positive = bottom-to-top)
    view.setUint16(26, 1, true); // Color planes
    view.setUint16(28, 1, true); // Bits per pixel (1-bit monochrome)
    view.setUint32(30, 0, true); // Compression (BI_RGB = uncompressed)
    view.setUint32(34, pixelArraySize, true); // Image data size
    view.setInt32(38, 2835, true); // Horizontal resolution (~72 DPI)
    view.setInt32(42, 2835, true); // Vertical resolution
    view.setUint32(46, 2, true); // Number of colors in palette
    view.setUint32(50, 2, true); // Important colors

    // 3. Color Palette (8 bytes: 2 colors x 4 bytes [B, G, R, Reserved])
    // Color 0 = Black (0x00, 0x00, 0x00)
    bytes[54] = 0x00;
    bytes[55] = 0x00;
    bytes[56] = 0x00;
    bytes[57] = 0x00;
    // Color 1 = White (0xFF, 0xFF, 0xFF)
    bytes[58] = 0xff;
    bytes[59] = 0xff;
    bytes[60] = 0xff;
    bytes[61] = 0x00;

    // 4. Pixel Data (bottom-to-top rows)
    for (let y = 0; y < fullSize; y++) {
      // In bottom-up BMP, y=0 is the bottom row of the image
      const qrRow = fullSize - 1 - y - margin;
      const rowOffset = 62 + y * rowBytes;

      for (let x = 0; x < fullSize; x++) {
        const qrCol = x - margin;
        const isBlack =
          qrRow >= 0 && qrRow < size && qrCol >= 0 && qrCol < size
            ? matrix.get(qrRow, qrCol)
            : false;

        // Color index: 0 for black, 1 for white
        const colorIndex = isBlack ? 0 : 1;
        if (colorIndex === 1) {
          const byteIndex = rowOffset + Math.floor(x / 8);
          const bitIndex = 7 - (x % 8);
          bytes[byteIndex] |= 1 << bitIndex;
        }
      }
    }

    return 'data:image/bmp;base64,' + this.uint8ArrayToBase64(bytes);
  }

  /**
   * Generates pure PDF vector drawing commands for the QR code.
   * Combines consecutive horizontal modules into single rectangles for compact PDF streams and ultra-crisp printing.
   *
   * @param text Encoded string (JSON payload)
   * @param x Bottom-left X coordinate in points
   * @param y Bottom-left Y coordinate in points
   * @param targetSize Total width & height in points
   * @param margin Quiet zone modules around the QR matrix
   */
  public static generateQrVectorPdfStream(
    text: string,
    x: number,
    y: number,
    targetSize: number,
    margin = 2
  ): string {
    const matrix = this.getQrMatrix(text);
    const size = matrix.size;
    const fullSize = size + margin * 2;
    const moduleSize = targetSize / fullSize;

    const commands: string[] = [];

    // Pure black fill for QR modules
    commands.push('q');
    commands.push('0.0 0.0 0.0 rg');

    for (let r = 0; r < size; r++) {
      // PDF Y-axis starts from bottom (0,0) and goes upwards
      // In QR matrix, row 0 is the top row, so in PDF it has the highest Y coordinate
      const moduleY = y + (fullSize - 1 - (r + margin)) * moduleSize;

      let c = 0;
      while (c < size) {
        if (matrix.get(r, c)) {
          const startCol = c;
          while (c < size && matrix.get(r, c)) {
            c++;
          }
          const runLength = c - startCol;
          const moduleX = x + (startCol + margin) * moduleSize;
          const rectWidth = runLength * moduleSize;
          const rectHeight = moduleSize;

          commands.push(
            `${moduleX.toFixed(2)} ${moduleY.toFixed(2)} ${rectWidth.toFixed(2)} ${rectHeight.toFixed(2)} re f`
          );
        } else {
          c++;
        }
      }
    }

    commands.push('Q');
    return commands.join('\n');
  }

  /**
   * Fast, reliable Base64 string encoding for standard JavaScript environments.
   */
  private static uint8ArrayToBase64(bytes: Uint8Array): string {
    const chars =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let output = '';
    const len = bytes.length;

    for (let i = 0; i < len; i += 3) {
      const b0 = bytes[i];
      const b1 = i + 1 < len ? bytes[i + 1] : 0;
      const b2 = i + 2 < len ? bytes[i + 2] : 0;

      output += chars.charAt(b0 >> 2);
      output += chars.charAt(((b0 & 3) << 4) | (b1 >> 4));
      output += i + 1 < len ? chars.charAt(((b1 & 15) << 2) | (b2 >> 6)) : '=';
      output += i + 2 < len ? chars.charAt(b2 & 63) : '=';
    }

    return output;
  }
}
