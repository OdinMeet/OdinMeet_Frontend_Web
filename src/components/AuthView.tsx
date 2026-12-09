import React, { useState } from 'react';
import { ArrowRight, Video } from 'lucide-react';
import { ApiError, authApi } from '../lib/api';
import type { AuthTokenResponse } from '../types/api';

interface AuthViewProps {
  onAuthenticated: (auth: AuthTokenResponse) => void;
  onJoinByCode: (joinCode: string, guestName: string) => Promise<void>;
}

export const AuthView: React.FC<AuthViewProps> = ({ onAuthenticated, onJoinByCode }) => {
  const [mode, setMode] = useState<'login' | 'register' | 'guest'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [guestName, setGuestName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await authApi.login({
          email: email.trim(),
          password,
          device_name: 'OdinMeet Web Studio',
        });
        onAuthenticated(res);
      } else if (mode === 'register') {
        const res = await authApi.register({
          email: email.trim(),
          password,
          display_name: displayName.trim(),
          device_name: 'OdinMeet Web Studio',
        });
        onAuthenticated(res.auth);
      } else {
        await onJoinByCode(joinCode.trim(), guestName.trim());
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
          ? `${err.message} (check backend CORS for this origin)`
          : 'Unable to complete request. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="studio-bg"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        minHeight: '100vh',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-xl)',
          boxShadow: 'var(--shadow-card)',
          padding: 28,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: '9999px',
              background: 'var(--accent-green)',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Video size={17} />
          </span>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
            OdinMeet Studio
          </h1>
        </div>
        <p style={{ margin: '0 0 20px', fontSize: 13.5, color: 'var(--text-secondary)' }}>
          Spatial dial collaboration, real-time studio chat, and LiveKit video meetings.
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 4,
            padding: 4,
            background: 'var(--bg-sage-soft)',
            borderRadius: 12,
            marginBottom: 18,
          }}
        >
          {(['login', 'register', 'guest'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setMode(tab);
                setError(null);
              }}
              style={{
                padding: '7px 8px',
                borderRadius: 9,
                border: 'none',
                background: mode === tab ? '#ffffff' : 'transparent',
                color: mode === tab ? 'var(--text-primary)' : 'var(--text-secondary)',
                fontWeight: mode === tab ? 600 : 500,
                fontSize: 12.5,
                cursor: 'pointer',
                boxShadow: mode === tab ? '0 1px 4px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              {tab === 'login' ? 'Sign In' : tab === 'register' ? 'Create Account' : 'Join Code'}
            </button>
          ))}
        </div>

        {error && (
          <div className="error-banner" role="alert" style={{ marginBottom: 14 }}>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
          {mode === 'register' && (
            <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 500 }}>
              Display Name
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Maya Lin"
                autoComplete="name"
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid var(--border-subtle)',
                  fontSize: 14,
                }}
              />
            </label>
          )}

          {mode !== 'guest' ? (
            <>
              <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 500 }}>
                Email
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="maya@studio.dev"
                  autoComplete="email"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle)',
                    fontSize: 14,
                  }}
                />
              </label>

              <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 500 }}>
                Password
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle)',
                    fontSize: 14,
                  }}
                />
              </label>
            </>
          ) : (
            <>
              <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 500 }}>
                Meeting Join Code
                <input
                  type="text"
                  required
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="e.g. abc-defg-hij"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle)',
                    fontSize: 14,
                  }}
                />
              </label>
              <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 500 }}>
                Your Name
                <input
                  type="text"
                  required
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Guest name"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle)',
                    fontSize: 14,
                  }}
                />
              </label>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="pill-btn pill-btn-primary"
            style={{
              justifyContent: 'center',
              padding: '11px 16px',
              marginTop: 6,
              fontSize: 14,
              fontWeight: 600,
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading
              ? 'Connecting…'
              : mode === 'login'
              ? 'Sign In to Studio'
              : mode === 'register'
              ? 'Create Studio Account'
              : 'Join Meeting'}
            <ArrowRight size={15} />
          </button>
        </form>
      </div>
    </div>
  );
};
