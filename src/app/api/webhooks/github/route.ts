import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { recordWebhookDelivery } from '@/lib/docs-store';
import {
  getResolvedGitHubAppSecrets,
  verifyGitHubWebhookSignature,
} from '@/lib/db/githubManifest';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { webhookSecret } = getResolvedGitHubAppSecrets();
  return NextResponse.json(
    {
      ok: true,
      endpoint: '/api/webhooks/github',
      secretConfigured: Boolean(webhookSecret),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const event = request.headers.get('x-github-event') || 'ping';
  const deliveryGuid = request.headers.get('x-github-delivery') || crypto.randomUUID();
  const signature = request.headers.get('x-hub-signature-256');
  const { webhookSecret } = getResolvedGitHubAppSecrets();
  const rawBody = await request.text();

  if (webhookSecret && !verifyGitHubWebhookSignature(rawBody, signature, webhookSecret)) {
    const durationMs = Math.max(1, Date.now() - startedAt);
    await recordWebhookDelivery({
      id: deliveryGuid,
      event,
      summary: `${event} · invalid signature`,
      timestampIso: new Date().toISOString(),
      durationMs,
      statusCode: 401,
    });
    return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
  }

  let summary = event;
  try {
    const payload = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
    if (event === 'push') {
      const ref = typeof payload.ref === 'string' ? payload.ref.replace('refs/heads/', '') : 'main';
      const after = typeof payload.after === 'string' ? payload.after.slice(0, 7) : '';
      summary = after ? `push · ${ref} (${after})` : `push · ${ref}`;
    } else if (event === 'pull_request') {
      const num = typeof payload.number === 'number' ? `#${payload.number}` : '';
      const action = typeof payload.action === 'string' ? payload.action : 'event';
      summary = `pull_request · ${action} ${num}`.trim();
    } else if (event === 'installation') {
      const action = typeof payload.action === 'string' ? payload.action : 'updated';
      summary = `installation · ${action}`;
    } else if (event === 'ping') {
      const hookId = typeof payload.hook_id === 'number' ? `#${payload.hook_id}` : 'hook';
      summary = `ping · ${hookId}`;
    }
  } catch {
    summary = `${event} · payload`;
  }

  const durationMs = Math.max(1, Date.now() - startedAt);
  await recordWebhookDelivery({
    id: deliveryGuid,
    event,
    summary,
    timestampIso: new Date().toISOString(),
    durationMs,
    statusCode: 200,
  });

  return NextResponse.json(
    { ok: true, deliveryId: deliveryGuid, event, summary },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
