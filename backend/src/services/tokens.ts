// backend/src/services/tokens.ts
import crypto from 'crypto';

/** Empreinte stockee en base a la place du jeton : une fuite de la base ne donne aucune session. */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
