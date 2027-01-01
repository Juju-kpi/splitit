// backend/src/services/notifications.ts
// Service unifié d'envoi de push notifications.
//
// Le champ User.pushToken contient soit :
//   - un token Expo mobile : "ExponentPushToken[xxxxxxxxxxxx]"
//   - un abonnement Web Push stringifié en JSON : '{"endpoint":"...","keys":{...}}'
//
// Avant ce fix, TOUT était envoyé à l'API Expo (exp.host), ce qui ne fonctionne
// que pour les tokens mobiles. Les abonnements web étaient silencieusement
// rejetés par Expo (format invalide) → aucune notif web n'était jamais reçue.
//
// Ce service détecte le type de token et route vers le bon transport.

import { prisma } from '../db';

import webpush from 'web-push';

const VAPID_PUBLIC_KEY = (process.env.VAPID_PUBLIC_KEY || '').trim();
const VAPID_PRIVATE_KEY = (process.env.VAPID_PRIVATE_KEY || '').trim();
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:contact@splitit.app';

let webPushConfigured = false;
if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  webPushConfigured = true;
} else {
  console.warn('[Push] VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY manquants — web push désactivé');
}

export type PushPayload = {
  title: string;
  body: string;
  data?: Record<string, any>;
};

export function isExpoToken(token: string): boolean {
  return token.startsWith('ExponentPushToken[') || token.startsWith('ExpoPushToken[');
}

function isWebSubscription(token: string): boolean {
  return token.trim().startsWith('{');
}

// Le serveur envoie une requete a l'adresse de l'abonnement : on n'accepte que
// les services de notification des navigateurs, sinon un compte pourrait lui
// faire appeler n'importe quelle adresse.
const PUSH_HOSTS = [
  'fcm.googleapis.com', 'android.googleapis.com', 'jmt17.google.com',
  'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com',
];

export function isTrustedWebSubscription(raw: string): boolean {
  try {
    const url = new URL(JSON.parse(raw).endpoint);
    return url.protocol === 'https:' && url.port === ''
      && PUSH_HOSTS.some(h => url.hostname === h || url.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

// Sépare une liste mixte mobile+web en deux files (basé sur le format du
// token, indépendant de la colonne d'origine — robuste même si d'anciennes
// données mal classées traînent encore en base).

// ── Envoi vers les tokens mobiles (Expo) ────────────────────────────────────
async function sendExpoPush(tokens: string[], payload: PushPayload): Promise<void> {
  if (tokens.length === 0) return;

  const messages = tokens.map(token => ({
    to: token,
    title: payload.title,
    body: payload.body,
    data: payload.data || {},
  }));

  try {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages),
    });

    const json: any = await res.json().catch(() => null);

    if (!res.ok) {
      console.error('[Push][Expo] HTTP error', res.status, json);
      return;
    }

    // Expo renvoie un "ticket" par message, avec status 'ok' ou 'error'.
    // On logge les erreurs individuelles (ex: DeviceNotRegistered, projet FCM
    // mal configuré, credentials FCM manquants, etc.) au lieu de les ignorer.
    const tickets: any[] = json?.data || [];
    tickets.forEach((ticket, i) => {
      if (ticket.status === 'error') {
        console.error(
          `[Push][Expo] Échec pour le token ${tokens[i]?.slice(0, 25)}… :`,
          ticket.message,
          ticket.details
        );
      }
    });
  } catch (e) {
    console.error('[Push][Expo] fetch failed:', e);
  }
}

// ── Envoi vers les abonnements web (VAPID) ──────────────────────────────────
async function sendWebPush(subscriptionsJson: string[], payload: PushPayload): Promise<void> {
  if (!webPushConfigured || subscriptionsJson.length === 0) return;

  await Promise.all(
    subscriptionsJson.map(async raw => {
      try {
        const subscription = JSON.parse(raw);
        await webpush.sendNotification(
          subscription,
          JSON.stringify({ title: payload.title, body: payload.body, data: payload.data || {} })
        );
      } catch (e: any) {
        // 410 / 404 = abonnement expiré ou révoqué par le navigateur.
        // 401 / 403 = mismatch entre la clé VAPID publique utilisée côté client
        // au moment du subscribe et la clé privée utilisée côté serveur pour signer.
        console.error(
          '[Push][Web] Échec d\'envoi:',
          e?.statusCode || e?.message || e,
          e?.body ? `body: ${e.body}` : ''
        );
        if (e?.statusCode === 404 || e?.statusCode === 410) {
          // Abonnement mort : on le retire en base pour qu'il ne soit plus
          // jamais réutilisé tel quel (que ce soit dans pushToken ou
          // webPushToken, selon où l'ancienne valeur traînait).
          try {
            await prisma.user.updateMany({
              where: { OR: [{ pushToken: raw }, { webPushToken: raw }] },
              data: { pushToken: null, webPushToken: null },
            });
          } catch (cleanupErr) {
            console.error('[Push][Web] Échec nettoyage token expiré:', cleanupErr);
          }
        }
      }
    })
  );
}

// ── Point d'entrée unique ────────────────────────────────────────────────────
// Prend une liste de pushToken bruts (mélange mobile + web) et route chacun
// vers le bon transport.
export async function sendPushNotification(tokens: string[], payload: PushPayload): Promise<void> {
  const expoTokens: string[] = [];
  const webSubscriptions: string[] = [];

  for (const token of tokens) {
    if (!token) continue;
    if (isExpoToken(token)) {
      expoTokens.push(token);
    } else if (isWebSubscription(token) && isTrustedWebSubscription(token)) {
      webSubscriptions.push(token);
    } else {
      console.warn('[Push] Token de format inconnu ignoré:', token.slice(0, 30));
    }
  }

  await Promise.all([
    sendExpoPush(expoTokens, payload),
    sendWebPush(webSubscriptions, payload),
  ]);
}