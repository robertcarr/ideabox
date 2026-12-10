import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from './App';
import * as api from './lib/api';

describe('App', () => {
  it('opens the first idea on its desk, with its items', async () => {
    render(<App />);
    const desk = await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    expect(await within(desk).findByRole('article', { name: 'Note: The pitch' })).toBeInTheDocument();
    expect(within(desk).getByRole('article', { name: /Sticky note: What if the panel/ })).toBeInTheDocument();
  });

  it('adds a sticky note from the toolbar', async () => {
    const user = userEvent.setup();
    render(<App />);
    const desk = await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    await within(desk).findByRole('article', { name: 'Note: The pitch' });
    const before = within(desk).getAllByRole('article').length;
    await user.click(screen.getByRole('button', { name: 'Add sticky note' }));
    expect(await within(desk).findAllByRole('article')).toHaveLength(before + 1);
  });

  it('asks the assistant and shows its suggestion on the desk', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('article', { name: 'Note: The pitch' });
    await user.click(screen.getByRole('button', { name: 'Turn open questions into to-dos' }));
    expect(await screen.findByRole('article', { name: /^Suggestion\. To-do list: Answer open questions/ })).toBeInTheDocument();
  });

  it('analyzes a single sticky in two clicks and pins the feedback beside it', async () => {
    const user = userEvent.setup();
    render(<App />);
    const desk = await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    await user.click(await within(desk).findByRole('button', { name: 'Ask the assistant about Sticky note: Check who already sells this!' }));
    const panel = await screen.findByRole('dialog', { name: 'Ask about this item' });
    await user.click(within(panel).getByRole('button', { name: 'Give feedback' }));
    expect(await within(panel).findByRole('heading', { name: 'Feedback on Sticky note: Check who already sells this!' })).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Pin as note' }));
    expect(await within(panel).findByRole('button', { name: 'Pinned as note' })).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Escape}');
    expect(await within(desk).findByRole('article', { name: /^Note: Feedback on Sticky note: Check/ })).toBeInTheDocument();
  });

  it('accepts specific instructions for one item', async () => {
    const user = userEvent.setup();
    render(<App />);
    const desk = await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    await user.click(await within(desk).findByRole('button', { name: /^Ask the assistant about Sticky note: What if the panel/ }));
    const panel = await screen.findByRole('dialog', { name: 'Ask about this item' });
    await user.type(within(panel).getByLabelText('Or give specific instructions'), 'what could go wrong?{Enter}');
    expect(await within(panel).findByText('You asked: what could go wrong?')).toBeInTheDocument();
    expect(within(panel).getByRole('heading', { name: /^Risks in Sticky note/ })).toBeInTheDocument();
  });

  it('recalculates the spreadsheet when a cell changes', async () => {
    const user = userEvent.setup();
    render(<App />);
    const sheet = await screen.findByRole('article', { name: 'Spreadsheet: Parts budget' });
    expect(within(sheet).getByLabelText('Cell D5')).toHaveValue('116');

    const unitCost = within(sheet).getByLabelText('Cell C2');
    await user.clear(unitCost);
    await user.type(unitCost, '70');
    await user.tab();
    expect(within(sheet).getByLabelText('Cell D5')).toHaveValue('122');

    // A formula shows its result until the cell is focused.
    await user.click(within(sheet).getByLabelText('Cell D5'));
    expect(within(sheet).getByLabelText('Cell D5')).toHaveValue('=SUM(D2:D4)');
  });

  it('embeds a Google Sheet from a pasted link', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('article', { name: 'Note: The pitch' });
    await user.click(screen.getByRole('button', { name: 'Embed a Google Sheet' }));
    const embed = await screen.findByRole('article', { name: 'Google Sheet: Google Sheet' });
    const field = within(embed).getByLabelText('Google Sheets link');

    await user.type(field, 'https://example.com/sheet');
    await user.click(within(embed).getByRole('button', { name: 'Embed' }));
    expect(within(embed).getByRole('alert')).toHaveTextContent('not a Google Sheets link');

    await user.clear(field);
    await user.type(field, 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/edit');
    await user.click(within(embed).getByRole('button', { name: 'Embed' }));
    const frame = within(embed).getByTitle('Google Sheet: Google Sheet');
    expect(frame).toHaveAttribute('src', 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/edit?rm=minimal');
  });

  it('shows folders as a tree that opens and closes where you click', async () => {
    const user = userEvent.setup();
    render(<App />);
    const box = await screen.findByRole('article', { name: 'Folder: Research (Blue)' });
    const tree = within(box).getByRole('tree', { name: 'Contents of Research' });

    // Closed at first: only the top level shows.
    const suppliers = within(tree).getByRole('treeitem', { name: /^Supplier quotes\b.*1 item/ });
    expect(suppliers).toHaveAttribute('aria-expanded', 'false');
    expect(within(tree).queryByRole('treeitem', { name: /^Panels/ })).not.toBeInTheDocument();

    // Clicking the row opens it in place and selects it; the child is nested inside.
    await user.click(within(suppliers).getByText('Supplier quotes'));
    expect(suppliers).toHaveAttribute('aria-expanded', 'true');
    expect(suppliers).toHaveAttribute('aria-selected', 'true');
    expect(within(suppliers).getByRole('treeitem', { name: /^Panels\b.*empty/ })).toBeInTheDocument();

    // Clicking again closes it.
    await user.click(within(suppliers).getByText('Supplier quotes'));
    expect(suppliers).toHaveAttribute('aria-expanded', 'false');
  });

  it('adds into the selected folder, uploads, moves and deletes', async () => {
    const user = userEvent.setup();
    render(<App />);
    const box = await screen.findByRole('article', { name: 'Folder: Research (Blue)' });
    const tree = within(box).getByRole('tree');
    const suppliers = () => within(tree).getByRole('treeitem', { name: /^Supplier quotes/ });

    // Select "Supplier quotes": new things go there.
    await user.click(within(suppliers()).getByText('Supplier quotes'));
    expect(within(box).getByText('Research › Supplier quotes')).toBeInTheDocument();

    await user.click(within(box).getByRole('button', { name: 'New folder' }));
    await user.type(within(box).getByLabelText('Folder name'), 'Batteries{Enter}');
    const batteries = await within(suppliers()).findByRole('treeitem', { name: /^Batteries/ });
    expect(batteries).toHaveAttribute('aria-selected', 'true');

    // Upload goes into the selected folder (Batteries), which opens to show it.
    const input = box.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(input, new File(['quote'], 'battery-quote.pdf', { type: 'application/pdf' }));
    const batteriesNow = within(suppliers()).getByRole('treeitem', { name: /^Batteries/ });
    const file = await within(batteriesNow).findByRole('treeitem', { name: /^battery-quote\.pdf/ });

    // Select the file; the actions bar acts on it. Move it to the top level.
    await user.click(within(file).getByText('battery-quote.pdf'));
    const actions = within(box).getByRole('group', { name: 'Actions for battery-quote.pdf' });
    expect(within(actions).getByRole('button', { name: 'Download' })).toBeInTheDocument();
    await user.click(within(actions).getByRole('button', { name: 'Move…' }));
    await user.click(await screen.findByRole('button', { name: 'Research (top level)' }));
    await waitFor(() => expect(within(suppliers()).queryByRole('treeitem', { name: /^battery-quote/ })).not.toBeInTheDocument());
    expect(within(tree).getByRole('treeitem', { name: /^battery-quote\.pdf/ })).toBeInTheDocument();

    // Delete "Supplier quotes" with what is inside.
    await user.click(within(suppliers()).getByText('Supplier quotes'));
    await user.click(within(box).getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete “Supplier quotes”?' });
    expect(confirm).toHaveTextContent('the 2 items inside it will be deleted');
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(within(tree).queryByRole('treeitem', { name: /^Supplier quotes/ })).not.toBeInTheDocument());
  });

  it('works the folder tree from the keyboard, including F2 to rename', async () => {
    const user = userEvent.setup();
    render(<App />);
    const box = await screen.findByRole('article', { name: 'Folder: Research (Blue)' });
    const tree = within(box).getByRole('tree');
    const first = within(tree).getByRole('treeitem', { name: /^Competitors/ });
    expect(first).toHaveAttribute('tabindex', '0');
    first.focus();

    await user.keyboard('{ArrowDown}');
    const suppliers = within(tree).getByRole('treeitem', { name: /^Supplier quotes/ });
    expect(suppliers).toHaveFocus();
    await user.keyboard('{ArrowRight}'); // open
    expect(suppliers).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{ArrowRight}'); // into the first child
    expect(within(suppliers).getByRole('treeitem', { name: /^Panels/ })).toHaveFocus();
    await user.keyboard('{ArrowLeft}'); // back to the parent
    expect(suppliers).toHaveFocus();
    await user.keyboard('{ArrowLeft}'); // close
    expect(suppliers).toHaveAttribute('aria-expanded', 'false');

    await user.keyboard(' '); // select
    await user.keyboard('{F2}');
    const nameBox = await within(suppliers).findByRole('textbox');
    await user.clear(nameBox);
    await user.type(nameBox, 'Quotes{Enter}');
    expect(await within(tree).findByRole('treeitem', { name: /^Quotes/ })).toBeInTheDocument();
  });

  it('renames from the actions bar, even after clicking into the name box', async () => {
    const user = userEvent.setup();
    render(<App />);
    const box = await screen.findByRole('article', { name: 'Folder: Research (Blue)' });
    const tree = within(box).getByRole('tree');
    await user.click(within(tree).getByText('Competitors'));
    await user.click(within(box).getByRole('button', { name: 'Rename' }));
    const nameBox = await within(tree).findByRole('textbox');
    await user.click(nameBox); // used to hand focus back to the row and end editing
    await user.type(nameBox, ' 2026{Enter}');
    expect(await within(tree).findByRole('treeitem', { name: /^Competitors 2026/ })).toBeInTheDocument();
  });

  it('adds a website link that shows a snapshot and opens in a new tab', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('article', { name: 'Note: The pitch' });
    await user.click(screen.getByRole('button', { name: 'Add website link' }));
    const card = await screen.findByRole('article', { name: 'Link: empty' });

    await user.type(within(card).getByLabelText('Website address'), 'javascript:alert(1)');
    await user.click(within(card).getByRole('button', { name: 'Add link' }));
    expect(within(card).getByRole('alert')).toHaveTextContent('Enter a website address');

    const field = within(card).getByLabelText('Website address');
    await user.clear(field);
    await user.type(field, 'example.com/docs{Enter}');

    const open = within(card).getByRole('link', { name: 'Open example.com in a new tab' });
    expect(open).toHaveAttribute('href', 'https://example.com/docs');
    expect(open).toHaveAttribute('target', '_blank');
    expect(open).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(open).getByRole('img', { name: 'Snapshot of example.com' })).toHaveAttribute(
      'src',
      'https://s.wordpress.com/mshots/v1/https%3A%2F%2Fexample.com%2Fdocs?w=640&h=400',
    );
    expect(within(card).getByRole('link', { name: /Open example\.com \(opens in a new tab\)/ })).toHaveAttribute('href', 'https://example.com/docs');
  });

  it('Home: asks the assistant about an idea and opens it from the answer', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('tab', { name: 'Home' }));
    const panel = await screen.findByRole('region', { name: 'Ask about your ideas' });

    await user.click(within(panel).getByRole('button', { name: 'Which idea needs attention?' }));
    expect(await within(panel).findByRole('heading', { name: 'Ideas that need attention' })).toBeInTheDocument();
    expect(within(panel).getByText(/^Podcast pitch: dormant/)).toBeInTheDocument();

    await user.type(within(panel).getByLabelText('Your question'), 'How is Tool library going?{Enter}');
    expect(await within(panel).findByRole('heading', { name: 'Analysis of Tool library' })).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Open Tool library' }));
    expect(await screen.findByRole('region', { name: 'Desk for Tool library' })).toBeInTheDocument();
  });

  it('Home: shows each idea\'s activity level, most active first, with a described sparkline', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('tab', { name: 'Home' }));
    const sparklines = await screen.findAllByRole('img', { name: /changes in the last 7 days/ });
    expect(sparklines.map((s) => s.getAttribute('aria-label')!.split(':')[0])).toEqual(['Solar backpack', 'Tool library', 'Podcast pitch']);
    for (const label of ['Very active', 'Quiet', 'Dormant']) expect(screen.getByText(label)).toBeInTheDocument();
    // A table of the same numbers is there for screen readers.
    expect(screen.getByRole('table', { name: 'Changes per day for Solar backpack' })).toBeInTheDocument();
  });

  it('shows the Home dashboard with to-dos across ideas', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('tab', { name: 'Home' }));
    const upNext = await screen.findByRole('region', { name: 'Up next, all ideas' });
    expect(within(upNext).getByText('Email the library board')).toBeInTheDocument();
    expect(within(upNext).getByText('Order 20 W flexible panel')).toBeInTheDocument();
  });

  it('creates a new idea and opens its empty desk', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'New idea' }));
    await user.type(screen.getByLabelText('Idea name'), 'Garden sensor kit');
    await user.click(screen.getByRole('button', { name: 'Create' }));
    expect(await screen.findByRole('region', { name: 'Desk for Garden sensor kit' })).toBeInTheDocument();
    expect(await screen.findByText('This desk is empty')).toBeInTheDocument();
  });

  it('describes and prioritizes an idea under its title, and Home shows both', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    const description = screen.getByLabelText('Idea description');
    await user.clear(description);
    await user.type(description, 'Charge on the trail');

    const priority = screen.getByRole('group', { name: 'Priority' });
    expect(within(priority).getByRole('button', { name: 'High' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(priority).getByRole('button', { name: 'Low' }));
    expect(within(priority).getByRole('button', { name: 'Low' })).toHaveAttribute('aria-pressed', 'true');
    // Choosing it again clears it.
    await user.click(within(priority).getByRole('button', { name: 'Low' }));
    expect(within(priority).getByRole('button', { name: 'Low' })).toHaveAttribute('aria-pressed', 'false');
    await user.click(within(priority).getByRole('button', { name: 'Medium' }));

    await waitFor(async () => expect((await api.listIdeas()).find((i) => i.id === 'idea-solar')).toMatchObject({ description: 'Charge on the trail', priority: 'medium' }));
    await user.click(screen.getByRole('tab', { name: 'Home' }));
    expect(await screen.findByText('Charge on the trail')).toBeInTheDocument();
    expect(screen.getAllByText('Medium priority').length).toBeGreaterThan(0);
  });

  it('deletes an idea after confirming, then shows Home without it', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    await user.click(screen.getByRole('button', { name: 'Idea options' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete idea…' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete “Solar backpack”?' });
    // Cancel changes nothing.
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('tab', { name: /Solar backpack/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Idea options' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete idea…' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete idea' }));
    expect(await screen.findByRole('region', { name: 'Up next, all ideas' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Solar backpack/ })).not.toBeInTheDocument();
  });
});
