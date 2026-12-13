'use client';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="auth">
      <div className="auth-card">
        <div className="wordmark">
          <span className="mark" aria-hidden="true" />
          <span>PhotoWarden</span>
        </div>
        <h1>Something broke</h1>
        <p>{error.message || 'The page could not finish loading.'}</p>
        <button className="btn btn-ink" onClick={reset} type="button">
          Try again
        </button>
      </div>
    </div>
  );
}
