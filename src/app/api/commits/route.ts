import { NextResponse } from 'next/server';
import { listDocSummaries, listRepoCommits } from '@/lib/docs-store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const [commits, docs] = await Promise.all([listRepoCommits(25), listDocSummaries()]);
  return NextResponse.json({
    commits,
    recentChanges: docs.slice(0, 12),
  });
}
