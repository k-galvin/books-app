import React, { useEffect, useState } from 'react';
import { LogOut, X } from 'lucide-react';
import { signInCloud, signOutCloud } from '../lib/supabase';

interface AuthModalProps {
  userEmail: string | null;
  onClose: () => void;
  onAuthSuccess: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  userEmail,
  onClose,
  onAuthSuccess,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { error: signInErr } = await signInCloud(email, password);
      if (signInErr) {
        setError(signInErr);
      } else {
        onAuthSuccess();
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignOut() {
    setSubmitting(true);
    try {
      await signOutCloud();
      onAuthSuccess();
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="bks-modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Cloud Archive Sync"
    >
      <div className="bks-modal bks-modal--auth" onClick={(e) => e.stopPropagation()}>
        <header className="bks-modal-header">
          <div className="bks-modal-overline">CLOUD ARCHIVE</div>
          <button
            type="button"
            className="bks-icon-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} strokeWidth={1.75} />
          </button>
        </header>

        <div className="bks-modal-body bks-auth-body">
          {userEmail ? (
            <div className="bks-auth-connected">
              <p className="bks-auth-copy">
                Signed in as <strong className="bks-mono">{userEmail}</strong>. Your reading log
                and custom covers sync automatically across devices.
              </p>
              <button
                type="button"
                className="bks-btn bks-btn--outline"
                onClick={handleSignOut}
                disabled={submitting}
              >
                <LogOut size={14} strokeWidth={1.75} />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <form className="bks-auth-form" onSubmit={handleSignIn}>
              <p className="bks-auth-copy">
                Sign in to sync your personal reading archive and upload custom book covers.
              </p>
              {error && <div className="bks-alert-error">{error}</div>}
              <div className="bks-field">
                <label className="bks-field-label" htmlFor="bks-auth-email">
                  Email
                </label>
                <input
                  id="bks-auth-email"
                  type="email"
                  className="bks-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </div>
              <div className="bks-field">
                <label className="bks-field-label" htmlFor="bks-auth-password">
                  Password
                </label>
                <input
                  id="bks-auth-password"
                  type="password"
                  className="bks-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
              </div>
              <button
                type="submit"
                className="bks-btn bks-btn--primary bks-btn--full"
                disabled={submitting}
              >
                {submitting ? 'Signing in…' : 'Sign In'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
