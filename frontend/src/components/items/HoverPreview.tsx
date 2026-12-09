import { Box, Tooltip } from '@mui/material';
import type { ReactElement } from 'react';

interface Props {
  /** The picture to show larger. Nothing is shown while it is missing. */
  src: string | undefined;
  /** The element that shows the preview on hover or keyboard focus. Must accept a ref. */
  children: ReactElement;
}

/**
 * Shows a picture larger while the pointer rests on it (or it has keyboard focus).
 * Escape or moving away closes it. The preview repeats what is already on screen,
 * so it is hidden from screen readers.
 */
export function HoverPreview({ src, children }: Props) {
  if (!src) return children;
  return (
    <Tooltip
      title={
        <Box
          component="img"
          src={src}
          alt=""
          aria-hidden="true"
          sx={{ display: 'block', maxWidth: 'min(640px, 80vw)', maxHeight: '70vh', objectFit: 'contain', borderRadius: 1 }}
        />
      }
      // Keep the child's own accessible name (the preview only repeats what is on screen).
      describeChild
      enterDelay={350}
      enterNextDelay={150}
      placement="right"
      slotProps={{ tooltip: { sx: { bgcolor: 'background.paper', p: 0.5, maxWidth: 'none', boxShadow: 8, border: 1, borderColor: 'desk.line' } } }}
    >
      {children}
    </Tooltip>
  );
}
