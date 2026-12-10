'use client';

/**
 * 화면 오류 — 흰 화면(「Application error: a client-side exception」) 대신 무슨 오류인지 보여 주고,
 * 다시 시도할 수 있게. 오류는 서버에도 남긴다 (TrendCache 'client-errors').
 */

import { useEffect } from 'react';
import { reportClientError } from '@/lib/client/report-error';

export default function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);
  return (
    <div className="mx-auto max-w-[720px] px-5 py-16">
      <div className="card-surface rounded-[22px] px-6 py-6">
        <h1 className="text-[20px] font-extrabold">화면을 그리다 오류가 났습니다</h1>
        <p className="mt-2 text-[13px] font-semibold text-muted-foreground">오류 내용은 자동으로 기록했습니다. 다시 시도해도 안 되면 그대로 알려 주세요.</p>
        <pre className="mt-3 max-h-[220px] overflow-auto whitespace-pre-wrap rounded-xl px-3 py-2 text-[12px]" style={{ background: 'var(--chip)' }}>
          {error.message || String(error)}
        </pre>
        <div className="mt-4 flex gap-2">
          <button onClick={() => reset()} className="h-10 rounded-xl bg-brand px-4 text-[13px] font-bold text-brand-foreground">
            다시 시도
          </button>
          <button onClick={() => location.reload()} className="h-10 rounded-xl px-4 text-[13px] font-bold" style={{ background: 'var(--chip)' }}>
            새로고침
          </button>
        </div>
      </div>
    </div>
  );
}
