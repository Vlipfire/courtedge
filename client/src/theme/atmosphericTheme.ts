export type ThemeMode = 'light' | 'dark';

export interface AtmosphericPalette {
  id: string;
  label: string;
  light: {
    bg: string;
    washTop: string;
    washMid: string;
    surface: string;
    surfaceSolid: string;
    well: string;
    ink: string;
    inkSecondary: string;
    border: string;
    accent: string;
    accentSoft: string;
    accentInk: string;
  };
  dark: {
    bg: string;
    washTop: string;
    washMid: string;
    surface: string;
    surfaceSolid: string;
    well: string;
    ink: string;
    inkSecondary: string;
    border: string;
    accent: string;
    accentSoft: string;
    accentInk: string;
  };
}

/**
 * Curated Unabridged-inspired warm atmospheric palettes.
 * Each team/sport subtly sets the screen's ambient wash, card warmth, and ink accent —
 * all verified for WCAG AA contrast in both Light (parchment) and Dark (espresso/moss) modes.
 */
const ATMOSPHERIC_PALETTES: AtmosphericPalette[] = [
  // 0: Golden Parchment (directly inspired by The Secret Garden in Unabridged)
  {
    id: 'parchment',
    label: 'Warm Parchment',
    light: {
      bg: '#F4EFE1',
      washTop: '#E8DCAD',
      washMid: '#EFE6C8',
      surface: 'rgba(255, 252, 244, 0.84)',
      surfaceSolid: '#FFFCF4',
      well: '#EFE9D8',
      ink: '#262118',
      inkSecondary: '#5F5544',
      border: 'rgba(66, 54, 34, 0.10)',
      accent: '#544225',
      accentSoft: '#EAE0C5',
      accentInk: '#3D2F18',
    },
    dark: {
      bg: '#191611',
      washTop: '#332A1A',
      washMid: '#241F16',
      surface: 'rgba(38, 33, 25, 0.88)',
      surfaceSolid: '#262119',
      well: '#2F291F',
      ink: '#F5EFE2',
      inkSecondary: '#C2B7A3',
      border: 'rgba(245, 239, 226, 0.10)',
      accent: '#DFC48B',
      accentSoft: 'rgba(223, 196, 139, 0.16)',
      accentInk: '#F0DCB0',
    },
  },
  // 1: Sunlit Terracotta (NBA Hardwood warmth)
  {
    id: 'terracotta',
    label: 'Sunlit Terracotta',
    light: {
      bg: '#F6EFE8',
      washTop: '#EDD2BE',
      washMid: '#F3E3D5',
      surface: 'rgba(255, 252, 249, 0.86)',
      surfaceSolid: '#FFFCF9',
      well: '#F1E6DC',
      ink: '#261D17',
      inkSecondary: '#645246',
      border: 'rgba(84, 48, 28, 0.10)',
      accent: '#9E3E1F',
      accentSoft: '#F5DFD3',
      accentInk: '#7E2E14',
    },
    dark: {
      bg: '#1A1412',
      washTop: '#38221A',
      washMid: '#271B17',
      surface: 'rgba(40, 30, 26, 0.88)',
      surfaceSolid: '#281E1A',
      well: '#322520',
      ink: '#F7EFE9',
      inkSecondary: '#C9B5A8',
      border: 'rgba(247, 239, 233, 0.10)',
      accent: '#E89B7A',
      accentSoft: 'rgba(232, 155, 122, 0.16)',
      accentInk: '#F4BBA1',
    },
  },
  // 2: Botanical Sage (NFL Heritage Turf & Garden)
  {
    id: 'sage',
    label: 'Botanical Sage',
    light: {
      bg: '#EFF3EC',
      washTop: '#CFE0CC',
      washMid: '#E1ECE0',
      surface: 'rgba(252, 254, 251, 0.86)',
      surfaceSolid: '#FCFEFB',
      well: '#E4ECE2',
      ink: '#1B251E',
      inkSecondary: '#4D5E52',
      border: 'rgba(30, 56, 38, 0.10)',
      accent: '#26593F',
      accentSoft: '#D7E8DA',
      accentInk: '#1A442E',
    },
    dark: {
      bg: '#131915',
      washTop: '#1F3226',
      washMid: '#18241C',
      surface: 'rgba(27, 36, 30, 0.88)',
      surfaceSolid: '#1B241E',
      well: '#232F27',
      ink: '#ECF3ED',
      inkSecondary: '#AEC2B3',
      border: 'rgba(236, 243, 237, 0.10)',
      accent: '#8BC9A3',
      accentSoft: 'rgba(139, 201, 163, 0.16)',
      accentInk: '#B2DFC3',
    },
  },
  // 3: Coastal Slate (Editorial Ink & Mist)
  {
    id: 'coastal',
    label: 'Coastal Mist',
    light: {
      bg: '#EFF2F5',
      washTop: '#CEDBE8',
      washMid: '#E1E9F1',
      surface: 'rgba(252, 253, 255, 0.86)',
      surfaceSolid: '#FCFDFF',
      well: '#E4EAF0',
      ink: '#1A222C',
      inkSecondary: '#4D5B6B',
      border: 'rgba(28, 46, 68, 0.10)',
      accent: '#2B517A',
      accentSoft: '#D8E5F2',
      accentInk: '#1D3C5E',
    },
    dark: {
      bg: '#12161C',
      washTop: '#1E2C3B',
      washMid: '#17202B',
      surface: 'rgba(26, 33, 43, 0.88)',
      surfaceSolid: '#1A212B',
      well: '#222B38',
      ink: '#EDF2F7',
      inkSecondary: '#AEBDCD',
      border: 'rgba(237, 242, 247, 0.10)',
      accent: '#91BCE6',
      accentSoft: 'rgba(145, 188, 230, 0.16)',
      accentInk: '#B6D5F2',
    },
  },
  // 4: Plum & Linen (Refined Fig Editorial)
  {
    id: 'fig',
    label: 'Warm Fig',
    light: {
      bg: '#F4EFF2',
      washTop: '#E2CED8',
      washMid: '#ECE0E6',
      surface: 'rgba(254, 252, 253, 0.86)',
      surfaceSolid: '#FEFCFD',
      well: '#EBE3E7',
      ink: '#261C22',
      inkSecondary: '#614F5A',
      border: 'rgba(74, 38, 58, 0.10)',
      accent: '#6F3453',
      accentSoft: '#EBD9E2',
      accentInk: '#54233D',
    },
    dark: {
      bg: '#191317',
      washTop: '#331F2B',
      washMid: '#241820',
      surface: 'rgba(38, 28, 34, 0.88)',
      surfaceSolid: '#261C22',
      well: '#30232B',
      ink: '#F5EEF2',
      inkSecondary: '#C4B0BC',
      border: 'rgba(245, 238, 242, 0.10)',
      accent: '#DBA0BE',
      accentSoft: 'rgba(219, 160, 190, 0.16)',
      accentInk: '#ECC2D7',
    },
  },
];

