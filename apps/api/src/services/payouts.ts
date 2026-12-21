import crypto from 'node:crypto';
import { HttpError } from '../http';

/**
 * UPI payouts through RazorpayX (Composite Payout API). Configure:
 *   RAZORPAYX_KEY_ID, RAZORPAYX_KEY_SECRET, RAZORPAYX_ACCOUNT_NUMBER, RAZORPAYX_WEBHOOK_SECRET
 * Without these, approved cash-outs wait for an admin to pay them manually and enter the UTR.
 * Cashfree Payouts can be swapped in by implementing the same two functions.
 */

export const payoutsConfigured = () =>
  !!(process.env.RAZORPAYX_KEY_ID && process.env.RAZORPAYX_KEY_SECRET && process.env.RAZORPAYX_ACCOUNT_NUMBER);

export async function createUpiPayout(p: { redemptionId: string; userId: string; name: string; upi: string; amountPaise: number }) {
  if (!payoutsConfigured()) throw new HttpError(501, 'Payout provider is not configured', 'not_configured');
  const auth = Buffer.from(`${process.env.RAZORPAYX_KEY_ID}:${process.env.RAZORPAYX_KEY_SECRET}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/payouts', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
      'X-Payout-Idempotency': p.redemptionId,
    },
    body: JSON.stringify({
      account_number: process.env.RAZORPAYX_ACCOUNT_NUMBER,
      amount: p.amountPaise,
      currency: 'INR',
      mode: 'UPI',
      purpose: 'payout',
      queue_if_low_balance: true,
      reference_id: p.redemptionId,
      narration: 'Empire Walk reward',
      fund_account: {
        account_type: 'vpa',
        vpa: { address: p.upi },
        contact: { name: p.name, type: 'customer', reference_id: p.userId },
      },
    }),
  });
  const json = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new HttpError(502, json?.error?.description ?? 'Payout request failed', 'payout_failed');
  return { id: json.id as string, status: json.status as string };
}

export function verifyWebhook(rawBody: string, signature: string | undefined) {
  const secret = process.env.RAZORPAYX_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return expected.length === signature.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}
