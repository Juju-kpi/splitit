// backend/src/middleware/errors.ts
//
// Filet de securite : une erreur imprevue dans une route repond au client au
// lieu d'arreter le processus (donc le service de tout le monde).
import { ErrorRequestHandler } from 'express';

const PRISMA: Record<string, [number, string]> = {
  P2000: [400, 'Value too long'],
  P2002: [409, 'Already exists'],
  P2003: [400, 'Unknown reference'],
  P2025: [404, 'Not found'],
};

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  const known = typeof err?.code === 'string' ? PRISMA[err.code] : undefined;
  if (known) return res.status(known[0]).json({ error: known[1] });

  if (err?.name === 'MulterError') {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    return res.status(tooLarge ? 413 : 400).json({ error: tooLarge ? 'Image too large' : 'Invalid upload' });
  }
  // Erreurs de lecture du corps (JSON invalide, trop gros) : deja qualifiees.
  const status = Number(err?.status);
  if (status >= 400 && status < 500) return res.status(status).json({ error: 'Invalid request' });

  console.error(`[Error] ${req.method} ${req.path}`, err);
  res.status(500).json({ error: 'Internal error' });
};
