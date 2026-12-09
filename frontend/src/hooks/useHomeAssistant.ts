import { useCallback, useRef, useState } from 'react';
import { askAboutIdeas, type HomeAnswer, type HomeContext } from '../lib/homeAssistant';

export interface UseHomeAssistant {
  busy: boolean;
  error: string | null;
  answer: HomeAnswer | null;
  /** The question the current answer is for. */
  asked: string | null;
  ask: (prompt: string) => Promise<void>;
  clear: () => void;
}

export function useHomeAssistant(context: HomeContext): UseHomeAssistant {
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
        const result = await askAboutIdeas(context, q);
        if (id !== latest.current) return;
        setAnswer(result);
        setAsked(q);
      } catch (err) {
        if (id === latest.current) setError(err instanceof Error ? err.message : 'The assistant could not answer.');
      } finally {
        if (id === latest.current) setBusy(false);
      }
    },
    [context],
  );

  const clear = useCallback(() => {
    latest.current++;
    setAnswer(null);
    setAsked(null);
    setError(null);
    setBusy(false);
  }, []);

  return { busy, error, answer, asked, ask, clear };
}
