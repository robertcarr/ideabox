/**
 * The core plugin: every built-in kind of desk item. It uses exactly the same contract
 * as any other plugin (see ../types.ts), so nothing here is privileged.
 */
import AlarmIcon from '@mui/icons-material/AlarmOutlined';
import ChecklistIcon from '@mui/icons-material/Checklist';
import FlagIcon from '@mui/icons-material/FlagOutlined';
import FilesIcon from '@mui/icons-material/FolderOutlined';
import GoogleSheetIcon from '@mui/icons-material/GridOnOutlined';
import ImageIcon from '@mui/icons-material/ImageOutlined';
import LinkIcon from '@mui/icons-material/Link';
import NotesIcon from '@mui/icons-material/NotesOutlined';
import StickyIcon from '@mui/icons-material/StickyNote2Outlined';
import TableIcon from '@mui/icons-material/TableChartOutlined';
import DeskFolderIcon from '@mui/icons-material/FolderSpecialOutlined';
import { CollectionBody } from '../../components/items/CollectionBody';
import { FolderBody } from '../../components/items/FolderBody';
import { GoalBody, ImageBody, NoteBody, ReminderBody, StickyBody, TodosBody } from '../../components/items/ItemBodies';
import { LinkBody } from '../../components/items/LinkBody';
import { EmbedBody, SheetBody } from '../../components/items/SheetBodies';
import { parseGoogleSheetsUrl } from '../../lib/embed';
import { treeToText } from '../../lib/folders';
import { goalSteps, newStep } from '../../lib/goal';
import { isLikelyUrl, normalizeUrl } from '../../lib/links';
import { emptyGrid, parseTabular, sheetToText } from '../../lib/sheet';
import { htmlToText } from '../../lib/text';
import { desk, stickyColors, type StickyColor } from '../../theme/tokens';
import type { KindDefinition, Plugin } from '../types';

const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const dateTimeFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** A YYYY-MM-DD date as a local day (not UTC midnight). */
const localDay = (iso: string) => new Date(`${iso}T00:00:00`);
const todayIso = (now: Date) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const excerpt = (text: string, max = 90) => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

const note: KindDefinition<'note'> = {
  kind: 'note',
  titleField: 'title',
  name: 'Note',
  handleLabel: 'Note',
  icon: NotesIcon,
  width: desk.itemWidth.note,
  summary: (i) => i.title,
  toText: (i) => `${i.title}\n${htmlToText(i.html)}`,
  essentials: (i) => {
    const text = excerpt(htmlToText(i.html));
    return text ? [text] : ['Empty note'];
  },
  estimateHeight: (i) => 120 + Math.ceil(htmlToText(i.html).length / 45) * 24,
  layoutOrder: 10,
  Body: NoteBody,
  create: () => ({ kind: 'note', title: '', html: '<p></p>' }),
  toolbar: { label: 'Add note', order: 10 },
};

const sticky: KindDefinition<'sticky'> = {
  kind: 'sticky',
  name: 'Sticky note',
  icon: StickyIcon,
  width: desk.itemWidth.sticky,
  summary: (i) => i.text,
  toText: (i) => i.text,
  estimateHeight: () => desk.stickyMinHeight + 24,
  layoutOrder: 90,
  Body: StickyBody,
  frame: (i) => ({ background: `sticky.${i.color}`, card: false }),
  menuActions: (i, update) =>
    (Object.keys(stickyColors) as StickyColor[]).filter((c) => c !== i.color).map((c) => ({ label: `Make it ${c}`, onSelect: () => update({ color: c }) })),
  create: () => ({ kind: 'sticky', text: '', color: 'yellow' }),
  toolbar: { label: 'Add sticky note', order: 20 },
};

const image: KindDefinition<'image'> = {
  kind: 'image',
  name: 'Image',
  icon: ImageIcon,
  width: desk.itemWidth.image,
  summary: (i) => i.caption || i.alt,
  toText: (i) => `${i.alt}\n${i.caption}`,
  thumbnail: (i) => i.src,
  essentials: (i) => [i.caption.trim(), i.alt.trim()].filter((t, n, all) => t && all.indexOf(t) === n).map((t) => excerpt(t, 60)),
  estimateHeight: (i) => Math.round((desk.itemWidth.image * i.naturalHeight) / Math.max(1, i.naturalWidth)) + 90,
  layoutOrder: 100,
  Body: ImageBody,
  frame: () => ({ card: false }),
  // Images come from a file or the clipboard, not an empty "Add" button.
};

