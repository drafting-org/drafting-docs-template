import { CheckCircle2, FileEdit } from 'lucide-react';
import type { DocStatus } from '@/types/docs';
import { STATUS_META } from '@/lib/format';

interface StatusLabelProps {
  status: DocStatus;
}

export function StatusLabel({ status }: StatusLabelProps) {
  const safeStatus: DocStatus = status === 'published' ? 'published' : 'draft';
  const meta = STATUS_META[safeStatus];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${meta.textClass}`}>
      {safeStatus === 'published' ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <FileEdit className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{meta.label}</span>
    </span>
  );
}
