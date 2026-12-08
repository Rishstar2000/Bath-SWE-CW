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

// Two faces, both chosen for the job (see DESIGN.md):
// Atkinson Hyperlegible Next for reading: drawn by the Braille Institute so 1/l/I and 0/O never
// blur, which matters on use-by dates, prices and allergen lists.
// Barlow Semi Condensed for headings and big numbers: the narrow, bold voice of a shelf-edge label.
export const font = {
  regular: 'AtkinsonHyperlegibleNext_400Regular',
  medium: 'AtkinsonHyperlegibleNext_500Medium',
  semibold: 'AtkinsonHyperlegibleNext_600SemiBold',
  bold: 'AtkinsonHyperlegibleNext_700Bold',
  label: 'BarlowSemiCondensed_600SemiBold',
  heavy: 'BarlowSemiCondensed_700Bold',
};

// Type scale (px). Big steps so hierarchy reads at a glance.
export const type = {
  display: { fontFamily: font.heavy, fontSize: 46, lineHeight: 46, letterSpacing: -0.6 },
  title: { fontFamily: font.heavy, fontSize: 32, lineHeight: 34, letterSpacing: -0.3 },
  heading: { fontFamily: font.label, fontSize: 22, lineHeight: 26, letterSpacing: -0.1 },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: font.bold, fontSize: 16, lineHeight: 24 },
  small: { fontFamily: font.regular, fontSize: 14, lineHeight: 20 },
  smallStrong: { fontFamily: font.bold, fontSize: 14, lineHeight: 20 },
  tiny: { fontFamily: font.semibold, fontSize: 12, lineHeight: 16 },
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 36, huge: 56 };
export const radius = { sm: 6, md: 10, lg: 16, pill: 999 };
