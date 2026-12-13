import React, { useState } from 'react';
import { KeyRound, Mail, ShieldCheck, FlaskConical } from 'lucide-react';
import { Modal } from './ui/Modal';
import { useVeilops } from '../context/VeilopsContext';

type AuthTab = 'credentials' | 'firebase' | 'token';

export function AuthModal() {
  const {
    authModalOpen,
    setAuthModalOpen,
    signInWithCredentials,
    signInWithFirebase,
    signInWithGoogle,
    signInWithBearerToken,
    firebaseAvailable,
    setMode,
  } = useVeilops();

  const [tab, setTab] = useState<AuthTab>(
    firebaseAvailable ? 'firebase' : 'credentials'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [bearerToken, setBearerToken] = useState('');
  const [registerMode, setRegisterMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (tab === 'credentials') {
        await signInWithCredentials(email, password);
      } else if (tab === 'firebase') {
        await signInWithFirebase(email, password, registerMode);
      } else {
        await signInWithBearerToken(bearerToken, email);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to complete authentication.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google sign-in failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={authModalOpen}
      onClose={() => setAuthModalOpen(false)}
      title="Authenticate with VEILOPS"
      description="Connect to https://veilops.onrender.com using your workspace credentials, Firebase session, or API Bearer token."
      maxWidthClass="max-w-md"
    >
      <div className="mb-5 grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-[#070B12] p-1">
        <button
          type="button"
          onClick={() => {
            setTab('credentials');
            setError(null);
          }}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition whitespace-nowrap ${
            tab === 'credentials'
              ? 'bg-slate-800 text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Backend Login
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('firebase');
            setError(null);
          }}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition whitespace-nowrap ${
            tab === 'firebase'
              ? 'bg-slate-800 text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Firebase Auth
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('token');
            setError(null);
          }}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition whitespace-nowrap ${
            tab === 'token'
              ? 'bg-slate-800 text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Bearer Token
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-300">
          {error}
        </div>
      )}

      {tab === 'firebase' && !firebaseAvailable && (
        <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs leading-relaxed text-amber-200">
          Firebase Web SDK config (<code className="font-mono">VITE_FIREBASE_API_KEY</code>,{' '}
          <code className="font-mono">VITE_FIREBASE_AUTH_DOMAIN</code>,{' '}
          <code className="font-mono">VITE_FIREBASE_PROJECT_ID</code>) is not configured in this environment. Use Backend Login or paste a Bearer Token instead.
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {tab !== 'token' ? (
          <>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Work Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="secops@company.com"
                  className="w-full rounded-lg border border-slate-800 bg-[#070B12] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Password
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-lg border border-slate-800 bg-[#070B12] py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>
          </>
        ) : (
          <>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                JWT / Firebase ID Bearer Token
              </label>
              <textarea
                rows={3}
                required
                value={bearerToken}
                onChange={(e) => setBearerToken(e.target.value)}
                placeholder="eyJhbGciOiJSUzI1NiIs..."
                className="w-full rounded-lg border border-slate-800 bg-[#070B12] p-3 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Account Email Label (optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@company.com"
                className="w-full rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </>
        )}

        <button
          type="submit"
          disabled={loading || (tab === 'firebase' && !firebaseAvailable)}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ShieldCheck className="h-4 w-4" />
          {loading
            ? 'Authenticating...'
            : tab === 'token'
              ? 'Verify & Connect Session'
              : tab === 'firebase' && registerMode
                ? 'Create Firebase Account'
                : 'Sign In'}
        </button>

        {tab === 'firebase' && firebaseAvailable && (
          <div className="space-y-3 pt-1">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2 text-sm font-medium text-slate-100 transition hover:bg-slate-800"
            >
              Continue with Google (Firebase)
            </button>
            <button
              type="button"
              onClick={() => setRegisterMode((r) => !r)}
              className="w-full text-center text-xs text-cyan-400 hover:text-cyan-300"
            >
              {registerMode
                ? 'Already have an account? Sign in'
                : 'Need an account? Register with Firebase'}
            </button>
          </div>
        )}
      </form>

      <div className="mt-5 border-t border-slate-800 pt-4">
        <button
          type="button"
          onClick={() => {
            setMode('demo');
            setAuthModalOpen(false);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-4 py-2 text-xs font-medium text-slate-300 transition hover:border-amber-500/40 hover:text-amber-200"
        >
          <FlaskConical className="h-3.5 w-3.5 text-amber-400" />
          Explore Console in Isolated Demo Mode
        </button>
      </div>
    </Modal>
  );
}