const todos: KindDefinition<'todos'> = {
  kind: 'todos',
  titleField: 'title',
  name: 'To-do list',
  handleLabel: 'To-dos',
  icon: ChecklistIcon,
  width: desk.itemWidth.todos,
  summary: (i) => i.title,
  toText: (i) => [i.title, ...i.todos.map((t) => t.text)].join('\n'),
  essentials: (i, now) => {
    const open = i.todos.filter((t) => !t.done && t.text.trim());
    const facts = [`${i.todos.filter((t) => t.done).length} of ${i.todos.length} done`];
    const today = todayIso(now);
    const overdue = open.filter((t) => t.due && t.due < today).length;
    if (overdue) facts.push(`${overdue} overdue`);
    const next = [...open].sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))[0];
    if (next) facts.push(`Next: ${excerpt(next.text, 40)}${next.due ? ` · ${dayFmt.format(localDay(next.due))}` : ''}`);
    return facts;
  },
  estimateHeight: (i) => 110 + i.todos.length * 44,
  layoutOrder: 20,
  Body: TodosBody,
  create: () => ({ kind: 'todos', title: 'To-dos', todos: [] }),
  toolbar: { label: 'Add to-do list', order: 30 },
};

const goal: KindDefinition<'goal'> = {
  kind: 'goal',
  titleField: 'title',
  name: 'Goal',
  handleLabel: 'Goal',
  icon: FlagIcon,
  width: desk.itemWidth.goal,
  summary: (i) => i.title,
  toText: (i) => [i.title, ...goalSteps(i).map((s) => `${s.done ? '[x]' : '[ ]'} ${s.text || 'Unnamed step'}`)].join('\n'),
  essentials: (i) => {
    const steps = goalSteps(i);
    if (!steps.length) return ['No steps yet'];
    const done = steps.filter((s) => s.done).length;
    const next = steps.find((s) => !s.done && s.text.trim());
    return [`${done} of ${steps.length} done (${Math.round((done / steps.length) * 100)}%)`, ...(next ? [`Next: ${excerpt(next.text, 40)}`] : [])];
  },
  estimateHeight: (i) => 140 + goalSteps(i).length * 40,
  layoutOrder: 30,
  Body: GoalBody,
  // A new goal starts with one empty step, ready to name.
  create: () => ({ kind: 'goal', title: '', steps: [newStep()], done: 0, total: 1 }),
  toolbar: { label: 'Add goal', order: 40 },
};

const reminder: KindDefinition<'reminder'> = {
  kind: 'reminder',
  name: 'Reminder',
  handleLabel: 'Reminder',
  icon: AlarmIcon,
  width: desk.itemWidth.reminder,
  summary: (i) => i.text,
  toText: (i) => i.text,
  essentials: (i, now) => [`${new Date(i.at) < now ? 'Overdue · ' : ''}${dateTimeFmt.format(new Date(i.at))}`],
  estimateHeight: () => 130,
  layoutOrder: 40,
  Body: ReminderBody,
  create: (now) => {
    const at = new Date(now);
    at.setDate(at.getDate() + 1);
    at.setHours(9, 0, 0, 0);
    return { kind: 'reminder', text: '', at: at.toISOString() };
  },
  toolbar: { label: 'Add reminder', order: 50 },
};

const sheet: KindDefinition<'sheet'> = {
  kind: 'sheet',
  titleField: 'title',
  name: 'Spreadsheet',
  handleLabel: 'Sheet',
  icon: TableIcon,
  width: desk.itemWidth.sheet,
  summary: (i) => i.title,
  toText: (i) => `${i.title}\n${sheetToText(i.cells)}`,
  essentials: (i) => [`${plural(i.cells.length, 'row')} × ${plural(i.cells[0]?.length ?? 0, 'column')}`],
  estimateHeight: (i) => 130 + i.cells.length * 36,
  layoutOrder: 50,
  Body: SheetBody,
  menuActions: (i, update) => [
    ...(i.cells.length > 1 ? [{ label: 'Remove last row', onSelect: () => update({ cells: i.cells.slice(0, -1) }) }] : []),
    ...((i.cells[0]?.length ?? 0) > 1 ? [{ label: 'Remove last column', onSelect: () => update({ cells: i.cells.map((r) => r.slice(0, -1)) }) }] : []),
  ],
  create: () => ({ kind: 'sheet', title: 'Untitled sheet', cells: emptyGrid(5, 4) }),
  toolbar: { label: 'Add spreadsheet', order: 60 },
  fromPaste: {
    priority: 10,
    parse: (text) => {
      const grid = parseTabular(text);
      return grid ? { kind: 'sheet', title: 'Pasted table', cells: grid } : null;
    },
  },
};

