import CheckIcon from '@mui/icons-material/Check';
import { Box, Chip, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { brand } from '../../config/brand';

/**
 * Real screenshots of the app on the homepage (frontend/public/screens, made by
 * scripts/capture_screens.mjs and scripts/build_screens.sh from the demo desk).
 */
const SHOTS = {
  desk: { src: '/screens/desk.webp', width: 2400, height: 1500 },
  ai: { src: '/screens/ai-panel.webp', width: 900, height: 1356 },
  plan: { src: '/screens/plan.webp', width: 1800, height: 628 },
};

/** Fade up into place; still for people who prefer less motion. */
const arrive = {
  '@media (prefers-reduced-motion: no-preference)': {
    animation: 'showcase-arrive 700ms ease-out both',
    '@keyframes showcase-arrive': { from: { opacity: 0, transform: 'translateY(18px)' }, to: { opacity: 1, transform: 'none' } },
  },
};

function Shot({ shot, alt, frame = false, maxWidth }: { shot: (typeof SHOTS)[keyof typeof SHOTS]; alt: string; frame?: boolean; maxWidth?: number }) {
  const img = (
    <Box
      component="img"
      src={shot.src}
      width={shot.width}
      height={shot.height}
      alt={alt}
      loading="lazy"
      decoding="async"
      sx={{ display: 'block', width: '100%', height: 'auto' }}
    />
  );
  return (
    <Box
      sx={{
        width: '100%',
        maxWidth,
        mx: 'auto',
        borderRadius: 3,
        overflow: 'hidden',
        border: 1,
        borderColor: 'desk.line',
        bgcolor: 'background.paper',
        boxShadow: '0 24px 60px -20px rgba(16, 40, 34, 0.35)',
        '&:hover': { boxShadow: '0 30px 70px -20px rgba(16, 40, 34, 0.45)' },
        '@media (prefers-reduced-motion: no-preference)': {
          ...arrive['@media (prefers-reduced-motion: no-preference)'],
          transition: 'transform 300ms ease, box-shadow 300ms ease',
          '&:hover': { transform: 'translateY(-4px)' },
        },
      }}
    >
      {frame && (
        // A browser window's top bar, so the big shot reads as "the app" at a glance.
        <Stack direction="row" spacing={0.75} aria-hidden="true" sx={{ alignItems: 'center', px: 1.5, py: 1, bgcolor: 'chrome.main' }}>
          {['#ff5f57', '#febc2e', '#28c840'].map((c) => (
            <Box key={c} sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: c }} />
          ))}
          <Box sx={{ flex: 1, display: 'flex', justifyContent: 'center' }}>
            <Box sx={{ px: 2, py: 0.25, borderRadius: 1, bgcolor: 'rgba(255,255,255,0.1)', color: 'chrome.textMuted', typography: 'caption' }}>floatyard.net</Box>
          </Box>
        </Stack>
      )}
      {img}
    </Box>
  );
}

function Feature({ eyebrow, title, body, points, image, flip = false }: { eyebrow: string; title: string; body: string; points: string[]; image: ReactNode; flip?: boolean }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: flip ? '6fr 5fr' : '5fr 6fr' }, gap: { xs: 4, md: 7 }, alignItems: 'center' }}>
      <Box sx={{ order: { xs: 1, md: flip ? 2 : 1 } }}>{image}</Box>
      <Stack spacing={2} sx={{ order: { xs: 2, md: flip ? 1 : 2 } }}>
        <Chip label={eyebrow} color="primary" size="small" sx={{ alignSelf: 'flex-start', fontWeight: 700 }} />
        <Typography variant="h1" component="h3" sx={{ fontSize: { xs: '1.6rem', md: '2rem' } }}>
          {title}
        </Typography>
        <Typography color="text.secondary" sx={{ fontSize: '1.0625rem' }}>
          {body}
        </Typography>
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1 }}>
          {points.map((p) => (
            <Stack component="li" key={p} direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
              <CheckIcon fontSize="small" color="primary" aria-hidden="true" sx={{ mt: 0.3 }} />
              <Typography>{p}</Typography>
            </Stack>
          ))}
        </Box>
      </Stack>
    </Box>
  );
}

/** "See it in action": the whole desk, then a closer look at the AI coach and at project plans. */
export function Showcase() {
  return (
    <Box component="section" aria-labelledby="showcase-title" sx={{ py: { xs: 8, md: 11 }, overflow: 'hidden' }}>
      <Stack spacing={{ xs: 8, md: 12 }} sx={{ maxWidth: 1180, mx: 'auto', px: { xs: 2.5, md: 4 } }}>
        <Stack spacing={4} sx={{ alignItems: 'center', textAlign: 'center' }}>
          <Stack spacing={1.5} sx={{ alignItems: 'center', maxWidth: 680 }}>
            <Typography variant="handwriting" sx={{ fontSize: '1.75rem', color: 'primary.main' }}>
              See it in action
            </Typography>
            <Typography id="showcase-title" variant="h1" component="h2" sx={{ fontSize: { xs: '2rem', md: '2.5rem' } }}>
              Your whole idea on one desk
            </Typography>
            <Typography color="text.secondary" sx={{ fontSize: '1.125rem' }}>
              Notes, sticky notes, to-dos, goals, budgets, links and sketches, side by side, the way you think. Every idea gets its own desk in its own
              tab.
            </Typography>
          </Stack>
          <Shot
            shot={SHOTS.desk}
            frame
            alt={`A ${brand.name} desk for a solar backpack idea: a pitch note, sticky notes, a to-do list, a reminder, a parts budget, a goal and a website link, with the AI assistant bar at the bottom.`}
          />
        </Stack>

        <Feature
          eyebrow="AI coach"
          title="An AI coach on every card"
          body="Click ✨ on any card and ask. The coach reads that card and the rest of your desk, then answers with points you can pin to the desk or turn into to-dos."
          points={['Feedback, risks, next steps, or your own questions', 'Ask about the whole idea from the bar at the bottom', 'Suggestions land on your desk for you to keep or discard']}
          image={
            <Shot
              shot={SHOTS.ai}
              maxWidth={460}
              alt="The AI panel on a note, listing risks in the pitch: battery certification, margins, solar output in shade, and two open questions."
            />
          }
        />

        <Feature
          flip
          eyebrow="Project plans"
          title="Plan it on a timeline"
          body="When an idea turns into a project, lay out the steps as a Gantt chart: drag tasks to change dates, link the ones that wait on each other, and watch progress fill in."
          points={['Tasks, milestones and dependencies', 'The card on your desk shows what is next and what is late', 'The AI reads your plan and can draft one for you']}
          image={
            <Shot shot={SHOTS.plan} alt="A project plan called Road to launch as a Gantt chart: research, prototype, fabric, field test and pricing tasks across January, linked by arrows, with progress shaded." />
          }
        />
      </Stack>
    </Box>
  );
}
