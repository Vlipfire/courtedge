import { BellRing } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { EspnNative, isNativeApp, type AlertStatus } from '../native/espnNative';

/** Lineup alerts and the home-screen widget. Both need to know the user's team, so they need a sign-in. */
export const AlertsPanel: React.FC<{ hasTeam: boolean }> = ({ hasTeam }) => {
  const [status, setStatus] = useState<AlertStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!isNativeApp) return;
    EspnNative.getAlertStatus().then(setStatus, () => setMessage('Could not read the alert settings.'));
  }, [hasTeam]);

  if (!isNativeApp || !hasTeam) return null;

  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setMessage('');
    try {
      setMessage(await action());
    } catch {
      setMessage("That didn't work. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const toggle = () =>
    run(async () => {
      const enabled = !status?.enabled;
      const next = await EspnNative.setAlerts({ enabled });
      setStatus(next);
      return enabled && !next.enabled
        ? 'Notifications are off for CourtEdge. Turn them on in Android Settings, then try again.'
        : '';
    });

  const check = () =>
    run(async () => {
      const { problems, gamesLeft } = await EspnNative.checkLineupNow();
      if (!gamesLeft) return "Today's games have all started, so there is nothing left to fix.";
      return problems.length ? problems.join('. ') + '.' : "Today's lineup looks good.";
    });

  const addWidget = () =>
    run(async () =>
      (await EspnNative.addWidget()).supported
        ? ''
        : 'Touch and hold your home screen, tap Widgets, then find CourtEdge.'
    );

  const button =
    'min-h-11 rounded-lg border border-black/[0.08] bg-[#EFECE5] px-4 font-semibold text-[#23262F] disabled:opacity-50';

  return (
    <div className="mt-3 rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3 text-xs">
      <label className="flex min-h-11 items-center gap-2">
        <BellRing className="h-4 w-4 shrink-0 text-[#5B616E]" />
        <span className="flex-1">
          <span className="block font-semibold text-[#23262F]">Lineup alerts</span>
          <span className="text-[#5B616E]">
            {status?.enabled && status.nextCheckAt > Date.now()
              ? `Next check ${new Date(status.nextCheckAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`
              : 'Warns you before the first game if your lineup needs fixing.'}
          </span>
        </span>
        <input
          type="checkbox"
          checked={Boolean(status?.enabled)}
          disabled={busy || !status}
          onChange={toggle}
          className="h-6 w-6"
        />
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={check} className={button}>
          Check lineup now
        </button>
        <button type="button" disabled={busy} onClick={addWidget} className={button}>
          Add home screen widget
        </button>
      </div>
      {message && <p role="status" className="mt-2 text-[#9A5B0A]">{message}</p>}
    </div>
  );
};
