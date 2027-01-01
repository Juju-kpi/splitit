// backend/src/routes/ocr.ts
import { Router, Response } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db';
import { AuthRequest } from '../middleware/auth';
import { processReceiptImage } from '../services/ocr';
import { detectImageType, uploadReceiptImage } from '../services/storage';
import { runTrainingPipeline, rollbackToPreviousVersion } from '../services/trainingPipeline';
import { hashToken } from '../services/tokens';
import { promoteModel } from '../services/modelGovernance';

const router = Router();

// Routes d'administration, appelees par la CI de reentrainement : elles
// portent leur propre garde `x-admin-key` et n'ont pas de jeton utilisateur.
// Montees a part dans index.ts, AVANT `authenticate` — derriere, le
// middleware JWT les rejetait en 401 avant que requireAdmin ne s'execute.
export const adminRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// Garde des operations d'entrainement : renseigner ADMIN_API_KEY cote serveur,
// puis l'envoyer en `x-admin-key`.
//
// Les deux refus sont distingues a dessein. Un seul code pour « cle absente du
// serveur » et « cle qui ne correspond pas » obligeait a deviner de quel cote
// chercher — la CI voyait 403 dans les deux cas. Desormais le journal le dit.
function requireAdmin(req: AuthRequest, res: Response): boolean {
  const key = process.env.ADMIN_API_KEY;
  if (!key) {
    res.status(503).json({
      error: 'Admin routes disabled: ADMIN_API_KEY is not set on this server',
    });
    return false;
  }
  if (req.headers['x-admin-key'] !== key) {
    res.status(403).json({
      error: 'Invalid admin key: the x-admin-key header does not match ADMIN_API_KEY',
    });
    return false;
  }
  return true;
}

// Un scan coute un appel payant et jusqu'a 8 s de calcul : limite par compte.
const scanLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 20,
  keyGenerator: req => (req as AuthRequest).userId!,
  message: { error: 'Too many scans, please try again in a few minutes' },
});

// POST /api/ocr/scan — upload receipt image, returns parsed items
router.post('/scan', scanLimiter, upload.single('receipt'), async (req: AuthRequest, res: Response) => {
  if (!req.file) return res.status(400).json({ error: 'No image provided' });
  const imageType = detectImageType(req.file.buffer);
  if (!imageType) return res.status(415).json({ error: 'Unsupported image format (JPEG, PNG or WebP only)' });

  try {
    const result = await processReceiptImage(req.file.buffer, imageType);

    // Upload image to Supabase Storage for later reference
    let imageUrl: string | undefined;
    try {
      imageUrl = await uploadReceiptImage(req.file.buffer, imageType, req.userId!);
    } catch (e) {
      console.warn('[OCR] Storage upload failed, continuing without:', e);
    }

    res.json({ data: { ...result, imageUrl } });
  } catch (e) {
    console.error('[OCR] Scan failed:', e);
    res.status(500).json({ error: 'OCR processing failed' });
  }
});

// POST /api/ocr/correction — save a user correction for training
router.post('/correction', async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    receiptId: z.string().optional(),
    ocrRaw: z.string().max(300),
    ocrPriceRaw: z.string().max(50),
    correctedName: z.string().max(200),
    correctedPrice: z.number(),
    confidence: z.number().min(0).max(1),
    vendorHint: z.string().max(120).optional(),
    appVersion: z.string().max(40).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  // Only store if something actually changed (no point training on already-correct items)
  const nameChanged = parsed.data.ocrRaw !== parsed.data.correctedName;
  const priceChanged = parsed.data.ocrPriceRaw !== String(parsed.data.correctedPrice);
  if (!nameChanged && !priceChanged) {
    return res.json({ data: { saved: false, reason: 'no_change' } });
  }

  const correction = await prisma.ocrCorrection.create({
    // deviceId porte l'empreinte du compte, jamais une valeur envoyee par le client.
    data: { ...parsed.data, deviceId: hashToken(`ocr:${req.userId}`) } as any,
  });

  // Return updated stats for UI feedback
  const totalCorrections = await prisma.ocrCorrection.count();
  const untrained = await prisma.ocrCorrection.count({ where: { trained: false } });

  res.json({ data: { saved: true, id: correction.id, totalCorrections, untrainedCount: untrained } });
});

