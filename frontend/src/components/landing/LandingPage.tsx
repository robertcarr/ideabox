import AutoAwesomeIcon from '@mui/icons-material/AutoAwesomeOutlined';
import ContentPasteIcon from '@mui/icons-material/ContentPasteOutlined';
import DashboardIcon from '@mui/icons-material/DashboardCustomizeOutlined';
import GroupsIcon from '@mui/icons-material/GroupsOutlined';
import LightbulbIcon from '@mui/icons-material/Lightbulb';
import { Box, Button, Stack, Typography } from '@mui/material';
import { useEffect } from 'react';
import { trackPage } from '../../lib/analytics';
import type { ReactNode } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { landing } from '../../theme/tokens';
import { HeroDesk } from './HeroDesk';
import { brand } from '../../config/brand';
import { TRIAL_DAYS } from '../../config/plans';
import { Pricing } from './Pricing';
import { Showcase } from './Showcase';

const FEATURES: { icon: ReactNode; title: string; body: string }[] = [
  {
    icon: <DashboardIcon />,
    title: 'A desk for every idea',
    body: 'Each idea gets its own tab and its own desk. Pin notes, sketches, to-dos, goals and reminders, and arrange them however you think.',
  },
  {
    icon: <ContentPasteIcon />,
    title: 'Paste anything',
    body: 'Screenshots, photos, links, spreadsheets, whole folders of files. Drop it on the desk and it lands where you put it.',
  },
  {
    icon: <AutoAwesomeIcon />,
    title: 'An AI that asks first',
    body: 'Ask for feedback on a sticky note, a timeline from your to-dos, or a tidy desk. Every change arrives as a suggestion you keep or discard.',
  },
  {
    icon: <GroupsIcon />,
    title: 'Better together',
    body: 'Invite people to view or edit, share single ideas with a team, and see each other’s changes as they happen.',
  },
];

const STEPS = [
  { title: 'Start an idea', body: 'Give it a name. It gets its own tab and an empty desk.' },
  { title: 'Throw everything on the desk', body: 'Notes, images, links, to-dos. Messy is fine; that is what desks are for.' },
  { title: 'Think it through with AI', body: 'Ask about one item or the whole desk, and keep what helps.' },
];

function Logo() {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
      <Box sx={{ width: 36, height: 36, borderRadius: 2, bgcolor: 'primary.main', color: 'primary.contrastText', display: 'grid', placeItems: 'center' }}>
        <LightbulbIcon fontSize="small" aria-hidden="true" />
      </Box>
      <Typography component="span" variant="h2">
        {brand.name}
      </Typography>
    </Stack>
  );
}

/** Sign-up buttons: start the trial through sign-in, or (without sign-in configured) open the app. */
function CallToAction({ align = 'flex-start', onDark = false }: { align?: 'flex-start' | 'center'; onDark?: boolean }) {
  const { status, googleEnabled, signIn } = useAuth();
  const local = status === 'disabled';
  return (
    <Stack spacing={1.5} sx={{ alignItems: align }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ width: { xs: '100%', sm: 'auto' } }}>
        {local ? (
          <Button variant="contained" size="large" href="/">
            Open the app
          </Button>
        ) : (
          <>
            <Button variant="contained" size="large" onClick={() => signIn()}>
              Start free for {TRIAL_DAYS} days
            </Button>
            {googleEnabled && (
              <Button
                variant="outlined"
                size="large"
                onClick={() => signIn('Google')}
                sx={onDark ? { color: 'chrome.text', borderColor: 'chrome.line', '&:hover': { borderColor: 'chrome.text' } } : { bgcolor: 'background.paper' }}
              >
                Continue with Google
              </Button>
            )}
          </>
        )}
      </Stack>
      <Typography variant="body2" sx={{ color: onDark ? 'chrome.textMuted' : 'text.secondary' }}>
        No credit card needed. Monthly or yearly plans after your trial. Cancel anytime.
      </Typography>
    </Stack>
  );
}

const YEAR = new Date().getFullYear();

const section = { maxWidth: landing.maxWidth, mx: 'auto', px: { xs: 2.5, md: 4 } } as const;

