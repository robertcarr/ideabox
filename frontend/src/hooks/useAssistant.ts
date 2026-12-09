import { useCallback, useState } from 'react';
import { askAssistant, type AssistantMove } from '../lib/assistant';
import type { DeskItem, Idea, NewDeskItem } from '../lib/types';
import type { Point } from './useDesk';

/** A change to existing content that waits for the person to confirm it. */
export interface Proposal {
  moves: AssistantMove[];
  tags: string[];
}

export interface UseAssistant {
  busy: boolean;
  error: string | null;
  message: string | null;
  proposal: Proposal | null;
  ask: (prompt: string, anchor: Point) => Promise<void>;
  confirm: () => void;
  decline: () => void;
  dismiss: () => void;
}

interface Options {
  idea: Idea;
  items: DeskItem[];
  addSuggestions: (inputs: NewDeskItem[], at: Point) => Promise<void>;
  applyMoves: (moves: AssistantMove[]) => void;
  addTags: (tags: string[]) => void;
}

export function useAssistant({ idea, items, addSuggestions, applyMoves, addTags }: Options): UseAssistant {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);

  const ask = useCallback(
    async (prompt: string, anchor: Point) => {
      if (!prompt.trim()) return;
      setBusy(true);
      setError(null);
      setProposal(null);
      try {
        const result = await askAssistant({ idea, items }, prompt);
        setMessage(result.message);
        if (result.newItems.length) await addSuggestions(result.newItems, anchor);
        if (result.moves.length || result.tags.length) setProposal({ moves: result.moves, tags: result.tags });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'The assistant could not answer.');
      } finally {
        setBusy(false);
      }
    },
    [idea, items, addSuggestions],
  );

  const confirm = useCallback(() => {
    if (!proposal) return;
    if (proposal.moves.length) applyMoves(proposal.moves);
    if (proposal.tags.length) addTags(proposal.tags);
    setProposal(null);
    setMessage('Done.');
  }, [proposal, applyMoves, addTags]);

  const decline = useCallback(() => {
    setProposal(null);
    setMessage('Okay, I left everything as it was.');
  }, []);

  const dismiss = useCallback(() => {
    setProposal(null);
    setMessage(null);
    setError(null);
  }, []);

  return { busy, error, message, proposal, ask, confirm, decline, dismiss };
}