// GET /api/ocr/stats — real training stats (from the active ruleset)
router.get('/stats', async (_req: AuthRequest, res: Response) => {
  const totalCorrections = await prisma.ocrCorrection.count();
  const trainedCorrections = await prisma.ocrCorrection.count({ where: { trained: true } });
  const activeRun = await prisma.ocrTrainingRun.findFirst({ where: { active: true }, orderBy: { version: 'desc' } });
  const lastRun = await prisma.ocrTrainingRun.findFirst({ orderBy: { exportedAt: 'desc' } });

  res.json({
    data: {
      totalCorrections,
      trainedCorrections,
      untrainedCount: totalCorrections - trainedCorrections,
      // Real measured holdout accuracy of the live artifact (null until first promotion).
      activeVersion: activeRun?.version ?? null,
      activeKind: activeRun?.kind ?? null,          // "model" | "rules"
      modelRepo: activeRun?.modelRepo ?? null,
      modelRevision: activeRun?.modelRevision ?? null,
      ruleCount: activeRun?.ruleCount ?? 0,
      nameAccuracy: activeRun?.precisionName ?? null,
      priceAccuracy: activeRun?.precisionPrice ?? null,
      lastTrainingRun: lastRun?.exportedAt ?? null,
      lastRunStatus: lastRun?.status ?? null,
    },
  });
});

// POST /api/ocr/train — trigger the pipeline on demand (admin only)
adminRouter.post('/train', async (req: AuthRequest, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const force = req.query.force === 'true' || req.body?.force === true;
  try {
    const result = await runTrainingPipeline({ trigger: 'api', force });
    res.json({ data: result });
  } catch (e) {
    console.error('[OCR] Manual training failed:', e);
    res.status(500).json({ error: 'Training failed' });
  }
});

// POST /api/ocr/rollback — activate the previous promoted version (admin only)
adminRouter.post('/rollback', async (req: AuthRequest, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const result = await rollbackToPreviousVersion();
  if (!result.ok) return res.status(409).json({ error: 'No previous version to roll back to' });
  res.json({ data: result });
});

// GET /api/ocr/export — JSONL of all corrections for the offline trainer (admin only)
adminRouter.get('/export', async (req: AuthRequest, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const rows = await prisma.ocrCorrection.findMany({
    orderBy: { createdAt: 'asc' },
    select: { id: true, ocrRaw: true, ocrPriceRaw: true, correctedName: true, correctedPrice: true, vendorHint: true, createdAt: true },
  });
  res.type('application/x-ndjson');
  res.send(rows.map(r => JSON.stringify(r)).join('\n'));
});

// POST /api/ocr/promote-model — CI hook: register a fine-tuned model and
// activate it iff it does not regress name accuracy (admin only).
// Body: { modelRepo, modelRevision, precisionName, precisionPrice?, correctionCount?, metrics? }
adminRouter.post('/promote-model', async (req: AuthRequest, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const { modelRepo, modelRevision, precisionName } = req.body ?? {};
  if (!modelRepo || !modelRevision || typeof precisionName !== 'number') {
    return res.status(400).json({ error: 'modelRepo, modelRevision and precisionName are required' });
  }
  try {
    const result = await promoteModel({
      modelRepo,
      modelRevision,
      precisionName,
      precisionPrice: req.body.precisionPrice,
      correctionCount: req.body.correctionCount,
      metrics: req.body.metrics,
    });
    res.json({ data: result });
  } catch (e) {
    console.error('[OCR] promote-model failed:', e);
    res.status(500).json({ error: 'Promotion failed' });
  }
});

export default router;