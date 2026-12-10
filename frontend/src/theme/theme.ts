import { createTheme } from '@mui/material/styles';
import { activityColors, colors, desk, fonts, ideaColors, itemAccents, priorityColors, radii, stickyColors } from './tokens';

declare module '@mui/material/styles' {
  interface Palette {
    desk: { main: string; dot: string; line: string; suggestion: string; imageTint: string };
    chrome: { main: string; text: string; textMuted: string; line: string };
    sticky: typeof stickyColors;
    idea: typeof ideaColors;
    activity: typeof activityColors;
    priority: typeof priorityColors;
    accent: typeof itemAccents;
  }
  interface PaletteOptions {
    desk?: Palette['desk'];
    chrome?: Palette['chrome'];
    sticky?: typeof stickyColors;
    idea?: typeof ideaColors;
    activity?: typeof activityColors;
    priority?: typeof priorityColors;
    accent?: typeof itemAccents;
  }
  interface TypographyVariants {
    display: React.CSSProperties;
    handwriting: React.CSSProperties;
    label: React.CSSProperties;
  }
  interface TypographyVariantsOptions {
    display?: React.CSSProperties;
    handwriting?: React.CSSProperties;
    label?: React.CSSProperties;
  }
}

declare module '@mui/material/Typography' {
  interface TypographyPropsVariantOverrides {
    display: true;
    handwriting: true;
    label: true;
  }
}

const focusRing = {
  outline: `2px solid ${colors.accent}`,
  outlineOffset: 2,
};

export const theme = createTheme({
  // Popups (menus, dialogs, popovers, snackbars, tooltips) must open above the desk's own layers.
  zIndex: {
    modal: desk.layers.overlay + 1_300,
    snackbar: desk.layers.overlay + 1_400,
    tooltip: desk.layers.overlay + 1_500,
  },
  palette: {
    mode: 'light',
    primary: { main: colors.accent, dark: colors.accentDark, light: colors.accentTint, contrastText: '#FFFFFF' },
    error: { main: colors.error },
    text: { primary: colors.ink, secondary: colors.inkMuted },
    background: { default: colors.desk, paper: colors.surface },
    divider: colors.line,
    desk: {
      main: colors.desk,
      dot: colors.deskDot,
      line: colors.line,
      suggestion: colors.suggestionTint,
      imageTint: colors.imageTint,
    },
    chrome: {
      main: colors.chrome,
      text: colors.chromeText,
      textMuted: colors.chromeTextMuted,
      line: colors.chromeLine,
    },
    sticky: stickyColors,
    idea: ideaColors,
    activity: activityColors,
    priority: priorityColors,
    accent: itemAccents,
  },
  shape: { borderRadius: radii.md },
  typography: {
    fontFamily: fonts.body,
    h1: { fontSize: '1.625rem', fontWeight: 700, lineHeight: 1.2 },
    h2: { fontSize: '1.25rem', fontWeight: 700, lineHeight: 1.3 },
    h3: { fontSize: '1rem', fontWeight: 600, lineHeight: 1.4 },
    body1: { fontSize: '0.9375rem', lineHeight: 1.55 },
    body2: { fontSize: '0.8125rem', lineHeight: 1.5 },
    button: { textTransform: 'none', fontWeight: 600 },
    display: { fontSize: 'clamp(2.25rem, 5vw, 3.75rem)', fontWeight: 700, lineHeight: 1.05, letterSpacing: '-0.02em' },
    handwriting: { fontFamily: fonts.handwriting, fontSize: '1.5rem', lineHeight: 1.15, fontWeight: 500 },
    label: {
      fontSize: '0.75rem',
      fontWeight: 600,
      letterSpacing: '0.06em',
      textTransform: 'uppercase',
      lineHeight: 1.4,
    },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { backgroundColor: colors.desk },
        ':focus-visible': focusRing,
      },
    },
    MuiButtonBase: {
      defaultProps: { disableRipple: false },
      styleOverrides: { root: { '&.Mui-focusVisible': focusRing } },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { minHeight: 44, borderRadius: radii.sm } },
    },
    MuiIconButton: {
      styleOverrides: { root: { minWidth: 44, minHeight: 44, borderRadius: radii.sm } },
    },
    MuiTab: {
      styleOverrides: { root: { minHeight: 44, textTransform: 'none', fontWeight: 500 } },
    },
    MuiTypography: {
      defaultProps: {
        variantMapping: { display: 'h1', handwriting: 'p', label: 'span' },
      },
    },
  },
});
