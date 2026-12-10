'use client';

/** 맨 바깥(공통 레이아웃 · AI 채팅 등)에서 난 오류 — 레이아웃까지 대신 그린다 */

import { useEffect } from 'react';
import { reportClientError } from '@/lib/client/report-error';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);
  return (
    <html lang="ko">
      <body style={{ fontFamily: 'system-ui, sans-serif', background: '#0a0a0a', color: '#eee', padding: 32 }}>
        <h1 style={{ fontSize: 20 }}>화면을 그리다 오류가 났습니다</h1>
        <p style={{ fontSize: 13, opacity: 0.7 }}>오류 내용은 자동으로 기록했습니다.</p>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, background: '#222', padding: 12, borderRadius: 10 }}>{error.message || String(error)}</pre>
        <button onClick={() => reset()} style={{ marginRight: 8, padding: '8px 14px' }}>
          다시 시도
        </button>
        <button onClick={() => location.reload()} style={{ padding: '8px 14px' }}>
          새로고침
        </button>
      </body>
    </html>
  );
}
