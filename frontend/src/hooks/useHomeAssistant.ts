import { useCallback, useRef, useState } from 'react';
import { askAboutIdeas, textToBlocks, type HomeAnswer, type HomeContext } from '../lib/homeAssistant';
import { useDataApi } from './dataApi';

export interface UseHomeAssistant {
  busy: boolean;
  error: string | null;
  answer: HomeAnswer | null;
  /** The question the current answer is for. */
  asked: string | null;
  ask: (prompt: string) => Promise<void>;
  clear: () => void;
  /** True when answers come from the AI model (signed in), false for the built-in rules. */
  usesAi: boolean;
}

export function useHomeAssistant(context: HomeContext): UseHomeAssistant {
  const { askAssistant } = useDataApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState<HomeAnswer | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  // Answers to a question that has since been replaced are ignored.
  const latest = useRef(0);

  const ask = useCallback(
    async (prompt: string) => {
      const q = prompt.trim();
      if (!q) return;
      const id = ++latest.current;
      setBusy(true);
      setError(null);
      try {
        let result: HomeAnswer;
        if (askAssistant) {
          const reply = await askAssistant(q);
          const blocks = textToBlocks(reply.text);
          result = { heading: 'Answer', points: [], ideaIds: reply.ideaIds, blocks, suggested: reply.suggested ?? [] };
        } else {
          result = await askAboutIdeas(context, q);
        }
        if (id !== latest.current) return;
        setAnswer(result);
        setAsked(q);
      } catch (err) {
        if (id === latest.current) setError(err instanceof Error ? err.message : 'The assistant could not answer.');
      } finally {
        if (id === latest.current) setBusy(false);
      }
    },
    [askAssistant, context],
  );

  const clear = useCallback(() => {
    latest.current++;
    setAnswer(null);
    setAsked(null);
    setError(null);
    setBusy(false);
  }, []);

  return { busy, error, answer, asked, ask, clear, usesAi: Boolean(askAssistant) };
}
