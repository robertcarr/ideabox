import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CheckBoxIcon from '@mui/icons-material/CheckBox';
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';
import LightbulbIcon from '@mui/icons-material/LightbulbOutlined';
import NearMeIcon from '@mui/icons-material/NearMe';
import { Box, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { useElementWidth } from '../../hooks/useElementWidth';
import { desk, landing, radii } from '../../theme/tokens';
import { brand } from '../../config/brand';

/** Gentle bobbing, each piece a little out of step; nothing moves for people who ask for reduced motion. */
const motion = (delay: number, distance = 6, seconds = 6) => ({
  '@keyframes heroFloat': {
    '0%, 100%': { translate: '0 0' },
    '50%': { translate: `0 -${distance}px` },
  },
  animation: `heroFloat ${seconds}s ease-in-out ${delay}s infinite`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

function Piece({ sx, children }: { sx: object; children: ReactNode }) {
  return <Box sx={{ position: 'absolute', ...sx }}>{children}</Box>;
}

function Line({ width }: { width: string }) {
  return <Box sx={{ height: 8, width, borderRadius: 1, bgcolor: 'desk.main' }} />;
}

/**
 * The homepage's hero graphic: a small Ideaboard desk drawn with the product's own
 * pieces (a note, stickies, a sketch, a to-do list and an AI suggestion).
 */
export function HeroDesk() {
  // Drawn at one design size and scaled as a whole, so it looks the same on a phone and a monitor.
  const { width: W, height: H } = landing.heroDesk;
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const scale = width ? width / W : 1;
  return (
    <Box
      ref={ref}
      role="img"
      aria-label={`A desk in ${brand.name} with a note, sticky notes, a sketch, a to-do list and an AI suggestion`}
      sx={{
        position: 'relative',
        width: '100%',
        maxWidth: W,
        aspectRatio: `${W} / ${H}`,
        mx: 'auto',
        borderRadius: `${radii.lg * 1.5}px`,
        border: 1,
        borderColor: 'desk.line',
        bgcolor: 'desk.main',
        backgroundImage: (t) => `radial-gradient(${t.palette.desk.dot} 1.2px, transparent 1.2px)`,
        backgroundSize: `${desk.dotSpacing}px ${desk.dotSpacing}px`,
        overflow: 'hidden',
        boxShadow: 8,
      }}
    >
      <Box
        aria-hidden="true"
        sx={{ position: 'absolute', top: 0, left: 0, width: W, height: H, transform: `scale(${scale})`, transformOrigin: 'top left' }}
      >
        {/* Note */}
        <Piece sx={{ top: '7%', left: '5%', width: '42%', ...motion(0) }}>
          <Stack spacing={1} sx={{ bgcolor: 'background.paper', borderRadius: `${radii.md}px`, border: 1, borderColor: 'desk.line', p: 2, boxShadow: 2 }}>
            <Typography variant="label" color="text.secondary">
              Note
            </Typography>
            <Typography variant="h3">The pitch</Typography>
            <Line width="100%" />
            <Line width="88%" />
            <Line width="64%" />
          </Stack>
        </Piece>

        {/* Stickies */}
        <Piece sx={{ top: '6%', right: '7%', width: '30%', rotate: '4deg', ...motion(0.8, 8) }}>
          <Box sx={{ bgcolor: 'sticky.yellow', p: 1.5, aspectRatio: '1 / 0.85', boxShadow: 3 }}>
            <Typography variant="handwriting">What if it folds flat?</Typography>
          </Box>
        </Piece>
        <Piece sx={{ bottom: '9%', left: '4%', width: '25%', rotate: '-5deg', ...motion(1.6, 7) }}>
          <Box sx={{ bgcolor: 'sticky.pink', p: 1.5, aspectRatio: '1 / 0.9', boxShadow: 3 }}>
            <Typography variant="handwriting">Ask Dana about fabric!</Typography>
          </Box>
        </Piece>

        {/* Sketch */}
        <Piece sx={{ top: '47%', left: '33%', width: '27%', rotate: '-2deg', ...motion(2.4, 5) }}>
          <Box sx={{ bgcolor: 'background.paper', p: 1, pb: 0.5, boxShadow: 3 }}>
            <Box sx={{ aspectRatio: '4 / 3', bgcolor: 'desk.imageTint', display: 'grid', placeItems: 'center', color: 'idea.amber' }}>
              <LightbulbIcon sx={{ fontSize: 48 }} />
            </Box>
            <Typography variant="handwriting" sx={{ fontSize: '1.125rem' }}>
              sketch v2
            </Typography>
          </Box>
        </Piece>

        {/* To-dos */}
        <Piece sx={{ bottom: '4%', right: '6%', width: '33%', ...motion(1.2, 6) }}>
          <Stack spacing={0.75} sx={{ bgcolor: 'background.paper', borderRadius: `${radii.md}px`, border: 1, borderColor: 'desk.line', p: 1.5, boxShadow: 2 }}>
            <Typography variant="label" color="text.secondary">
              To-dos
            </Typography>
            {[
              ['Order parts', true],
              ['First prototype', false],
              ['Price it', false],
            ].map(([text, done]) => (
              <Stack key={text as string} direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                {done ? <CheckBoxIcon fontSize="small" color="primary" /> : <CheckBoxOutlineBlankIcon fontSize="small" sx={{ color: 'text.secondary' }} />}
                <Typography variant="body2" sx={{ textDecoration: done ? 'line-through' : 'none', color: done ? 'text.secondary' : 'text.primary' }}>
                  {text}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </Piece>

        {/* AI suggestion, popping in and out */}
        <Piece
          sx={{
            top: '33%',
            right: '3%',
            width: '40%',
            '@keyframes heroSuggest': {
              '0%, 12%': { opacity: 0, scale: '0.9' },
              '20%, 85%': { opacity: 1, scale: '1' },
              '93%, 100%': { opacity: 0, scale: '0.95' },
            },
            animation: 'heroSuggest 7s ease-in-out 1s infinite',
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          }}
        >
          <Stack spacing={1} sx={{ bgcolor: 'desk.suggestion', border: 2, borderStyle: 'dashed', borderColor: 'primary.main', borderRadius: `${radii.md}px`, p: 1.5, boxShadow: 4 }}>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', color: 'primary.dark' }}>
              <AutoAwesomeIcon fontSize="small" />
              <Typography variant="label">Assistant</Typography>
            </Stack>
            <Typography variant="body2">I found 3 open questions. Turn them into to-dos?</Typography>
            <Stack direction="row" spacing={1}>
              <Box sx={{ bgcolor: 'primary.main', color: 'primary.contrastText', borderRadius: `${radii.sm}px`, px: 1.5, py: 0.5, typography: 'body2', fontWeight: 600 }}>Keep</Box>
              <Box sx={{ border: 1, borderColor: 'desk.line', bgcolor: 'background.paper', borderRadius: `${radii.sm}px`, px: 1.5, py: 0.5, typography: 'body2' }}>Discard</Box>
            </Stack>
          </Stack>
        </Piece>

        {/* A pointer heading for "Keep" */}
        <Piece
          sx={{
            top: '54%',
            right: '30%',
            color: 'text.primary',
            '@keyframes heroPointer': {
              '0%, 20%': { translate: '40px 50px', opacity: 0 },
              '35%, 70%': { translate: '0 0', opacity: 1 },
              '85%, 100%': { translate: '0 0', opacity: 0 },
            },
            animation: 'heroPointer 7s ease-in-out 1s infinite',
            '@media (prefers-reduced-motion: reduce)': { animation: 'none', opacity: 0 },
          }}
        >
          <NearMeIcon sx={{ fontSize: 28, rotate: '-90deg' }} />
        </Piece>
      </Box>
    </Box>
  );
}
