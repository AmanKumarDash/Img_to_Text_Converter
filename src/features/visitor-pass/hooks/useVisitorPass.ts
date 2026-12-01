import { useCallback, useEffect, useState } from 'react';
import {
  CreateVisitorPassInput,
  GeneratedPdfResult,
  VisitorPassData,
} from '../model/types';
import { VisitorPassPdfService } from '../services/visitorPassPdfService';
import { VisitorPassService } from '../services/visitorPassService';

export function useVisitorPass() {
  const [passes, setPasses] = useState<VisitorPassData[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadPasses = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await VisitorPassService.getPasses();
      setPasses(data);
    } catch (err: any) {
      console.error('Error loading visitor passes:', err);
      setError(err?.message || 'Failed to load visitor passes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPasses();
  }, [loadPasses]);

  const generatePass = useCallback(
    async (input: CreateVisitorPassInput): Promise<VisitorPassData> => {
      try {
        setError(null);
        const newPass = await VisitorPassService.createPass(input);
        setPasses((prev) => [newPass, ...prev]);
        return newPass;
      } catch (err: any) {
        console.error('Error generating visitor pass:', err);
        setError(err?.message || 'Failed to generate visitor pass.');
        throw err;
      }
    },
    []
  );

  const exportPdf = useCallback(
    async (pass: VisitorPassData): Promise<GeneratedPdfResult> => {
      try {
        setError(null);
        const result = await VisitorPassPdfService.generateAndSavePdf(pass);
        // Save cached pdfUri to the pass record
        await VisitorPassService.updatePass(pass.id, { pdfUri: result.filePath });
        setPasses((prev) =>
          prev.map((p) => (p.id === pass.id ? { ...p, pdfUri: result.filePath } : p))
        );
        return result;
      } catch (err: any) {
        console.error('Error generating PDF for visitor pass:', err);
        setError(err?.message || 'Failed to export visitor pass PDF.');
        throw err;
      }
    },
    []
  );

  const sharePdf = useCallback(async (pass: VisitorPassData): Promise<void> => {
    try {
      setError(null);
      let filePath = pass.pdfUri;
      if (!filePath) {
        const generated = await VisitorPassPdfService.generateAndSavePdf(pass);
        filePath = generated.filePath;
        await VisitorPassService.updatePass(pass.id, { pdfUri: filePath });
      }
      await VisitorPassPdfService.sharePdf(filePath);
    } catch (err: any) {
      console.error('Error sharing visitor pass PDF:', err);
      setError(err?.message || 'Failed to share visitor pass PDF.');
      throw err;
    }
  }, []);

  const deletePass = useCallback(async (id: string): Promise<void> => {
    try {
      setError(null);
      await VisitorPassService.deletePass(id);
      setPasses((prev) => prev.filter((p) => p.id !== id));
    } catch (err: any) {
      console.error('Error deleting visitor pass:', err);
      setError(err?.message || 'Failed to delete visitor pass.');
      throw err;
    }
  }, []);

  return {
    passes,
    loading,
    error,
    refreshPasses: loadPasses,
    generatePass,
    exportPdf,
    sharePdf,
    deletePass,
  };
}
