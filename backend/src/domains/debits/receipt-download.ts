import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { env } from '../../config/env';

export function receiptOrigin(req: Request): string {
  return process.env.PUBLIC_API_ORIGIN || process.env.RENDER_EXTERNAL_URL ||
    `${req.protocol}://${req.get('host')}`;
}

// Bind a link to this exact file so replacement receipts need a new export.
function signature(reference: string, file: Buffer) {
  return createHmac('sha256', process.env.RECEIPT_LINK_SECRET || env.SUPABASE_SERVICE_ROLE_KEY)
    .update(`receipt-v1:${reference}:`).update(file).digest('base64url');
}

export function receiptUrl(origin: string | undefined, reference: string, file: Buffer) {
  const base = origin || process.env.PUBLIC_API_ORIGIN || process.env.RENDER_EXTERNAL_URL || `http://localhost:${env.PORT}`;
  const url = new URL(`/api/${env.API_VERSION}/debits/receipt-image/${encodeURIComponent(reference)}`, base);
  url.searchParams.set('sig', signature(reference, file));
  return url.href;
}

export function validReceiptLink(reference: string, file: Buffer, sig: unknown) {
  if (typeof sig !== 'string' || !/^[\w-]{43}$/.test(sig)) return false;
  return timingSafeEqual(Buffer.from(sig), Buffer.from(signature(reference, file)));
}
