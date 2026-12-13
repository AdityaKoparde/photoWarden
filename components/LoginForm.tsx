'use client';

import { useState } from 'react';

export default function LoginForm() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        const next = new URLSearchParams(window.location.search).get('next');
        window.location.href = next && next.startsWith('/') ? next : '/';
        return;
      }
      setError(res.status === 401 ? 'That password is not correct.' : 'Sign in failed. Try again.');
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="wordmark">
          <span className="mark" aria-hidden="true" />
          <span>PhotoWarden</span>
        </div>
        <h1>Sign in</h1>
        <p>This PhotoWarden library is protected. Enter the app password to open it.</p>
        <form onSubmit={submit}>
          <label className="sr-only" htmlFor="app-password">
            App password
          </label>
          <input
            id="app-password"
            className="auth-field"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="App password"
            autoComplete="current-password"
            autoFocus
            required
          />
          {error && <p className="auth-error">{error}</p>}
          <button className="btn btn-ink" type="submit" disabled={busy}>
            {busy ? 'Signing in' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
