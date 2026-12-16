import CloseIcon from '@mui/icons-material/Close';
import { Box, Button, GlobalStyles, IconButton, Paper, Popper, Stack, Typography, type PopperPlacementType } from '@mui/material';
import { useEffect, useId, useState } from 'react';
import { useTour } from '../../hooks/tour';

interface Step {
  /** The `data-tour` mark of the element the step points at. */
  anchor: string;
  title: string;
  text: string;
  placement: PopperPlacementType;
}

const TOUR_STEPS: Step[] = [
  {
    anchor: 'desk-toolbar',
    title: 'Add to your desk',
    text: 'Add notes, to-dos, goals, sketches and more from here. You can also paste text, pictures or links straight onto the desk.',
    placement: 'right-start',
  },
  {
    anchor: 'card-header',
    title: 'Work with a card',
    text: 'Drag a card by its title bar to move it, and click its name to rename it. The ✨ button asks the AI about just that card.',
    placement: 'bottom-start',
  },
  {
    anchor: 'assistant-bar',
    title: 'Ask about this idea',
    text: 'Ask anything about the whole idea here. The AI can add suggestions to your desk for you to keep or discard.',
    placement: 'top',
  },
  {
    anchor: 'idea-tabs',
    title: 'One tab per idea',
    text: 'Each idea has its own tab, and Home shows them all. This demo idea is yours to explore; delete it whenever you like.',
    placement: 'bottom-start',
  },
];

/** How long a step waits for its element (e.g. while the desk loads) before it is passed over. */
const FIND = { everyMs: 250, tries: 20 };

/**
 * The first-visit tour: a few small notes, each pointing at one part of the screen. It never blocks
 * the page (no dimming, nothing to dismiss before working), and Skip tour or Escape ends it.
 */
export function FirstRunTour() {
  const tour = useTour();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const titleId = useId();
  const textId = useId();
  const step = TOUR_STEPS[tour.step];
  const last = tour.step === TOUR_STEPS.length - 1;

  // Find the step's element, outline it, and bring it into view; pass over steps whose element is not on screen.
  useEffect(() => {
    if (!tour.active || !step) {
      setAnchor(null);
      return;
    }
    let tries = 0;
    let found: HTMLElement | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      found = document.querySelector<HTMLElement>(`[data-tour="${step.anchor}"]`);
      if (found) {
        found.setAttribute('data-tour-active', '');
        found.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        setAnchor(found);
      } else if (++tries < FIND.tries) {
        timer = setTimeout(look, FIND.everyMs);
      } else if (last) {
        tour.end();
      } else {
        tour.goTo(tour.step + 1);
      }
    };
    look();
    return () => {
      clearTimeout(timer);
      found?.removeAttribute('data-tour-active');
      setAnchor(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run per step, not when the tour object changes
  }, [tour.active, tour.step]);

  useEffect(() => {
    if (!tour.active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') tour.end();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [tour]);

  if (!tour.active || !step) return null;

  return (
    <>
      <GlobalStyles
        styles={(theme) => ({
          '[data-tour-active]': { outline: `3px solid ${theme.palette.primary.main}`, outlineOffset: 3 },
          // The tabs sit on the dark top bar, where the usual outline would hardly show.
          '[data-tour="idea-tabs"][data-tour-active]': { outlineColor: theme.palette.chrome.text, outlineOffset: -3 },
        })}
      />
      <Popper
        open={Boolean(anchor)}
        anchorEl={anchor}
        placement={step.placement}
        modifiers={[{ name: 'offset', options: { offset: [0, 14] } }, { name: 'flip' }, { name: 'preventOverflow', options: { padding: 12 } }]}
        sx={{ zIndex: (theme) => theme.zIndex.modal - 50 }}
      >
        <Paper role="dialog" aria-modal="false" aria-labelledby={titleId} aria-describedby={textId} elevation={8} sx={{ width: 320, maxWidth: 'calc(100vw - 24px)', p: 2, borderRadius: 2 }}>
          <Stack spacing={1}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
                Tour · {tour.step + 1} of {TOUR_STEPS.length}
              </Typography>
              <IconButton size="small" aria-label="Close tour" onClick={tour.end} sx={{ mr: -0.75 }}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </Stack>
            <Typography id={titleId} variant="h3" component="h2">
              {step.title}
            </Typography>
            <Typography id={textId} variant="body2">
              {step.text}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', pt: 0.5 }}>
              <Button size="small" color="inherit" onClick={tour.end} sx={{ color: 'text.secondary' }}>
                Skip tour
              </Button>
              <Box sx={{ flex: 1 }} />
              {tour.step > 0 && (
                <Button size="small" onClick={() => tour.goTo(tour.step - 1)}>
                  Back
                </Button>
              )}
              <Button key={tour.step} size="small" variant="contained" autoFocus onClick={() => (last ? tour.end() : tour.goTo(tour.step + 1))}>
                {last ? 'Done' : 'Next'}
              </Button>
            </Stack>
          </Stack>
        </Paper>
      </Popper>
    </>
  );
}