const embed: KindDefinition<'embed'> = {
  kind: 'embed',
  titleField: 'title',
  name: 'Google Sheet',
  handleLabel: 'Google Sheet',
  icon: GoogleSheetIcon,
  width: desk.itemWidth.embed,
  summary: (i) => i.title,
  toText: (i) => `${i.title}\n(Embedded Google Sheet. Its contents are not visible to the assistant.)`,
  essentials: () => ['Embedded Google Sheet'],
  estimateHeight: () => desk.embedHeight + 110,
  layoutOrder: 60,
  Body: EmbedBody,
  create: () => ({ kind: 'embed', title: 'Google Sheet', url: '' }),
  toolbar: { label: 'Embed a Google Sheet', order: 70 },
  fromPaste: { priority: 30, parse: (text) => (parseGoogleSheetsUrl(text) ? { kind: 'embed', title: 'Google Sheet', url: text.trim() } : null) },
};

const folder: KindDefinition<'folder'> = {
  kind: 'folder',
  titleField: 'title',
  name: 'Folder',
  handleLabel: 'Folder',
  icon: FilesIcon,
  width: desk.itemWidth.folder,
  summary: (i) => i.title,
  toText: (i) => `${i.title}\n${treeToText(i.entries)}`,
  essentials: (i) => {
    const folders = i.entries.filter((e) => e.type === 'folder').length;
    const files = i.entries.length - folders;
    return i.entries.length ? [`${plural(folders, 'folder')}, ${plural(files, 'file')}`] : ['Empty'];
  },
  estimateHeight: (i) => 200 + Math.min(8, i.entries.filter((e) => e.parentId === null).length) * 48,
  layoutOrder: 70,
  Body: FolderBody,
  create: () => ({ kind: 'folder', title: 'New folder', entries: [] }),
  toolbar: { label: 'Add folder', order: 80 },
};

const link: KindDefinition<'link'> = {
  kind: 'link',
  titleField: 'title',
  name: 'Link',
  handleLabel: 'Link',
  icon: LinkIcon,
  width: desk.itemWidth.link,
  summary: (i) => i.title || i.url.replace(/^https?:\/\//, ''),
  toText: (i) => [i.title, i.summary, i.url].filter(Boolean).join('\n'),
  essentials: (i) => {
    try {
      return i.title ? [new URL(i.url).hostname.replace(/^www\./, '')] : [];
    } catch {
      return [];
    }
  },
  estimateHeight: (i) => (i.summary ? 420 : 340),
  layoutOrder: 80,
  Body: LinkBody,
  create: () => ({ kind: 'link', url: '', title: '' }),
  toolbar: { label: 'Add website link', order: 90 },
  fromPaste: { priority: 20, parse: (text) => (isLikelyUrl(text) ? { kind: 'link', url: normalizeUrl(text)!, title: '' } : null) },
};

const collection: KindDefinition<'collection'> = {
  kind: 'collection',
  titleField: 'title',
  name: 'Desk folder',
  icon: DeskFolderIcon,
  width: desk.itemWidth.collection,
  summary: (i) => i.title,
  toText: (i) => i.title,
  collapsible: false,
  resizable: false,
  estimateHeight: () => 170,
  layoutOrder: 110,
  Body: CollectionBody,
  frame: (i) => ({ flat: true, card: false, width: i.open ? desk.collectionOpenWidth : desk.itemWidth.collection }),
  create: () => ({ kind: 'collection', title: 'Desk folder', open: false }),
  toolbar: { label: 'Add desk folder', order: 100 },
};

export const corePlugin: Plugin = {
  id: 'core',
  name: 'Core widgets',
  version: '1.0.0',
  description: 'Notes, stickies, images, to-dos, goals, reminders, sheets, Google Sheets, folders, links and desk folders.',
  kinds: [note, sticky, image, todos, goal, reminder, sheet, embed, folder, link, collection],
};
