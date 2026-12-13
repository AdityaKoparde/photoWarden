import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="auth">
      <div className="auth-card">
        <div className="wordmark">
          <span className="mark" aria-hidden="true" />
          <span>PhotoWarden</span>
        </div>
        <h1>Page not found</h1>
        <p>That address does not exist in this app.</p>
        <Link className="btn btn-ink" href="/">
          Go to the library
        </Link>
      </div>
    </div>
  );
}
