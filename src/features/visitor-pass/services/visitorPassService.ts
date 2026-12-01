import * as FileSystem from 'expo-file-system/legacy';
import {
  CreateVisitorPassInput,
  VisitorPassData,
} from '../model/types';

/**
 * Service for managing, persisting, and generating unique Visitor Passes.
 * Keeps visitor pass records completely separate from the original scanned documents.
 */
export class VisitorPassService {
  private static readonly STORAGE_FILE_NAME = 'visitor_passes_data.json';
  private static cachedPasses: VisitorPassData[] | null = null;

  /**
   * Resolves the persistent file path for visitor passes in the document directory.
   */
  private static getFilePath(): string {
    const docDir = FileSystem.documentDirectory;
    if (!docDir) {
      throw new Error('Device document directory is unavailable.');
    }
    const cleanDir = docDir.endsWith('/') ? docDir : `${docDir}/`;
    return `${cleanDir}${this.STORAGE_FILE_NAME}`;
  }

  /**
   * Loads all saved visitor passes from local disk storage.
   */
  public static async getPasses(): Promise<VisitorPassData[]> {
    if (this.cachedPasses !== null) {
      return [...this.cachedPasses];
    }

    try {
      const filePath = this.getFilePath();
      const info = await FileSystem.getInfoAsync(filePath);

      if (!info.exists) {
        this.cachedPasses = [];
        return [];
      }

      const content = await FileSystem.readAsStringAsync(filePath, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      if (!content || content.trim().length === 0) {
        this.cachedPasses = [];
        return [];
      }

      const parsed = JSON.parse(content);
      const passes: VisitorPassData[] = Array.isArray(parsed)
        ? parsed
        : parsed.passes || [];

      this.cachedPasses = passes;
      return [...passes];
    } catch (err) {
      console.warn('Failed to load visitor passes from storage, returning empty:', err);
      this.cachedPasses = [];
      return [];
    }
  }

  /**
   * Saves visitor passes to local disk storage.
   */
  public static async savePasses(passes: VisitorPassData[]): Promise<void> {
    this.cachedPasses = [...passes];

    try {
      const filePath = this.getFilePath();
      await FileSystem.writeAsStringAsync(
        filePath,
        JSON.stringify(passes, null, 2),
        { encoding: FileSystem.EncodingType.UTF8 }
      );
    } catch (err) {
      console.error('Failed to save visitor passes to disk:', err);
      throw new Error('Unable to persist visitor passes locally.');
    }
  }

  /**
   * Generates a guaranteed unique pass number for the current year.
   * Format: VIS-YYYY-XXXX (e.g. VIS-2026-0001).
   *
   * Scans all existing passes to find the highest sequence number in the current year,
   * ensuring no accidental duplicates even across restarts or app updates.
   */
  public static async generateUniquePassNumber(): Promise<string> {
    const currentYear = new Date().getFullYear();
    const prefix = `VIS-${currentYear}-`;

    const allPasses = await this.getPasses();

    let maxSeq = 0;
    for (const pass of allPasses) {
      if (pass.passNumber && pass.passNumber.startsWith(prefix)) {
        const seqPart = pass.passNumber.slice(prefix.length);
        const parsed = parseInt(seqPart, 10);
        if (!isNaN(parsed) && parsed > maxSeq) {
          maxSeq = parsed;
        }
      }
    }

    const nextSeq = maxSeq + 1;
    const formattedSeq = String(nextSeq).padStart(4, '0');
    return `${prefix}${formattedSeq}`;
  }

  /**
   * Creates and persists a new Visitor Pass record.
   */
  public static async createPass(
    input: CreateVisitorPassInput
  ): Promise<VisitorPassData> {
    // Generate unique pass number
    const passNumber = await this.generateUniquePassNumber();
    const id = `vp_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const createdAt = new Date().toISOString();

    const newPass: VisitorPassData = {
      ...input,
      id,
      passNumber,
      createdAt,
    };

    const currentPasses = await this.getPasses();
    const updatedPasses = [newPass, ...currentPasses]; // Newest first
    await this.savePasses(updatedPasses);

    return newPass;
  }

  /**
   * Updates an existing Visitor Pass (e.g. attaching generated pdfUri).
   */
  public static async updatePass(
    id: string,
    updates: Partial<Omit<VisitorPassData, 'id' | 'passNumber' | 'createdAt'>>
  ): Promise<VisitorPassData> {
    const passes = await this.getPasses();
    const index = passes.findIndex((p) => p.id === id);

    if (index === -1) {
      throw new Error(`Visitor Pass not found with ID: ${id}`);
    }

    const updatedPass: VisitorPassData = {
      ...passes[index],
      ...updates,
    };

    passes[index] = updatedPass;
    await this.savePasses(passes);
    return updatedPass;
  }

  /**
   * Finds a visitor pass by its unique ID.
   */
  public static async getPassById(id: string): Promise<VisitorPassData | null> {
    const passes = await this.getPasses();
    return passes.find((p) => p.id === id) || null;
  }

  /**
   * Finds all visitor passes generated from a specific source document record.
   */
  public static async getPassesBySourceDocumentId(
    docId: string
  ): Promise<VisitorPassData[]> {
    const passes = await this.getPasses();
    return passes.filter((p) => p.sourceDocumentId === docId);
  }

  /**
   * Deletes a visitor pass by ID.
   */
  public static async deletePass(id: string): Promise<void> {
    const passes = await this.getPasses();
    const filtered = passes.filter((p) => p.id !== id);
    await this.savePasses(filtered);
  }

  /**
   * Clears in-memory cache (primarily for test resets).
   */
  public static clearCache(): void {
    this.cachedPasses = null;
  }
}
