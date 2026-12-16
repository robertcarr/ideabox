/** Link cards read their page when signed in: its title, picture and a short summary. */
import { ThemeProvider } from '@mui/material';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { LinkBody } from './components/items/LinkBody';
import { DataApiContext } from './hooks/dataApi';
import { localDataApi, type DataApi } from './lib/dataApi';
import type { DeskItemPatch, LinkItem } from './lib/types';
import { theme } from './theme/theme';

const base: LinkItem = { id: 'l1', ideaId: 'i1', kind: 'link', url: 'https://acme.example/', title: '', x: 0, y: 0, z: 1, rotation: 0, createdBy: 'user' };

function Card({ start, saved }: { start: LinkItem; saved: (p: DeskItemPatch) => void }) {
  const [item, setItem] = useState(start);
  return (
    <LinkBody
      item={item}
      onChange={(p) => {
        saved(p);
        setItem((i) => ({ ...i, ...p }) as LinkItem);
      }}
    />
  );
}

function setup(previewLink: DataApi['previewLink'], start: LinkItem = base) {
  const saved = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <DataApiContext.Provider value={{ ...localDataApi, previewLink }}>
        <Card start={start} saved={saved} />
      </DataApiContext.Provider>
    </ThemeProvider>,
  );
  return saved;
}

describe('link previews', () => {
  it("reads the page once, names the card after it, and shows its picture and summary", async () => {
    const previewLink = vi.fn(async () => ({ title: 'Acme Packs', summary: 'A shop selling solar backpacks.', summaryBy: 'ai' as const, image: 'https://acme.example/hero.jpg', siteName: 'Acme' }));
    const saved = setup(previewLink);
    expect(await screen.findByText('A shop selling solar backpacks.')).toBeInTheDocument();
    expect(screen.getByText('Summary by AI')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Picture from acme.example' })).toHaveAttribute('src', 'https://acme.example/hero.jpg');
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ previewOf: 'https://acme.example/', title: 'Acme Packs', summaryBy: 'ai' }));
    expect(previewLink).toHaveBeenCalledTimes(1);
  });

  it("keeps a name the person gave, and doesn't read a page it already has", async () => {
    const previewLink = vi.fn(async () => ({ title: 'Acme Packs', summary: 'Packs.', summaryBy: 'page' as const, image: '', siteName: '' }));
    const saved = setup(previewLink, { ...base, title: 'Competitor' });
    await waitFor(() => expect(saved).toHaveBeenCalledWith(expect.objectContaining({ title: 'Competitor', summary: 'Packs.' })));
    expect(screen.queryByText('Summary by AI')).not.toBeInTheDocument(); // the page's own description

    const again = vi.fn();
    setup(again, { ...base, previewOf: base.url, summary: 'Already here.' });
    expect(screen.getByText('Already here.')).toBeInTheDocument();
    expect(again).not.toHaveBeenCalled();
  });

  it('says why a page could not be read, and tries again on request', async () => {
    const user = userEvent.setup();
    const previewLink = vi
      .fn()
      .mockRejectedValueOnce(new Error('That address is not a public website.'))
      .mockResolvedValueOnce({ title: 'Acme', summary: 'Now it works.', summaryBy: 'ai', image: '', siteName: '' });
    setup(previewLink);
    expect(await screen.findByText(/No summary: That address is not a public website/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Now it works.')).toBeInTheDocument();
  });

  it('signed out, keeps the plain snapshot card', () => {
    setup(undefined);
    expect(screen.queryByText('Reading the page…')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open acme.example in a new tab' })).toBeInTheDocument();
  });
});
