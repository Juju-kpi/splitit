// backend/src/services/storage.ts
//
// Photos de tickets. En base on garde une adresse canonique (forme
// « public »), jamais affichee telle quelle : a la lecture on la remplace par
// un lien signe temporaire. Le bucket peut ainsi etre prive.
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';

const BUCKET = 'receipts';
const SIGNED_URL_TTL_S = 60 * 60;

let client: SupabaseClient | undefined;
function getSupabase(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) throw new Error('Supabase not configured');
  return (client ??= createClient(url, key));
}

export type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';

/** Type reel d'apres les premiers octets : celui annonce par le client ne prouve rien. */
export function detectImageType(buffer: Buffer): ImageType | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Chemin du fichier si l'adresse designe une photo de NOTRE stockage, sinon null. */
export function receiptKeyFromUrl(value: string | null | undefined): string | null {
  const base = process.env.SUPABASE_URL;
  if (!value || !base) return null;
  try {
    const url = new URL(value);
    if (url.origin !== new URL(base).origin) return null;
    const match = url.pathname.match(
      /^\/storage\/v1\/object\/(?:public|sign)\/receipts\/(receipts\/[A-Za-z0-9_-]+\/[A-Za-z0-9-]+\.(?:jpg|png|webp))$/
    );
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

/** Forme a enregistrer, seulement si la photo a ete envoyee par cet utilisateur. */
export function canonicalReceiptUrl(value: string | undefined, userId: string): string | undefined {
  const key = receiptKeyFromUrl(value);
  if (!key || !key.startsWith(`receipts/${userId}/`)) return undefined;
  return `${new URL(process.env.SUPABASE_URL!).origin}/storage/v1/object/public/${BUCKET}/${key}`;
}

/** Lien temporaire a envoyer au client. */
export async function signReceiptUrl(value: string | null): Promise<string | null> {
  const key = receiptKeyFromUrl(value);
  if (!key) return null;
  try {
    const { data, error } = await getSupabase().storage.from(BUCKET).createSignedUrl(key, SIGNED_URL_TTL_S);
    if (error) throw error;
    return data.signedUrl;
  } catch (e) {
    console.error('[Storage] lien signe impossible :', e);
    return value;
  }
}

export async function uploadReceiptImage(
  buffer: Buffer,
  mimeType: ImageType,
  userId: string
): Promise<string> {
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[mimeType];
  const key = `receipts/${userId}/${randomUUID()}.${ext}`;
  const bucket = getSupabase().storage.from(BUCKET);

  const { error } = await bucket.upload(key, buffer, { contentType: mimeType, upsert: false });
  if (error) throw error;

  const { data, error: signError } = await bucket.createSignedUrl(key, SIGNED_URL_TTL_S);
  if (signError) throw signError;
  return data.signedUrl;
}

/** Efface la photo d'une depense supprimee. N'echoue jamais. */
export async function deleteReceiptImage(value: string | null): Promise<void> {
  const key = receiptKeyFromUrl(value);
  if (!key) return;
  try {
    const { error } = await getSupabase().storage.from(BUCKET).remove([key]);
    if (error) throw error;
  } catch (e) {
    console.error('[Storage] suppression de la photo impossible :', e);
  }
}

/** Efface toutes les photos envoyees par un compte. Leve une erreur si une partie resiste. */
export async function deleteUserReceipts(userId: string): Promise<void> {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) return;
  const bucket = getSupabase().storage.from(BUCKET);
  const folder = `receipts/${userId}`;
  for (let page = 0; page < 100; page++) {
    const { data, error } = await bucket.list(folder, { limit: 100 });
    if (error) throw error;
    if (!data || data.length === 0) return;
    const { data: removed, error: removeError } = await bucket.remove(data.map(f => `${folder}/${f.name}`));
    if (removeError) throw removeError;
    if (!removed || removed.length === 0) throw new Error('aucune photo effacee');
  }
}
