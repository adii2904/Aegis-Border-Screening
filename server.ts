import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { analyzeBinaryMetadata } from './src/lib/forensics.ts';
import type {
  AnalyzeScreeningRequest,
  OfficerDecision,
  ScreeningRecord,
} from './src/lib/types.ts';
import { computeRiskAssessment, validateDocumentFields } from './src/lib/validation.ts';
import { runMultimodalDocumentScreening } from './server/gemini.ts';
import { screeningStore } from './server/store.ts';

const PORT = 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/screenings', (_req, res) => {
    res.json({ screenings: screeningStore.getScreenings() });
  });

  app.patch('/api/screenings/:id/decision', (req, res) => {
    const { id } = req.params;
    const { officerDecision, officerNotes } = req.body as {
      officerDecision?: OfficerDecision;
      officerNotes?: string;
    };

    if (
      !officerDecision ||
      !['pending', 'approved', 'secondary', 'detained'].includes(officerDecision)
    ) {
      res.status(400).json({ error: 'Invalid officer decision value.' });
      return;
    }

    const updated = screeningStore.updateDecision(id, officerDecision, officerNotes ?? '');
    if (!updated) {
      res.status(404).json({ error: `Screening record '${id}' not found.` });
      return;
    }
    res.json({ screening: updated });
  });

  app.get('/api/watchlist', (_req, res) => {
    res.json({ watchlist: screeningStore.getWatchlist() });
  });

  app.post('/api/watchlist', (req, res) => {
    const { documentNumber, fullName, nationality, reason, severity, notes } = req.body ?? {};
    if (!documentNumber || !fullName) {
      res.status(400).json({ error: 'documentNumber and fullName are required.' });
      return;
    }
    const entry = screeningStore.addWatchlistEntry({
      documentNumber: String(documentNumber).trim().toUpperCase(),
      fullName: String(fullName).trim().toUpperCase(),
      nationality: String(nationality || 'UNKNOWN').trim().toUpperCase(),
      reason: reason || 'expired_blacklisted',
      severity: severity === 'critical' ? 'critical' : 'high',
      notes: String(notes || 'Added by checkpoint supervisor.'),
    });
    res.status(201).json({ entry });
  });

  app.delete('/api/watchlist/:id', (req, res) => {
    const removed = screeningStore.removeWatchlistEntry(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Watchlist entry not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/screenings/analyze', async (req, res) => {
    const startedAt = Date.now();
    try {
      const body = req.body as AnalyzeScreeningRequest;
      if (!body?.documentImageBase64 || !body?.documentMimeType) {
        res.status(400).json({ error: 'Document image payload and MIME type are required.' });
        return;
      }

      const rawBase64 = body.documentImageBase64.includes(',')
        ? body.documentImageBase64.split(',')[1]
        : body.documentImageBase64;

      const docBytes = Buffer.from(rawBase64, 'base64');
      if (docBytes.length === 0) {
        res.status(400).json({ error: 'Decoded document image is empty.' });
        return;
      }

      const sha256 = crypto.createHash('sha256').update(docBytes).digest('hex');
      const metadata = analyzeBinaryMetadata({
        bytes: new Uint8Array(docBytes),
        fileName: body.documentFileName || `${body.documentType}_scan.jpg`,
        mimeType: body.documentMimeType,
        sha256,
      });

      const portraitRawBase64 =
        body.portraitImageBase64 && body.portraitImageBase64.includes(',')
          ? body.portraitImageBase64.split(',')[1]
          : body.portraitImageBase64 || null;

      const aiResult = await runMultimodalDocumentScreening({
        documentType: body.documentType || 'passport',
        documentBase64: rawBase64,
        documentMimeType: body.documentMimeType,
        portraitBase64: portraitRawBase64,
        portraitMimeType: body.portraitMimeType || null,
        metadata,
        elaSummary: body.elaSummary ?? null,
      });

      const validation = validateDocumentFields(
        aiResult.ocr,
        aiResult.ocr.detectedCategory,
        screeningStore.getWatchlist(),
        screeningStore.getScreenings()
      );

      const tampering = {
        tamperingDetected: aiResult.tamperingDetected,
        tamperingScore: aiResult.tamperingScore,
        signals: aiResult.signals,
        metadata,
        elaSummary: body.elaSummary ?? null,
      };

      const processingTimeMs = Date.now() - startedAt;
      const assessment = computeRiskAssessment({
        validation,
        tampering,
        faceVerification: aiResult.faceVerification,
        elaSummary: body.elaSummary ?? null,
        processingTimeMs,
      });

      const record: ScreeningRecord = {
        id: `SCR-${Math.floor(10000 + Math.random() * 89999)}`,
        checkpointId: body.checkpointId || 'CP-INTL-01',
        officerName: body.officerName || 'Insp. K. Vance',
        createdAt: new Date().toISOString(),
        documentType: aiResult.ocr.detectedCategory,
        documentLabel: body.documentLabel || `${aiResult.ocr.detectedCategory.toUpperCase()} Screening`,
        documentPreviewUrl: `data:${body.documentMimeType};base64,${rawBase64}`,
        portraitPreviewUrl:
          portraitRawBase64 && body.portraitMimeType
            ? `data:${body.portraitMimeType};base64,${portraitRawBase64}`
            : null,
        ocr: aiResult.ocr,
        validation,
        tampering,
        faceVerification: aiResult.faceVerification,
        assessment,
        officerDecision: 'pending',
        officerNotes: '',
      };

      screeningStore.addScreening(record);
      res.status(200).json({ screening: record });
    } catch (err) {
      let message =
        err instanceof Error ? err.message : 'Unexpected screening analysis failure.';
      if (message.includes('UNAVAILABLE') || message.includes('503')) {
        message =
          'The AI screening service is temporarily experiencing high demand. Please retry in a few seconds.';
      } else if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        message =
          'Gemini API authentication failed. Please verify GEMINI_API_KEY in Settings > Secrets.';
      }
      const status = message.includes('GEMINI_API_KEY') || message.includes('high demand') ? 503 : 500;
      res.status(status).json({ error: message });
    }
  });

  // Ensure unknown /api/* requests never fall through to SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Ensure Express body-parser / middleware errors return JSON rather than HTML
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!req.path.startsWith('/api')) {
        next(err);
        return;
      }
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      const message =
        status === 413
          ? 'Uploaded image payload exceeds the server size limit. Please use a smaller image.'
          : err instanceof Error
            ? err.message
            : 'Unexpected API middleware error.';
      res.status(status).json({ error: message });
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api')) {
          res.status(404).json({ error: 'API endpoint not found.' });
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aegis Border Screening server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
