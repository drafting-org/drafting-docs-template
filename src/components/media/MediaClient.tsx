'use client';

import { useState, type ChangeEvent } from 'react';
import { Check, Copy, Trash2, Upload } from 'lucide-react';
import type { MediaAsset } from '@/types/docs';
import { formatBytes, formatShortDate } from '@/lib/format';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { copyTextSafely } from '@/components/ui/clipboard';

interface MediaClientProps {
  initialAssets: MediaAsset[];
}

export function MediaClient({ initialAssets }: MediaClientProps) {
  const [assets, setAssets] = useState<MediaAsset[]>(initialAssets);
  const [uploading, setUploading] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/media', { method: 'POST', body: formData });
      const data = (await res.json()) as { asset?: MediaAsset; error?: string };
      if (!res.ok || !data.asset) {
        setMessage({ kind: 'err', text: data.error ?? 'Upload failed.' });
        return;
      }
      setAssets((prev) => [data.asset!, ...prev.filter((item) => item.name !== data.asset!.name)]);
      setMessage({ kind: 'ok', text: `Uploaded ${data.asset.name} to public/media/.` });
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  };

  const handleDelete = async (name: string) => {
    setMessage(null);
    const res = await fetch(`/api/media/${encodeURIComponent(name)}`, { method: 'DELETE' });
    if (!res.ok) {
      setMessage({ kind: 'err', text: `Could not delete ${name}.` });
      return;
    }
    setAssets((prev) => prev.filter((item) => item.name !== name));
    setMessage({ kind: 'ok', text: `Removed ${name}.` });
  };

  const handleCopy = async (url: string) => {
    const ok = await copyTextSafely(`![Asset](${url})`);
    if (ok) {
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl(null), 1500);
    } else {
      setMessage({ kind: 'err', text: 'Clipboard access blocked. Copy the URL manually.' });
    }
  };

  return (
    <div className="motion-page-enter space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[24px] font-bold leading-[30px] tracking-[-0.25px] text-[#1D1F20] dark:text-[#F4F4F5]">
            Media Library
          </h1>
          <p className="mt-1 text-[14px] font-medium leading-[20px] text-[#404041] dark:text-[#A1A1AA]">
            Assets stored inside <code className="font-mono text-[12px]">public/media/</code> and
            ready to embed in MDX.
          </p>
        </div>

        <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[10px] bg-[#F38020] px-4 text-[13px] font-semibold text-[#1D1F20] transition-all hover:bg-[#D96B10] active:scale-[0.98]">
          <Upload className="h-4 w-4" />
          <span>{uploading ? 'Uploading...' : 'Upload Image'}</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(e) => void handleUpload(e)}
            disabled={uploading}
            className="hidden"
          />
        </label>
      </div>

      {message ? (
        <div
          className={`rounded-[14px] border px-4 py-3 text-[13px] font-medium ${
            message.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
          }`}
        >
          {message.text}
        </div>
      ) : null}

      <Card>
        <CardHeader
          title="Repository Assets"
          description={`${assets.length} files available · PNG, JPG, WebP, GIF up to 5 MB.`}
        />
        <CardBody>
          {assets.length === 0 ? (
            <EmptyState
              title="No media assets yet"
              description="Upload an image to reference it inside your MDX documents."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {assets.map((asset) => (
                <div
                  key={asset.name}
                  className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-[#F9FAFB] dark:border-[#27272A] dark:bg-[#16161A]"
                >
                  <div className="flex h-44 items-center justify-center overflow-hidden bg-white p-3 dark:bg-[#0D0D10]">
                    <img
                      src={asset.url}
                      alt={asset.name}
                      referrerPolicy="no-referrer"
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="space-y-2 border-t border-[#E5E7EB] p-4 dark:border-[#27272A]">
                    <p className="truncate font-mono text-[12px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                      {asset.name}
                    </p>
                    <p className="text-[11px] font-medium text-[#404041] tabular-nums dark:text-[#A1A1AA]">
                      {asset.extension} · {formatBytes(asset.sizeBytes)} ·{' '}
                      {formatShortDate(asset.updatedAt)}
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleCopy(asset.url)}
                        className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white text-[12px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] hover:bg-[#F9FAFB] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5] dark:hover:bg-[#18181B]"
                      >
                        {copiedUrl === asset.url ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy MDX</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(asset.name)}
                        aria-label={`Delete ${asset.name}`}
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] border border-[#E5E7EB] bg-white text-[#404041] transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA] dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
