import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import {
  fetchTransport,
  setHttpTransport,
  type HttpTransport,
} from '../../../shared/src/transport/httpTransport';
import type { RawEspnBundle } from '../../../shared/src/types';

export interface EspnAuthStatus {
  signedIn: boolean;
  savedAt?: number;
}

export interface AlertStatus {
  enabled: boolean;
  /** Epoch milliseconds, or 0 when nothing is scheduled yet. */
  nextCheckAt: number;
}

/** What a tapped notification or widget asks the app to show. */
export type OpenTarget = 'lineup-fix' | 'live' | 'account';

export type HapticKind = 'tick' | 'confirm' | 'reject';

/** The ESPN session cookies stay in native code; nothing here ever returns them. */
interface EspnNativePlugin {
  login(): Promise<EspnAuthStatus>;
  getAuthStatus(): Promise<EspnAuthStatus>;
  logout(): Promise<EspnAuthStatus>;
  matchMember(options: { candidates: string[] }): Promise<{ memberId?: string }>;
  request(options: {
    url: string;
    method: string;
    headers: Record<string, string>;
    body?: string;
  }): Promise<{ status: number; body: string }>;
  setTeam(options: {
    leagueId: number;
    seasonId: number;
    teamId: number;
    isPoints: boolean;
  }): Promise<void>;
  getAlertStatus(): Promise<AlertStatus>;
  setAlerts(options: { enabled: boolean }): Promise<AlertStatus>;
  checkLineupNow(): Promise<{ problems: string[]; gamesLeft: boolean }>;
  addWidget(): Promise<{ supported: boolean }>;
  addListener(
    event: 'openTarget',
    listener: (e: { target: OpenTarget }) => void
  ): Promise<PluginListenerHandle>;
  haptic(options: { kind: HapticKind }): Promise<void>;
  saveTextFile(options: { fileName: string; text: string }): Promise<{ saved: boolean }>;
}

export const EspnNative = registerPlugin<EspnNativePlugin>('EspnNative');

export const isNativeApp = Capacitor.isNativePlatform();

// Must match EspnRequestPolicy.kt, which enforces it.
const NATIVE_HOSTS = new Set([
  'lm-api-reads.fantasy.espn.com',
  'lm-api-writes.fantasy.espn.com',
  'site.api.espn.com',
]);

const nativeTransport: HttpTransport = {
  supportsEspnLogin: true,
  request(req) {
    if (!NATIVE_HOSTS.has(new URL(req.url).hostname)) return fetchTransport.request(req);
    return EspnNative.request({
      url: req.url,
      method: req.method ?? 'GET',
      headers: req.headers ?? {},
      body: req.body,
    });
  },
};

export function installNativeTransport(): void {
  if (!isNativeApp) return;
  setHttpTransport(nativeTransport);
  document.documentElement.classList.add('native');
}

export function haptic(kind: HapticKind): void {
  if (isNativeApp) void EspnNative.haptic({ kind }).catch(() => {});
}

export interface EspnMembership {
  memberId: string;
  teamId: number;
}

/** Finds the signed-in user's team by asking native code which league member they are. */
export async function findMyMembership(bundle: RawEspnBundle): Promise<EspnMembership | null> {
  if (!isNativeApp) return null;
  const teams: any[] = bundle.league?.teams ?? [];
  const candidates = teams.flatMap((t) => (t.owners ?? []).map(String));
  const { memberId } = await EspnNative.matchMember({ candidates });
  if (!memberId) return null;
  const mine = teams.find((t) => (t.owners ?? []).includes(memberId));
  return mine ? { memberId, teamId: Number(mine.id) } : null;
}

/** Saves a file: Android's "save as" picker in the app, a normal download on the web. */
export async function saveTextFile(fileName: string, text: string): Promise<void> {
  if (isNativeApp) {
    await EspnNative.saveTextFile({ fileName, text });
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
