// Scran design tokens. See DESIGN.md for the reasoning behind each choice.
export const colors = {
  ground: '#F3F4F1', // fridge white: cool, slightly green grey
  surface: '#FFFFFF',
  sunk: '#E9EBE6', // inset fields, tracks
  line: '#DADDD6',
  ink: '#1C201E', // cast iron
  inkSoft: '#565C58', // secondary text (AA on ground and surface)
  inkFaint: '#7C827E', // tertiary, large text only
  beet: '#8A1C4A', // beetroot: actions, active state, urgent
  beetDeep: '#6E1239',
  beetWash: '#F6E8EE',
  sticker: '#FFD23F', // reduced-sticker yellow: deals and "use soon" only
  stickerInk: '#3A2E00',
  stickerWash: '#FFF6D6',
  focus: '#1D5FD0',
};

// DM Sans throughout: a plain, open grotesque that stays readable at the small sizes Scran leans on
// (use-by dates, prices, allergen lists). Hierarchy comes from size and weight, not a second face.
export const font = {
  regular: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  semibold: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
  label: 'DMSans_600SemiBold',
  heavy: 'DMSans_700Bold',
};

// Type scale (px). Big steps so hierarchy reads at a glance.
export const type = {
  display: { fontFamily: font.heavy, fontSize: 44, lineHeight: 48, letterSpacing: -1.2 },
  title: { fontFamily: font.heavy, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
  heading: { fontFamily: font.label, fontSize: 21, lineHeight: 27, letterSpacing: -0.3 },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: font.bold, fontSize: 16, lineHeight: 24 },
  small: { fontFamily: font.regular, fontSize: 14, lineHeight: 20 },
  smallStrong: { fontFamily: font.bold, fontSize: 14, lineHeight: 20 },
  tiny: { fontFamily: font.semibold, fontSize: 12, lineHeight: 16 },
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 36, huge: 56 };
export const radius = { sm: 6, md: 10, lg: 16, pill: 999 };

// ---------- Accessibility settings (NFR-5) ----------
// Larger text and higher contrast, chosen on the You screen and kept on this device. They are
// applied here, before any screen renders, so every component picks them up without changes.
export type A11y = { textSize: 'normal' | 'large' | 'larger'; highContrast: boolean };
export const A11Y_KEY = 'scran:a11y';
export const TEXT_SCALE = { normal: 1, large: 1.15, larger: 1.3 } as const;

export function readA11y(): A11y {
  try {
    const raw = (globalThis as any).localStorage?.getItem(A11Y_KEY);
    const v = raw ? JSON.parse(raw) : {};
    return { textSize: v.textSize in TEXT_SCALE ? v.textSize : 'normal', highContrast: Boolean(v.highContrast) };
  } catch {
    return { textSize: 'normal', highContrast: false };
  }
}

export function saveA11y(a: A11y) {
  try {
    (globalThis as any).localStorage?.setItem(A11Y_KEY, JSON.stringify(a));
  } catch {}
}

(function applyA11y() {
  const a = readA11y();
  const k = TEXT_SCALE[a.textSize];
  if (k !== 1) {
    for (const v of Object.values(type) as any[]) {
      v.fontSize = Math.round(v.fontSize * k);
      v.lineHeight = Math.round(v.lineHeight * k);
    }
  }
  if (a.highContrast) {
    // Secondary text becomes near-black, hairlines become visible borders, the page turns white.
    Object.assign(colors, { ground: '#FFFFFF', sunk: '#E2E4DF', line: '#6B716D', inkSoft: '#1C201E', inkFaint: '#3A3F3C', beet: '#6E1239', beetWash: '#F3DCE6' });
  }
})();
