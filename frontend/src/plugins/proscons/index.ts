/**
 * Example plugin: a Pros & cons list for weighing a decision.
 *
 * Everything this widget needs lives in this folder: its item type (types.ts adds it
 * to DeskItemKinds), its editor (ProsConsBody.tsx), and this definition. Listing the
 * plugin in src/plugins/index.ts is the only change made outside it.
 */
import BalanceIcon from '@mui/icons-material/BalanceOutlined';
import type { KindDefinition, Plugin } from '../types';
import { ProsConsBody } from './ProsConsBody';
import './types';

/** This plugin's own design tokens. */
const tokens = { width: 440 } as const;

const prosCons: KindDefinition<'proscons'> = {
  kind: 'proscons',
  titleField: 'title',
  name: 'Pros and cons',
  handleLabel: 'Pros & cons',
  icon: BalanceIcon,
  width: tokens.width,
  summary: (i) => i.title,
  essentials: (i) => {
    const n = (list: string[], word: string) => {
      const c = list.filter((x) => x.trim()).length;
      return `${c} ${word}${c === 1 ? '' : 's'}`;
    };
    return [`${n(i.pros, 'pro')} · ${n(i.cons, 'con')}`];
  },
  toText: (i) => [i.title, `Pros: ${i.pros.filter(Boolean).join('; ') || 'none yet'}`, `Cons: ${i.cons.filter(Boolean).join('; ') || 'none yet'}`].join('\n'),
  estimateHeight: (i) => 120 + Math.max(i.pros.length, i.cons.length, 1) * 36,
  layoutOrder: 35,
  Body: ProsConsBody,
  create: () => ({ kind: 'proscons', title: '', pros: [''], cons: [''] }),
  toolbar: { label: 'Add pros and cons', order: 45 },
};

export const prosConsPlugin: Plugin = {
  id: 'ideaboard.proscons',
  name: 'Pros & cons',
  version: '1.0.0',
  description: 'Weigh a decision with a list of reasons for and against.',
  kinds: [prosCons],
};