/** The public homepage: what the product is, and a way in. */
export function LandingPage() {
  const { status, signIn } = useAuth();
  useEffect(() => trackPage('homepage'), []);

  return (
    <Box sx={{ bgcolor: 'background.default', minHeight: '100vh' }}>
      <Box component="header" sx={{ ...section, py: 2.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Logo />
        <Stack direction="row" spacing={1}>
          <Button href="#pricing" color="inherit">
            Pricing
          </Button>
          {status === 'disabled' ? (
            <Button href="/" color="inherit">
              Open the app
            </Button>
          ) : (
            <Button color="inherit" onClick={() => signIn()}>
              Sign in
            </Button>
          )}
        </Stack>
      </Box>

      <Box component="main">
        {/* Hero */}
        <Stack
          component="section"
          aria-labelledby="hero-title"
          direction={{ xs: 'column', md: 'row' }}
          spacing={{ xs: 5, md: 6 }}
          sx={{ ...section, pt: { xs: 4, md: 8 }, pb: { xs: 8, md: 12 }, alignItems: 'center' }}
        >
          <Stack spacing={3} sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="label" sx={{ color: 'primary.dark' }}>
              For inventors, makers and founders
            </Typography>
            <Typography id="hero-title" variant="display">
              Every big idea starts on a{' '}
              <Box component="span" sx={{ typography: 'handwriting', fontSize: '1.15em', color: 'primary.main', whiteSpace: 'nowrap' }}>
                messy desk.
              </Box>
            </Typography>
            <Typography sx={{ fontSize: '1.125rem', color: 'text.secondary', maxWidth: 520 }}>
              {brand.name} gives each idea its own desk for notes, sketches, links and to-dos, with an AI partner that helps you think it through.
            </Typography>
            <CallToAction />
            <Typography sx={{ typography: 'handwriting', fontSize: '1.5rem', color: 'primary.dark', transform: 'rotate(-1.5deg)', transformOrigin: 'left' }}>
              Built by dreamers, for dreamers.
            </Typography>
          </Stack>
          <Box sx={{ flex: 1.1, width: '100%', minWidth: 0 }}>
            <HeroDesk />
          </Box>
        </Stack>

        <Showcase />

        {/* Features */}
        <Box component="section" aria-labelledby="features-title" sx={{ bgcolor: 'background.paper', borderBlock: 1, borderColor: 'desk.line', py: { xs: 8, md: 10 } }}>
          <Box sx={section}>
            <Typography id="features-title" variant="h1" component="h2" sx={{ fontSize: '2rem', mb: 1 }}>
              Everything about an idea, in one place
            </Typography>
            <Typography color="text.secondary" sx={{ fontSize: '1.0625rem', mb: 5, maxWidth: 620 }}>
              Not another notes app. A visual workspace that grows with the idea, from first spark to business plan.
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' }, gap: 3 }}>
              {FEATURES.map((f) => (
                <Stack key={f.title} spacing={1.5} sx={{ p: 3, borderRadius: 3, border: 1, borderColor: 'desk.line', bgcolor: 'background.default' }}>
                  <Box aria-hidden="true" sx={{ width: 44, height: 44, borderRadius: 2, bgcolor: 'primary.light', color: 'primary.dark', display: 'grid', placeItems: 'center' }}>
                    {f.icon}
                  </Box>
                  <Typography variant="h3" component="h3" sx={{ fontSize: '1.125rem' }}>
                    {f.title}
                  </Typography>
                  <Typography color="text.secondary">{f.body}</Typography>
                </Stack>
              ))}
            </Box>
          </Box>
        </Box>

        {/* How it works */}
        <Box component="section" aria-labelledby="steps-title" sx={{ ...section, py: { xs: 8, md: 10 } }}>
          <Typography id="steps-title" variant="h1" component="h2" sx={{ fontSize: '2rem', mb: 5 }}>
            From spark to plan in three steps
          </Typography>
          <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' }, gap: 4 }}>
            {STEPS.map((step, n) => (
              <Stack component="li" key={step.title} direction="row" spacing={2}>
                <Box
                  aria-hidden="true"
                  sx={{ flexShrink: 0, width: 48, height: 48, borderRadius: '50%', bgcolor: n === 2 ? 'sticky.blue' : n === 1 ? 'sticky.pink' : 'sticky.yellow', display: 'grid', placeItems: 'center', typography: 'handwriting', fontSize: '1.75rem' }}
                >
                  {n + 1}
                </Box>
                <Stack spacing={0.5}>
                  <Typography variant="h3" component="h3" sx={{ fontSize: '1.125rem' }}>
                    {step.title}
                  </Typography>
                  <Typography color="text.secondary">{step.body}</Typography>
                </Stack>
              </Stack>
            ))}
          </Box>
        </Box>

        <Pricing local={status === 'disabled'} onStart={() => signIn()} />

        {/* Closing call to action */}
        <Box component="section" aria-labelledby="cta-title" sx={{ bgcolor: 'chrome.main', color: 'chrome.text', py: { xs: 8, md: 10 } }}>
          <Stack spacing={3} sx={{ ...section, alignItems: 'center', textAlign: 'center' }}>
            <Typography id="cta-title" variant="display" component="h2" sx={{ fontSize: 'clamp(1.75rem, 4vw, 2.75rem)', maxWidth: 720 }}>
              Your next big idea deserves a better home than a notes app.
            </Typography>
            <CallToAction align="center" onDark />
          </Stack>
        </Box>
      </Box>

      <Box component="footer" sx={{ ...section, py: 4, display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', justifyContent: 'space-between' }}>
        <Logo />
        <Typography variant="body2" color="text.secondary">
          © {YEAR} {brand.name}
        </Typography>
      </Box>
    </Box>
  );
}
