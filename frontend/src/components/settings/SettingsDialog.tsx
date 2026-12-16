import { Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, ListSubheader, MenuItem, Tab, Tabs, TextField } from '@mui/material';
import { useEffect, useId, useState } from 'react';
import { useDataApi } from '../../hooks/dataApi';
import { useQuickQuestions } from '../../hooks/quickQuestions';
import { deskQuickPrompts } from '../../lib/assistant';
import { HOME_PROMPTS } from '../../lib/homeAssistant';
import type { QuickQuestionScope } from '../../lib/quickQuestions';
import { toolbarKinds } from '../../plugins/registry';
import { AiCoachPanel } from '../shell/AiCoachSettings';
import { QuickQuestionsEditor } from './QuickQuestionsEditor';

export type SettingsTab = 'questions' | 'coach';

const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'questions', label: 'Quick questions' },
  { id: 'coach', label: 'AI coach' },
];

function QuickQuestionsPanel() {
  const [kind, setKind] = useState<QuickQuestionScope>('all');
  const { save } = useQuickQuestions();
  const usesAi = Boolean(useDataApi().askAssistant);
  if (!save) return null;
  const builtIn = kind === 'desk' ? deskQuickPrompts(usesAi) : kind === 'home' ? HOME_PROMPTS : undefined;
  return (
    <Box sx={{ display: 'grid', gap: 2.5 }}>
      <DialogContentText>
        The ready-made questions on a card's AI panel (the sparkle button) and in the assistant boxes. Add your own, and hide the built-in ones
        where you want only yours. You can also change them right where they show, with Edit quick questions.
      </DialogContentText>
      <TextField select label="Questions for" value={kind} onChange={(e) => setKind(e.target.value)} size="small" sx={{ maxWidth: 280 }}>
        <ListSubheader>Assistants</ListSubheader>
        <MenuItem value="desk">Desk assistant</MenuItem>
        <MenuItem value="home">Home assistant</MenuItem>
        <ListSubheader>Cards</ListSubheader>
        <MenuItem value="all">All cards</MenuItem>
        {toolbarKinds().map((k) => (
          <MenuItem key={k.kind} value={k.kind}>
            {k.name} cards
          </MenuItem>
        ))}
      </TextField>
      <QuickQuestionsEditor key={kind} kind={kind} builtIn={builtIn} />
    </Box>
  );
}

/**
 * The person's settings, one tab per area. Quick questions save as they change; the AI coach tab
 * has its own Save. New preferences get a tab here.
 */
export function SettingsDialog({ open, onClose, initialTab = 'questions' }: { open: boolean; onClose: () => void; initialTab?: SettingsTab }) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const tabsId = useId();

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} aria-labelledby={titleId} fullWidth maxWidth="sm">
      <DialogTitle id={titleId} sx={{ pb: 0 }}>
        Settings
      </DialogTitle>
      <Tabs value={tab} onChange={(_, t: SettingsTab) => setTab(t)} aria-label="Settings sections" sx={{ px: 3, borderBottom: 1, borderColor: 'divider' }}>
        {TABS.map((t) => (
          <Tab key={t.id} value={t.id} label={t.label} id={`${tabsId}-${t.id}`} aria-controls={`${tabsId}-${t.id}-panel`} sx={{ textTransform: 'none' }} />
        ))}
      </Tabs>
      <Box role="tabpanel" id={`${tabsId}-${tab}-panel`} aria-labelledby={`${tabsId}-${tab}`}>
        {tab === 'questions' ? (
          <>
            <DialogContent>
              <QuickQuestionsPanel />
            </DialogContent>
            <DialogActions>
              <Button onClick={onClose}>Close</Button>
            </DialogActions>
          </>
        ) : (
          <AiCoachPanel open={open} onClose={onClose} onBusy={setBusy} />
        )}
      </Box>
    </Dialog>
  );
}
