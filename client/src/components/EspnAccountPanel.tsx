import { LogIn, LogOut, ShieldCheck } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { EspnNative, isNativeApp, type EspnAuthStatus } from '../native/espnNative';

interface Props {
  onSessionChange: () => void;
}

export const EspnAccountPanel: React.FC<Props> = ({ onSessionChange }) => {
  const [status, setStatus] = useState<EspnAuthStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!isNativeApp) return;
    EspnNative.getAuthStatus()
      .then(setStatus)
      .catch(() => setErr('Could not read your ESPN sign-in status.'));
  }, []);

  if (!isNativeApp) return null;

  const run = async (action: () => Promise<EspnAuthStatus>, failure: string) => {
    setBusy(true);
    setErr('');
    try {
      const next = await action();
      const changed =
        next.signedIn !== status?.signedIn || next.savedAt !== status?.savedAt;
      setStatus(next);
      if (changed) onSessionChange();
    } catch {
      setErr(failure);
    } finally {
      setBusy(false);
    }
  };

  const signedIn = Boolean(status?.signedIn);

  return (
    <div className="mt-4 rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3 text-xs">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-start gap-2">
          <ShieldCheck
            className={`mt-0.5 h-4 w-4 shrink-0 ${signedIn ? 'text-[#1B6B4A]' : 'text-[#7A808D]'}`}
          />
          <div>
            <div className="font-semibold text-[#23262F]">
              {signedIn ? 'Signed in to ESPN' : 'ESPN account'}
            </div>
            <div className="text-[#5B616E]">
              {signedIn && status?.savedAt
                ? `Since ${new Date(status.savedAt).toLocaleDateString()}. Encrypted on this tablet.`
                : 'Sign in to open private leagues.'}
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={busy || !status}
          onClick={() =>
            signedIn
              ? run(() => EspnNative.logout(), 'Could not sign out.')
              : run(() => EspnNative.login(), 'Could not open ESPN sign-in.')
          }
          className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-black/[0.08] bg-[#EFECE5] px-4 font-semibold text-[#B3401D] disabled:opacity-50"
        >
          {signedIn ? <LogOut className="h-3.5 w-3.5" /> : <LogIn className="h-3.5 w-3.5" />}
          {signedIn ? 'Sign out' : 'Sign in'}
        </button>
      </div>
      {err && <p className="mt-2 text-[#C62839]">{err}</p>}
    </div>
  );
};
