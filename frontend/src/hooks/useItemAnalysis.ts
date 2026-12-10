import { useCallback, useRef, useState } from 'react';
import { analysisFromAnswer, analysisToNote, analysisToTodos, analyzeItem, modelRequest, type AnalysisRequest, type ItemAnalysis } from '../lib/analyze';
import type { DeskItem } from '../lib/types';
import { widthOf } from '../plugins/registry';
import { useDataApi } from './dataApi';
import { useWorkspace } from './workspace';

export type AnalysisStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface UseItemAnalysis {
  status: AnalysisStatus;
  result: ItemAnalysis | null;
  error: string | null;
  /** What has been added to the desk from the current result. */
  pinned: { note: boolean; todos: boolean };
  run: (request: AnalysisRequest) => Promise<void>;
  retry: () => void;
  pinNote: () => Promise<void>;
  addTodos: () => Promise<void>;
  reset: () => void;
}

/** Ask the assistant about one item, then optionally pin what it said next to the item. */
export function useItemAnalysis(item: DeskItem): UseItemAnalysis {
  const { idea, items, addItem } = useWorkspace();
  // Signed in, the model on the server answers; otherwise the built-in rules do.
  const { askAssistant } = useDataApi();
  const [status, setStatus] = useState<AnalysisStatus>('idle');
  const [result, setResult] = useState<ItemAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pinned, setPinned] = useState({ note: false, todos: false });
  const lastRequest = useRef<AnalysisRequest>({ action: 'feedback' });
  // Ignore answers to a request that has since been replaced.
  const requestId = useRef(0);

  const run = useCallback(
    async (request: AnalysisRequest) => {
      const id = ++requestId.current;
      lastRequest.current = request;
      setStatus('loading');
      setError(null);
      setPinned({ note: false, todos: false });
      try {
        const analysis = askAssistant
          ? analysisFromAnswer(item, request, (await askAssistant(modelRequest(request).text, { ideaId: item.ideaId, itemId: item.id })).text)
          : await analyzeItem({ idea, items }, item, request);
        if (id !== requestId.current) return;
        setResult(analysis);
        setStatus('ready');
      } catch (err) {
        if (id !== requestId.current) return;
        setError(err instanceof Error ? err.message : 'The assistant could not analyze this item.');
        setStatus('error');
      }
    },
    [idea, items, item, askAssistant],
  );

  /** Just right of the item, so the answer sits beside what it is about. */
  const beside = useCallback(
    (offsetY: number) => ({ x: item.x + widthOf(item) + 24, y: item.y + offsetY }),
    [item],
  );

  const pinNote = useCallback(async () => {
    if (!result) return;
    if (await addItem(analysisToNote(item, result), beside(0))) setPinned((p) => ({ ...p, note: true }));
  }, [addItem, beside, item, result]);

  const addTodos = useCallback(async () => {
    if (!result || result.todos.length === 0) return;
    if (await addItem(analysisToTodos(item, result), beside(pinned.note ? 48 : 0))) setPinned((p) => ({ ...p, todos: true }));
  }, [addItem, beside, item, result, pinned.note]);

  const reset = useCallback(() => {
    requestId.current++;
    setStatus('idle');
    setResult(null);
    setError(null);
    setPinned({ note: false, todos: false });
  }, []);

  return {
    status,
    result,
    error,
    pinned,
    run,
    retry: useCallback(() => void run(lastRequest.current), [run]),
    pinNote,
    addTodos,
    reset,
  };
}
