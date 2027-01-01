// backend/src/routes/auth.ts
// Changements vs original :
//   - DELETE /api/auth/account — supprime le compte après vérification du mot de passe.
//     Anonymise les GroupMember (userId=null) pour préserver l'historique partagé.
//     Supprime refreshTokens puis le User.
// Tout le reste est identique à l'original.

import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from '../db';
import { sendEmail, activeTransport } from '../services/mail';
import { authenticate, AuthRequest } from '../middleware/auth';
import { hashToken } from '../services/tokens';
import { deleteUserReceipts } from '../services/storage';

const router = Router();

const COLORS = ['#4F46E5','#065F46','#92400E','#831843','#1E40AF','#7C2D12','#134E4A'];
function randomColor() { return COLORS[Math.floor(Math.random() * COLORS.length)]; }

function signAccess(userId: string) {
  return jwt.sign({ sub: userId }, process.env.JWT_SECRET!, { expiresIn: '15m' });
}
function signRefresh(userId: string) {
  // jti : deux jetons emis dans la meme seconde doivent rester distincts.
  return jwt.sign({ sub: userId }, process.env.JWT_REFRESH_SECRET!, { expiresIn: '30d', jwtid: crypto.randomUUID() });
}

async function createSession(userId: string) {
  const refreshToken = signRefresh(userId);
  await prisma.refreshToken.create({
    data: { token: hashToken(refreshToken), userId, expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
  });
  return { accessToken: signAccess(userId), refreshToken };
}

// Les comptes crees avant la mise en minuscules peuvent contenir des
// majuscules : correspondance exacte d'abord, puis sans tenir compte de la casse.
async function findUserByEmail(email: string) {
  return (await prisma.user.findUnique({ where: { email } }))
    ?? (await prisma.user.findFirst({ where: { email: { equals: email.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } } }));
}

// POST /api/auth/register
router.post('/register', async (req: Request, res: Response) => {
  const schema = z.object({
    email: z.string().email().transform(e => e.toLowerCase()),
    username: z.string().min(2).max(30).regex(/^[a-zA-Z0-9_]+$/),
    password: z.string().min(8),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const { email, username, password } = parsed.data;
  const sameEmail = await findUserByEmail(email);
  const existing = sameEmail ?? await prisma.user.findUnique({ where: { username } });
  if (existing) {
    const field = sameEmail ? 'email' : 'username';
    return res.status(409).json({ error: `This ${field} is already taken` });
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: { email, username, passwordHash, avatarColor: randomColor() },
    select: { id: true, email: true, username: true, avatarColor: true, createdAt: true },
  });

  const { accessToken, refreshToken } = await createSession(user.id);

  res.status(201).json({ data: { accessToken, refreshToken, user } });
});

// POST /api/auth/login
router.post('/login', async (req: Request, res: Response) => {
  const schema = z.object({ email: z.string().email(), password: z.string() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input' });

  const { email, password } = parsed.data;
  const user = await findUserByEmail(email);
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const { accessToken, refreshToken } = await createSession(user.id);

  const { passwordHash: _, resetToken: _r, resetTokenExpiry: _e, supabaseId: _s, ...safeUser } = user;
  res.json({ data: { accessToken, refreshToken, user: safeUser } });
});

// POST /api/auth/refresh
router.post('/refresh', async (req: Request, res: Response) => {
  const { refreshToken } = req.body;
  if (typeof refreshToken !== 'string' || !refreshToken) return res.status(400).json({ error: 'Missing refresh token' });

  let payload: { sub: string };
  try {
    payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET!) as { sub: string };
  } catch {
    return res.status(401).json({ error: 'Invalid refresh token' });
  }

  const stored = await prisma.refreshToken.findFirst({
    // La forme en clair couvre les sessions ouvertes avant le hachage ;
    // elles disparaissent d'elles-memes en 30 jours.
    where: { token: { in: [hashToken(refreshToken), refreshToken] }, userId: payload.sub, expiresAt: { gt: new Date() } },
  });
  if (!stored) return res.status(401).json({ error: 'Refresh token revoked' });

  // deleteMany : deux appels simultanes ne peuvent pas consommer le meme jeton.
  const consumed = await prisma.refreshToken.deleteMany({ where: { id: stored.id } });
  if (consumed.count === 0) return res.status(401).json({ error: 'Refresh token revoked' });

  res.json({ data: await createSession(payload.sub) });
});

// POST /api/auth/logout
router.post('/logout', authenticate, async (req: AuthRequest, res: Response) => {
  const { refreshToken } = req.body;
  if (typeof refreshToken === 'string' && refreshToken) {
    await prisma.refreshToken.deleteMany({
      where: { token: { in: [hashToken(refreshToken), refreshToken] }, userId: req.userId },
    });
  }
  res.json({ data: { ok: true } });
});

// GET /api/auth/me
router.get('/me', authenticate, async (req: AuthRequest, res: Response) => {
  const user = await prisma.user.findUnique({
    where: { id: req.userId },
    select: {
      id: true, email: true, username: true, avatarColor: true,
      pushToken: true, webPushToken: true, notifExpense: true, notifReminder: true,
      preferredLanguage: true, preferredCurrency: true, createdAt: true,
    },
  });
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ data: user });
});

// POST /api/auth/forgot-password
router.post('/forgot-password', async (req: Request, res: Response) => {
  const schema = z.object({ email: z.string().email() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Email invalide' });

  const { email } = parsed.data;
  const user = await findUserByEmail(email);

  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    const expiry = new Date(Date.now() + 60 * 60 * 1000);
    await prisma.user.update({ where: { id: user.id }, data: { resetToken: hashToken(token), resetTokenExpiry: expiry } });

    const resetBase = process.env.APP_RESET_BASE_URL || 'splitit://forgot-password';
    const resetUrl = `${resetBase}?token=${token}`;
    // On journalise la base seule, jamais le jeton : de quoi verifier la
    // configuration sans exposer un identifiant valable une heure.
    console.log(`[Auth] Lien de reinitialisation genere sur ${resetBase}`);
    if (!resetBase.startsWith('https://')) {
      console.warn('[Auth] APP_RESET_BASE_URL n est pas une URL https : le lien '
        + 'ne s ouvrira pas depuis un ordinateur ni depuis un telephone sans l app.');
    }

    if (activeTransport()) {
      try {
        await sendEmail({
          to: user.email,
          subject: 'Réinitialisation de ton mot de passe Scan2Split',
          html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;background:#0B0C0F;color:#F4F5F7;border-radius:12px"><h2 style="margin-top:0;color:#A899FF">Mot de passe oublié ?</h2><p>Clique sur le lien ci-dessous, valable <strong>1 heure</strong>.</p><a href="${resetUrl}" style="display:inline-block;margin:20px 0;padding:14px 28px;background:#7C6EFA;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">Réinitialiser mon mot de passe</a><p style="color:#79808F;font-size:12px">Lien direct : ${resetUrl}</p></div>`,
        });
      } catch (e) {
        // On ne revele jamais au client si l'adresse existe : on journalise
        // et on repond ok quoi qu'il arrive.
        console.error('[Auth] Envoi du mail de reinitialisation impossible :', e);
      }
    } else {
      // Jamais le lien lui-meme : il vaut un mot de passe pendant une heure.
      console.error('[Auth] Aucun transport email configure : lien de reinitialisation non envoye');
    }
  }

  res.json({ data: { ok: true } });
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req: Request, res: Response) => {
  const schema = z.object({ token: z.string().min(1), password: z.string().min(8) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });

  const user = await prisma.user.findFirst({
    where: { resetToken: hashToken(parsed.data.token), resetTokenExpiry: { gt: new Date() } },
  });
  if (!user) return res.status(400).json({ error: 'Lien invalide ou expiré. Refais une demande.' });

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash, resetToken: null, resetTokenExpiry: null } });
  await prisma.refreshToken.deleteMany({ where: { userId: user.id } });

  res.json({ data: { ok: true } });
});

