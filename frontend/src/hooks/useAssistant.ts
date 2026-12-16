import { useCallback, useRef, useState } from 'react';
import { askAssistant, type AssistantMove } from '../lib/assistant';
import { textToBlocks, type AnswerBlock } from '../lib/homeAssistant';
import type { DeskItem, ID, Idea, NewDeskItem } from '../lib/types';
import { useDataApi } from './dataApi';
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
  /** The AI model's answer (signed in), in paragraphs and lists. */
  blocks: AnswerBlock[] | null;
  /** How many items the AI added to the desk as suggestions with its answer. */
  suggestedCount: number;
  /** True when answers come from the AI model (signed in), false for the built-in rules. */
  usesAi: boolean;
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
  /** Brings items the AI added on the server onto the desk. */
  fetchAdded: (ids: ID[]) => Promise<void>;
}

export function useAssistant({ idea, items, addSuggestions, applyMoves, addTags, fetchAdded }: Options): UseAssistant {
  // Signed in, the AI model on the server answers, about this idea's desk; otherwise the built-in rules do.
  const { askAssistant: askAi } = useDataApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<AnswerBlock[] | null>(null);
  const [suggestedCount, setSuggestedCount] = useState(0);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  // Answers to a question that has since been replaced or dismissed are ignored.
  const latest = useRef(0);

  const ask = useCallback(
    async (prompt: string, anchor: Point) => {
      if (!prompt.trim()) return;
      const id = ++latest.current;
      setBusy(true);
      setError(null);
      setProposal(null);
      setBlocks(null);
      setSuggestedCount(0);
      try {
        if (askAi) {
          const reply = await askAi(prompt.trim(), { ideaId: idea.id });
          if (id !== latest.current) return;
          const added = (reply.suggested ?? []).filter((s) => s.ideaId === idea.id).map((s) => s.itemId);
          if (added.length) await fetchAdded(added);
          if (id !== latest.current) return;
          setMessage(null);
          setBlocks(textToBlocks(reply.text));
          setSuggestedCount(added.length);
        } else {
          const result = await askAssistant({ idea, items }, prompt);
          if (id !== latest.current) return;
          setMessage(result.message);
          if (result.newItems.length) await addSuggestions(result.newItems, anchor);
          if (result.moves.length || result.tags.length) setProposal({ moves: result.moves, tags: result.tags });
        }
      } catch (err) {
        if (id === latest.current) setError(err instanceof Error ? err.message : 'The assistant could not answer.');
      } finally {
        if (id === latest.current) setBusy(false);
      }
    },
    [askAi, idea, items, addSuggestions, fetchAdded],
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
    latest.current++;
    setBusy(false);
    setProposal(null);
    setMessage(null);
    setBlocks(null);
    setSuggestedCount(0);
    setError(null);
  }, []);

  return { busy, error, message, blocks, suggestedCount, usesAi: Boolean(askAi), proposal, ask, confirm, decline, dismiss };
}
