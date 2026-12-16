/** The founding offer on the homepage's pricing section. */
import { ThemeProvider } from '@mui/material';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FoundingOffer } from './components/landing/Pricing';
import { theme } from './theme/theme';

const show = (spots: Parameters<typeof FoundingOffer>[0]['spots']) =>
  render(
    <ThemeProvider theme={theme}>
      <FoundingOffer spots={spots} />
    </ThemeProvider>,
  );

describe('the founding offer', () => {
  it('shows half-price Pro and the real number of spots left', () => {
    show({ seats: 100, taken: 63, left: 37 });
    const offer = screen.getByRole('complementary', { name: '50% off Pro, for life' });
    expect(offer).toHaveTextContent('The first 100 people to subscribe pay US$6 a month or US$60 a year instead of US$12 or US$120');
    expect(offer).toHaveTextContent('37 of 100 founding spots left');
    expect(screen.getByRole('progressbar', { name: 'Founding spots taken' })).toHaveAttribute('aria-valuetext', '63 of 100 taken');
  });

  it('shows no count when the server cannot say, and nothing once every spot is taken', () => {
    const { unmount } = show(null);
    expect(screen.getByRole('complementary', { name: '50% off Pro, for life' })).not.toHaveTextContent('spots left');
    unmount();
    show({ seats: 100, taken: 100, left: 0 });
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });
});
