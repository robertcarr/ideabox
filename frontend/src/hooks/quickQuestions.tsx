import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { EMPTY_QUICK_QUESTIONS, type QuickQuestionSettings } from '../lib/quickQuestions';
import { useDataApi } from './dataApi';

export interface QuickQuestionsState {
  settings: QuickQuestionSettings;
  /** Saves new settings: shown at once, then stored; on failure the previous ones come back. */
  save?: (next: QuickQuestionSettings) => Promise<void>;
  /** The last save failure, until the next save. */
  error: string | null;
}

const QuickQuestionsContext = createContext<QuickQuestionsState>({ settings: EMPTY_QUICK_QUESTIONS, error: null });

/** The person's quick questions, loaded once and shared by every item's sparkle panel and Settings. */
export function QuickQuestionsProvider({ children }: { children: ReactNode }) {
  const api = useDataApi();
  const [settings, setSettings] = useState<QuickQuestionSettings>(EMPTY_QUICK_QUESTIONS);
  const [error, setError] = useState<string | null>(null);
  const current = useRef(settings);

  useEffect(() => {
    let cancelled = false;
    api
      .getQuickQuestions()
      .then((s) => {
        if (cancelled) return;
        current.current = s;
        setSettings(s);
      })
      .catch(() => {}); // the built-in questions still work
    return () => {
      cancelled = true;
    };
  }, [api]);

  const save = useCallback(
    async (next: QuickQuestionSettings) => {
      const before = current.current;
      current.current = next;
      setSettings(next);
      setError(null);
      try {
        const stored = await api.saveQuickQuestions(next);
        if (current.current === next) {
          current.current = stored;
          setSettings(stored);
        }
      } catch (err) {
        if (current.current === next) {
          current.current = before;
          setSettings(before);
        }
        setError(err instanceof Error ? err.message : 'Your quick questions could not be saved. Please try again.');
      }
    },
    [api],
  );

  const value = useMemo(() => ({ settings, save, error }), [settings, save, error]);
  return <QuickQuestionsContext.Provider value={value}>{children}</QuickQuestionsContext.Provider>;
}

/** Without a provider (e.g. an item shown on its own), only the built-in questions, not editable. */
export function useQuickQuestions(): QuickQuestionsState {
  return useContext(QuickQuestionsContext);
}
