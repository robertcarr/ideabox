/**
 * Taking files out of folders and putting them on the desk.
 *
 * jsdom cannot decode images, and fake-indexeddb does not round-trip jsdom Blobs,
 * so reading the stored file and scaling the image are stubbed; everything else is real.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import App from './App';
import { FILE_DRAG_TYPE, isFileDrag, readFileDrag, stripExtension } from './lib/deskDrop';

vi.mock('./lib/files', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/files')>()),
  getFile: vi.fn(async () => new Blob(['img'], { type: 'image/png' })),
}));
vi.mock('./lib/images', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/images')>()),
  prepareImage: vi.fn(async () => ({ src: 'data:image/webp;base64,AAAA', naturalWidth: 40, naturalHeight: 30 })),
}));

async function folderWithUploads(files: File[]) {
  const user = userEvent.setup();
  render(<App />);
  const box = await screen.findByRole('article', { name: 'Folder: Research (Blue)' });
  const input = box.querySelector<HTMLInputElement>('input[type="file"]')!;
  await user.upload(input, files);
  const tree = within(box).getByRole('tree');
  for (const f of files) await within(tree).findByRole('treeitem', { name: new RegExp(`^${f.name.replace('.', '\\.')}`) });
  const desk = screen.getByRole('region', { name: 'Desk for Solar backpack' });
  return { user, box, tree, desk };
}

/** A drop event as the browser sends it for a row dragged out of a folder. */
function dropFromFolder(target: Element, payload: object) {
  const data: Record<string, string> = { [FILE_DRAG_TYPE]: JSON.stringify(payload) };
  const dataTransfer = { types: [FILE_DRAG_TYPE], files: [], getData: (t: string) => data[t] ?? '' };
  fireEvent.dragOver(target, { dataTransfer, clientX: 400, clientY: 300 });
  fireEvent.drop(target, { dataTransfer, clientX: 400, clientY: 300 });
}

describe('drag payload helpers', () => {
  it('reads only well-formed folder-file payloads', () => {
    const dt = (value: string) => ({ getData: () => value }) as unknown as DataTransfer;
    expect(readFileDrag(dt('{"folderItemId":"f","entryId":"e"}'))).toEqual({ folderItemId: 'f', entryId: 'e' });
    expect(readFileDrag(dt('{"folderItemId":1}'))).toBeNull();
    expect(readFileDrag(dt('not json'))).toBeNull();
    expect(isFileDrag([FILE_DRAG_TYPE])).toBe(true);
    expect(isFileDrag(['Files'])).toBe(false);
    expect(stripExtension('Strap sketch.v2.webp')).toBe('Strap sketch.v2');
  });
});

describe('moving files out of folders', () => {
  it('places an image on the desk with the button, and takes it out of the folder', async () => {
    const { user, box, tree, desk } = await folderWithUploads([new File(['x'], 'strap-sketch.png', { type: 'image/png' })]);
    await user.click(within(tree).getByText('strap-sketch.png'));
    await user.click(within(box).getByRole('button', { name: 'Place on desk' }));

    expect(await within(desk).findByRole('article', { name: 'Image: strap-sketch' })).toBeInTheDocument();
    await waitFor(() => expect(within(tree).queryByRole('treeitem', { name: /^strap-sketch/ })).not.toBeInTheDocument());
    expect(await screen.findByText('Moved strap-sketch.png onto the desk.')).toBeInTheDocument();
  });

  it('makes image rows draggable, and a drop on the desk puts the image there', async () => {
    const { tree, desk } = await folderWithUploads([new File(['x'], 'swatch.png', { type: 'image/png' })]);
    const row = within(tree).getByRole('treeitem', { name: /^swatch\.png/ });
    const content = row.querySelector('[draggable="true"]')!;
    expect(content).not.toBeNull();

    const folderItemId = tree.closest<HTMLElement>('[data-folder-item]')!.dataset.folderItem!;

    // Start a real drag to capture the payload the row puts on the clipboard.
    let payload = '';
    fireEvent.dragStart(content, { dataTransfer: { setData: (_t: string, v: string) => (payload = v), effectAllowed: '' } });
    expect(JSON.parse(payload)).toMatchObject({ folderItemId });

    dropFromFolder(desk, JSON.parse(payload));
    expect(await within(desk).findByRole('article', { name: 'Image: swatch' })).toBeInTheDocument();
    await waitFor(() => expect(within(tree).queryByRole('treeitem', { name: /^swatch/ })).not.toBeInTheDocument());
  });

  it('leaves non-image files in the folder and says why', async () => {
    const { tree, desk } = await folderWithUploads([new File(['x'], 'quote.pdf', { type: 'application/pdf' })]);
    const content = within(tree).getByRole('treeitem', { name: /^quote\.pdf/ }).querySelector('[draggable="true"]')!;
    let payload = '';
    fireEvent.dragStart(content, { dataTransfer: { setData: (_t: string, v: string) => (payload = v), effectAllowed: '' } });

    dropFromFolder(desk, JSON.parse(payload));
    expect(await screen.findByText('Only images can go on the desk for now. Download “quote.pdf” instead.')).toBeInTheDocument();
    expect(within(tree).getByRole('treeitem', { name: /^quote\.pdf/ })).toBeInTheDocument();
  });

  it('does not offer "Place on desk" for files that are not images', async () => {
    const { user, box, tree } = await folderWithUploads([new File(['x'], 'quote.pdf', { type: 'application/pdf' })]);
    await user.click(within(tree).getByText('quote.pdf'));
    expect(within(box).queryByRole('button', { name: 'Place on desk' })).not.toBeInTheDocument();
  });
});