// ─── NOUVEAU : DELETE /api/auth/account ──────────────────────────────────
// Supprime le compte après vérification du mot de passe.
// Stratégie : anonymise les GroupMember (userId=null) pour garder l'historique
// des dépenses visible pour les co-membres, puis supprime le User.
router.delete('/account', authenticate, async (req: AuthRequest, res: Response) => {
  const schema = z.object({ password: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Mot de passe requis' });

  const user = await prisma.user.findUnique({ where: { id: req.userId } });
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable' });

  const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
  if (!ok) return res.status(401).json({ error: 'Mot de passe incorrect' });

  // 0. Effacer ses photos de tickets, et les adresses qui y menent. Un
  //    stockage en panne ne doit pas empecher de supprimer un compte : on
  //    journalise l'identifiant pour finir a la main.
  try {
    await deleteUserReceipts(user.id);
  } catch (e) {
    console.error(`[Auth] photos non effacees pour ${user.id} :`, e);
  }
  await prisma.expense.updateMany({
    where: { receiptImageUrl: { contains: `/receipts/receipts/${user.id}/` } },
    data: { receiptImageUrl: null },
  });

  // Ses corrections de tickets, reconnues a l'empreinte du compte.
  await prisma.ocrCorrection.deleteMany({ where: { deviceId: hashToken(`ocr:${user.id}`) } });

  // 1. Détacher les GroupMember du user sans les supprimer
  //    → les dépenses passées restent lisibles pour les co-membres
  await prisma.groupMember.updateMany({
    where: { userId: user.id },
    data: { userId: null },
  });

  // 2. Révoquer toutes les sessions
  await prisma.refreshToken.deleteMany({ where: { userId: user.id } });

  // 3. Supprimer le compte
  await prisma.user.delete({ where: { id: user.id } });

  console.log(`[Auth] Account deleted: ${user.id}`);
  res.json({ data: { ok: true } });
});

export default router;