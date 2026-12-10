/** 화면 오류를 서버에 남긴다 (app/api/client-error) — 실패해도 조용히 */
export function reportClientError(error: Error & { digest?: string }, componentStack?: string | null): void {
  try {
    void fetch('/api/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: typeof location !== 'undefined' ? location.pathname + location.search : null,
        message: String(error?.message ?? error),
        stack: error?.stack ?? null,
        componentStack: componentStack ?? null,
        digest: error?.digest ?? null,
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* 기록 실패는 무시 */
  }
}