const THEME_MODE_KEY = 'courtedge_theme_mode_v1';

export function loadThemeMode(): ThemeMode {
  try {
    return localStorage.getItem(THEME_MODE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

/** Deterministically picks a rich atmospheric palette from the active sport + team name/id. */
export function pickAtmosphericPalette(
  sport: 'nba' | 'nfl',
  teamSeed?: string | number | null
): AtmosphericPalette {
  if (!teamSeed) {
    return sport === 'nba' ? ATMOSPHERIC_PALETTES[0] : ATMOSPHERIC_PALETTES[2];
  }
  const str = `${sport}:${teamSeed}`;
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  // Bias NBA toward warm parchment/terracotta/coastal/fig and NFL toward sage/parchment/coastal/terracotta
  const order =
    sport === 'nba'
      ? [0, 1, 3, 4, 2]
      : [2, 0, 3, 1, 4];
  return ATMOSPHERIC_PALETTES[order[hash % order.length]];
}

export function applyAtmosphericTheme(
  palette: AtmosphericPalette,
  mode: ThemeMode
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const t = mode === 'dark' ? palette.dark : palette.light;
  root.dataset.themeMode = mode;
  root.dataset.palette = palette.id;
  root.style.setProperty('--ce-bg', t.bg);
  root.style.setProperty('--ce-wash-top', t.washTop);
  root.style.setProperty('--ce-wash-mid', t.washMid);
  root.style.setProperty('--ce-surface', t.surface);
  root.style.setProperty('--ce-surface-solid', t.surfaceSolid);
  root.style.setProperty('--ce-well', t.well);
  root.style.setProperty('--ce-ink', t.ink);
  root.style.setProperty('--ce-ink-secondary', t.inkSecondary);
  root.style.setProperty('--ce-border', t.border);
  root.style.setProperty('--ce-accent', t.accent);
  root.style.setProperty('--ce-accent-soft', t.accentSoft);
  root.style.setProperty('--ce-accent-ink', t.accentInk);

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t.washTop);
}
