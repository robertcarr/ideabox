/**
 * Design tokens for the Desk direction.
 *
 * Every colour, size and font in the UI comes from here (via the MUI theme).
 * Components must not hard-code colours, spacing or font sizes: see the
 * "Hard UI rules" in ARCHITECTURE.md.
 *
 * Contrast notes (WCAG AA):
 * - ink (#1D2420) on desk (#E7ECE8): 13.6:1
 * - inkMuted (#4E5B54) on surface (#FFFFFF): 7.0:1, on desk: 5.9:1
 * - white on accent (#0F6B5C): 6.4:1
 * - chromeTextMuted (#D5DDD8) on chrome (#1D2420): 11.9:1
 * - ink on every sticky colour: above 10:1
 */
export const colors = {
  ink: '#1D2420',
  inkMuted: '#4E5B54',
  surface: '#FFFFFF',
  desk: '#E7ECE8',
  deskDot: '#C3CDC6',
  line: '#C3CDC6',
  accent: '#0F6B5C',
  accentDark: '#0A4A40',
  accentTint: '#CFE6DF',
  suggestionTint: '#F4FAF8',
  chrome: '#1D2420',
  chromeText: '#FFFFFF',
  chromeTextMuted: '#D5DDD8',
  chromeLine: '#5C6A63',
  error: '#B3261E',
  imageTint: '#DDE4F2',
} as const;

export const stickyColors = {
  yellow: '#FFE48A',
  pink: '#FFC9D6',
  blue: '#BFE0FF',
  green: '#C8EDC0',
} as const;

/** Dot colours used to tell idea tabs apart. Each also differs in lightness. */
export const ideaColors = {
  teal: '#0F6B5C',
  amber: '#F2B84B',
  blue: '#8FB8FF',
  pink: '#E86A92',
} as const;

/**
 * How close an idea is to its target date (src/lib/timeline.ts). Text is at least 5:1 on its chip and
 * on white; bars at least 3:1 on the track (desk). Each state also has an icon and a word, never color alone.
 */
export const targetStatus = {
  onTrack: { label: 'On track', text: '#1E6B43', chip: '#DFF1E6', bar: '#2E8B57' },
  gettingClose: { label: 'Getting close', text: '#7A5200', chip: '#FBEFCF', bar: '#A87400' },
  dueSoon: { label: 'Due soon', text: '#A3400F', chip: '#FBE3D5', bar: '#C8511A' },
  overdue: { label: 'Overdue', text: '#B3261E', chip: '#F8DEDC', bar: '#B3261E' },
} as const;
export type TargetStatus = keyof typeof targetStatus;

export const fonts = {
  body: '"DM Sans", system-ui, sans-serif',
  handwriting: '"Caveat", cursive',
} as const;

export const radii = {
  sm: 6,
  md: 10,
  lg: 16,
} as const;

/** Desk geometry, in CSS pixels. */
export const desk = {
  width: 2400,
  height: 1600,
  dotSpacing: 24,
  /**
   * Nothing is placed left of this, so the desk toolbar (which floats over the desk's left edge)
   * never covers an item's handle. On a grid line (dots sit at dotSpacing / 2 + n × dotSpacing).
   */
  toolbarGutter: 84,
  keyboardStep: 8,
  keyboardBigStep: 40,
  /** Narrowest and widest a person can resize an item to, and the step for keyboard resizing. */
  itemMinWidth: 160,
  itemMaxWidth: 1200,
  resizeStep: 24,
  /**
   * Stacking on the desk. Items use their own z (it grows as items are brought to the front);
   * a dragged item goes above them, and the desk's toolbar, assistant bar and notices above that.
   * Menus, dialogs and tooltips go above all of these (theme.zIndex).
   */
  layers: { dragging: 10_000, overlay: 20_000 },
  itemWidth: {
    note: 360,
    sticky: 200,
    image: 260,
    todos: 320,
    goal: 300,
    reminder: 280,
    sheet: 520,
    embed: 600,
    folder: 380,
    link: 300,
    collection: 140,
  },
  /** Rolled-up items: at most this wide, and about this tall (for tidy layouts). */
  collapsedMaxWidth: 300,
  collapsedHeight: 96,
  /** Width of a desk folder while it is open and listing its contents. */
  collectionOpenWidth: 320,
  /** Indent per level in folder trees. */
  treeIndent: 20,
  /** Tallest a folder tree grows before it scrolls. */
  treeMaxHeight: 320,
  /** Height of an embedded Google Sheet. */
  embedHeight: 380,
  stickyMinHeight: 160,
  /** Longest edge, in px, that pasted images are scaled down to before saving. */
  maxImageEdge: 1000,
} as const;

/**
 * Activity sparklines on Home: one teal hue, two steps. Validated with the dataviz
 * skill's script against the card surface (#FFFFFF): both >= 3:1, ΔE 16.9 apart.
 */
export const activityColors = {
  past: '#6F958B',
  current: colors.accent,
} as const;

/**
 * Colors people give desk items to group and highlight them: a strong outline and a tinted top bar.
 * Validated with the dataviz palette checks (all pairs, on the desk surface): every outline is at
 * least 3:1 against the desk and white; colorblind separation is 7.5 (deutan, green and red), so
 * each color is always paired with its name (menu, accessible label). Ink on every bar tint: 11:1+,
 * muted ink 5:1+.
 */
export const itemAccents = {
  red: { name: 'Red', line: '#B32517', bar: '#F0D3D1' },
  gold: { name: 'Gold', line: '#A1790C', bar: '#ECE4CE' },
  green: { name: 'Green', line: '#236E44', bar: '#D3E2DA' },
  blue: { name: 'Blue', line: '#3E8CC9', bar: '#D8E8F4' },
  purple: { name: 'Purple', line: '#715391', bar: '#E3DDE9' },
  pink: { name: 'Pink', line: '#D45C91', bar: '#F6DEE9' },
} as const;

export type ItemAccent = keyof typeof itemAccents;
export const ITEM_ACCENTS = Object.keys(itemAccents) as ItemAccent[];

/**
 * Idea priority. Always shown with its word, never colour alone.
 * Contrast on white: high 6.5:1, medium 6.6:1, low 7.0:1.
 */
export const priorityColors = {
  high: colors.error,
  medium: '#8A5300',
  low: colors.inkMuted,
} as const;

export const MAX_IDEA_DESCRIPTION = 280;

/** Marketing homepage layout. */
export const landing = {
  maxWidth: 1180,
  /** The animated desk illustration in the hero. */
  heroDesk: { width: 560, height: 440 },
} as const;

/**
 * Admin charts. One series: the accent teal (bars), with the de-emphasis step for sparklines.
 * Account states (the plan-mix bar), in this fixed order. Validated with the dataviz skill's script
 * (light, on white): all checks pass; worst adjacent colorblind ΔE 17.0. Three sit below 3:1 against
 * white, so the bar always prints its shares, has a legend and a table view.
 */
export const chartColors = {
  series: colors.accent,
  seriesMuted: '#6F958B',
  grid: '#E3E8E5',
  states: {
    paid: '#00a888',
    comped: '#257de0',
    trial: '#f2a600',
    free: '#ee7fac',
  },
} as const;

export type StickyColor = keyof typeof stickyColors;
export type IdeaColor = keyof typeof ideaColors;
