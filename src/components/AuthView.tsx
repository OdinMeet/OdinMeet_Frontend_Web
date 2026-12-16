import React, { useEffect, useState } from 'react';
import { ArrowRight, KeyRound, MailCheck, ShieldCheck, UserPlus, Video } from 'lucide-react';
import { ApiError, authApi, meetingsApi } from '../lib/api';
import type { JoinMeetingResponse, UserProfile } from '../types/api';

type AuthMode = 'login' | 'register' | 'join' | 'guest' | 'reset' | 'verify';

interface AuthViewProps {
  onAuthenticated: (user: UserProfile, verificationTokenDev?: string | null) => void;
  onJoinAsGuest: (joinData: JoinMeetingResponse) => void;
  initialJoinCode?: string;
}

export const AuthView: React.FC<AuthViewProps> = ({
  onAuthenticated,
  onJoinAsGuest,
  initialJoinCode,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialJoinCode ? 'join' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [joinCode, setJoinCode] = useState(initialJoinCode || '');
  const [meetingPassword, setMeetingPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [verifyToken, setVerifyToken] = useState('');
  const [oidcProviders, setOidcProviders] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    authApi
      .oidcProviders()
      .then((list) => setOidcProviders(list))
      .catch(() => {});
  }, []);

  // Handle OIDC callback, email verification, or password reset links automatically
  useEffect(() => {
    const path = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    const code = params.get('code');
    const state = params.get('state');

    if (path.includes('/verify-email') && token) {
      setMode('verify');
      setVerifyToken(token);
      setLoading(true);
      authApi
        .verifyEmail(token)
        .then((ack) => {
          setInfo(ack.message || 'Email verified! You can sign in now.');
          window.history.replaceState({}, '', '/');
        })
        .catch((err) => {
          setError(err instanceof ApiError ? err.message : 'Verification failed.');
        })
        .finally(() => setLoading(false));
      return;
    }

    if (path.includes('/reset-password') && token) {
      setMode('reset');
      setResetToken(token);
      return;
    }

    if (path.includes('/oauth/callback') && code && state) {
      const provider = window.sessionStorage.getItem('odinmeet_oidc_provider') || 'google';
      const redirectUri = `${window.location.origin}/oauth/callback`;
      setLoading(true);
      authApi
        .oidcCallback(provider, { code, state, redirect_uri: redirectUri })
        .then((res) => {
          window.sessionStorage.removeItem('odinmeet_oidc_provider');
          window.history.replaceState({}, '', '/');
          onAuthenticated(res.user);
        })
        .catch((err) => {
          setError(err instanceof ApiError ? err.message : 'OIDC sign-in failed.');
        })
        .finally(() => setLoading(false));
    }
  }, [onAuthenticated]);

  const handleOidcStart = async (provider: string) => {
    setError(null);
    setLoading(true);
    try {
      const redirectUri = `${window.location.origin}/oauth/callback`;
      const authz = await authApi.oidcAuthorize(provider, redirectUri);
      window.sessionStorage.setItem('odinmeet_oidc_provider', provider);
      window.location.href = authz.url;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Unable to start ${provider} sign-in.`);
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await authApi.login(email.trim(), password);
        onAuthenticated(res.user);
      } else if (mode === 'register') {
        const res = await authApi.register(email.trim(), password, displayName.trim());
        onAuthenticated(res.auth.user, res.verification_token_dev);
      } else if (mode === 'guest') {
        const res = await authApi.guestLogin(displayName.trim() || 'Studio Guest');
        onAuthenticated(res.user);
      } else if (mode === 'verify') {
        const ack = await authApi.verifyEmail(verifyToken.trim());
        setInfo(ack.message || 'Email verified successfully. Sign in to continue.');
        setMode('login');
      } else if (mode === 'reset') {
        if (resetToken.trim()) {
          const ack = await authApi.confirmPasswordReset(resetToken.trim(), newPassword);
          setInfo(ack.message || 'Password updated. You can sign in now.');
          setResetToken('');
          setNewPassword('');
          setMode('login');
        } else {
          const res = await authApi.requestPasswordReset(email.trim());
          setInfo(
            res.reset_token_dev
              ? `${res.message} Dev token: ${res.reset_token_dev}`
              : res.message
          );
          if (res.reset_token_dev) {
            setResetToken(res.reset_token_dev);
          }
        }
      } else {
        const cleanCode = joinCode.trim().toUpperCase();
        const meeting = await meetingsApi.getByCode(cleanCode);
        const joined = await meetingsApi.join(meeting.id, {
          guest_name: displayName.trim() || 'Guest',
          password: meetingPassword || undefined,
        });
        onJoinAsGuest(joined);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach OdinMeet server. Please check your connection.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="studio-bg"
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: 20,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          background: 'rgba(255, 255, 255, 0.94)',
          backdropFilter: 'blur(14px)',
          borderRadius: 24,
          border: '1px solid var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
          padding: 28,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 12,
              background: '#065F2A',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Video size={18} />
          </div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.02em' }}>
              OdinMeet Studio
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              Spatial Messaging & Studio Meetings
            </div>
          </div>
        </div>

        {/* Mode Tabs */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            background: 'var(--bg-sage-soft)',
            borderRadius: 9999,
            padding: 4,
            marginBottom: 20,
          }}
        >
          {(
            [
              ['login', 'Sign In'],
              ['register', 'Sign Up'],
              ['join', 'Join Code'],
              ['guest', 'Guest'],
            ] as const
          ).map(([id, label]) => {
            const active = mode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMode(id);
                  setError(null);
                  setInfo(null);
                }}
                style={{
                  border: 'none',
                  borderRadius: 9999,
                  padding: '7px 6px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: active ? '#ffffff' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: active ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="error-banner" role="alert" style={{ marginBottom: 16 }}>
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div
            role="status"
            style={{
              marginBottom: 16,
              padding: '10px 12px',
              borderRadius: 12,
              background: 'var(--accent-green-light)',
              border: '1px solid var(--border-strong)',
              color: 'var(--accent-green)',
              fontSize: 12.5,
              wordBreak: 'break-word',
            }}
          >
            {info}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 14 }}>
          {(mode === 'register' || mode === 'join' || mode === 'guest') && (
            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 500 }}>
              Display Name
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={mode === 'join' || mode === 'guest' ? 'Guest Name' : 'Rohan Sharma'}
                style={inputStyle}
              />
            </label>
          )}

          {(mode === 'login' || mode === 'register' || mode === 'reset') && (
            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 500 }}>
              Email Address
              <input
                type="email"
                required={mode !== 'reset' || !resetToken}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@odinmeet.local"
                style={inputStyle}
              />
            </label>
          )}

          {(mode === 'login' || mode === 'register') && (
            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 500 }}>
              Password
              <input
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                style={inputStyle}
              />
            </label>
          )}

          {mode === 'reset' && (
            <>
              <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 500 }}>
                Reset Token (leave blank to send email)
                <input
                  type="text"
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste reset token"
                  style={inputStyle}
                />
              </label>
              {resetToken.trim() && (
                <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 500 }}>
                  New Password
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    style={inputStyle}
                  />
                </label>
              )}
            </>
          )}

          {mode === 'verify' && (
            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 500 }}>
              Email Verification Token
              <input
                type="text"
                required
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                placeholder="Paste verification token"
                style={inputStyle}
              />
            </label>
          )}

          {mode === 'join' && (
            <>
              <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 500 }}>
                Meeting Join Code
                <input
                  type="text"
                  required
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="ABCD-1234"
                  style={{ ...inputStyle, textTransform: 'uppercase', letterSpacing: '0.06em' }}
                />
              </label>
              <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 500 }}>
                Passcode (optional)
                <input
                  type="password"
                  value={meetingPassword}
                  onChange={(e) => setMeetingPassword(e.target.value)}
                  placeholder="If required by host"
                  style={inputStyle}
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
              fontSize: 14,
              fontWeight: 600,
              marginTop: 4,
            }}
          >
            {loading
              ? 'Connecting…'
              : mode === 'login'
                ? 'Sign In to Studio'
                : mode === 'register'
                  ? 'Create Account'
                  : mode === 'guest'
                    ? 'Continue as Guest'
                    : mode === 'reset'
                      ? resetToken.trim()
                        ? 'Confirm New Password'
                        : 'Send Reset Token'
                      : mode === 'verify'
                        ? 'Verify Email'
                        : 'Join Studio Room'}
            {mode === 'register' ? (
              <UserPlus size={15} />
            ) : mode === 'reset' ? (
              <KeyRound size={15} />
            ) : mode === 'verify' ? (
              <MailCheck size={15} />
            ) : (
              <ArrowRight size={15} />
            )}
          </button>
        </form>

        {mode === 'login' && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: 12,
              fontSize: 12,
              color: 'var(--text-secondary)',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setMode('reset');
                setError(null);
                setInfo(null);
              }}
              style={linkButtonStyle}
            >
              Forgot password?
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('verify');
                setError(null);
                setInfo(null);
              }}
              style={linkButtonStyle}
            >
              Verify email token
            </button>
          </div>
        )}

        {(mode === 'reset' || mode === 'verify') && (
          <div style={{ marginTop: 12, textAlign: 'center' }}>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setInfo(null);
              }}
              style={linkButtonStyle}
            >
              Back to Sign In
            </button>
          </div>
        )}

        {oidcProviders.length > 0 && (mode === 'login' || mode === 'register') && (
          <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-subtle)', display: 'grid', gap: 8 }}>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', textAlign: 'center' }}>
              Or continue with SSO
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              {oidcProviders.map((provider) => (
                <button
                  key={provider}
                  type="button"
                  disabled={loading}
                  className="pill-btn"
                  onClick={() => void handleOidcStart(provider)}
                  style={{ textTransform: 'capitalize' }}
                >
                  <ShieldCheck size={14} />
                  {provider}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 12,
  border: '1px solid var(--border-subtle)',
  background: '#ffffff',
  fontSize: 13.5,
  outline: 'none',
};

const linkButtonStyle: React.CSSProperties = {
  background: 'none',
  border: 'none',
  color: 'var(--accent-green)',
  fontSize: 12,
  fontWeight: 500,
  cursor: 'pointer',
  padding: 0,
};
