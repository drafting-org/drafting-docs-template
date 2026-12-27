import { NextRequest, NextResponse } from 'next/server';
import { getAnalyticsSnapshot } from '@/lib/docs-store';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const daysParam = Number(searchParams.get('days') ?? 30);
    const windowDays = [7, 30, 90, 365].includes(daysParam) ? daysParam : 30;
    const snapshot = await getAnalyticsSnapshot(windowDays);
    return NextResponse.json(snapshot, {
      headers: { 'Cache-Control': 'private, max-age=15, stale-while-revalidate=60' },
    });
  } catch (error) {
    console.error('GET /api/analytics error:', error);
    return NextResponse.json({ error: 'Failed to compute analytics.' }, { status: 500 });
  }
}
