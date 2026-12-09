import { useCallback, useEffect, useMemo, useState } from 'react';
import { summarizeActivity, type ActivityRecord, type ActivitySummary } from '../lib/activity';
import * as api from '../lib/api';
import type { DeskItem, ID, Idea, LoadStatus, Todo } from '../lib/types';

export interface DashboardTodo {
  idea: Idea;
  itemId: ID;
  todo: Todo;
}

export interface DashboardReminder {
  idea: Idea;
  itemId: ID;
  text: string;
  at: string;
}

export interface IdeaSummary {
  idea: Idea;
  itemCount: number;
  openTodos: number;
  pendingSuggestions: number;
  activity: ActivitySummary;
}

/** Everything Home knows, for the Home assistant. */
export interface DashboardData {
  ideas: Idea[];
  items: DeskItem[];
  activity: Record<ID, ActivityRecord>;
}

export interface UseDashboard {
  status: LoadStatus;
  error: string | null;
  reload: () => void;
  todos: DashboardTodo[];
  reminders: DashboardReminder[];
  summaries: IdeaSummary[];
  toggleTodo: (entry: DashboardTodo) => void;
  data: DashboardData;
}

export function useDashboard(): UseDashboard {
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [items, setItems] = useState<DeskItem[]>([]);
  const [activity, setActivity] = useState<Record<ID, ActivityRecord>>({});
  // When the data was loaded: activity is measured against this, not the render time.
  const [loadedAt, setLoadedAt] = useState(0);

  const reload = useCallback(() => {
    setStatus('loading');
    setError(null);
    Promise.all([api.listIdeas(), api.listAllItems(), api.listActivity()])
      .then(([i, it, act]) => {
        setIdeas(i);
        setItems(it);
        setActivity(act);
        setLoadedAt(Date.now());
        setStatus('ready');
      })
      .catch((err: Error) => {
        setError(err.message);
        setStatus('error');
      });
  }, []);

  useEffect(reload, [reload]);

  const derived = useMemo(() => {
    const byId = new Map(ideas.map((i) => [i.id, i]));
    const live = items.filter((i) => !i.pending && byId.has(i.ideaId));
    const todos: DashboardTodo[] = live
      .flatMap((item) => (item.kind === 'todos' ? item.todos.map((todo) => ({ idea: byId.get(item.ideaId)!, itemId: item.id, todo })) : []))
      .filter((t) => !t.todo.done)
      .sort((a, b) => (a.todo.due ?? '9999').localeCompare(b.todo.due ?? '9999'));
    const reminders: DashboardReminder[] = live
      .flatMap((item) => (item.kind === 'reminder' ? [{ idea: byId.get(item.ideaId)!, itemId: item.id, text: item.text, at: item.at }] : []))
      .sort((a, b) => a.at.localeCompare(b.at));
    const now = new Date(loadedAt);
    const summaries: IdeaSummary[] = ideas.map((idea) => {
      const own = items.filter((i) => i.ideaId === idea.id);
      return {
        idea,
        itemCount: own.filter((i) => !i.pending).length,
        openTodos: own.flatMap((i) => (i.kind === 'todos' && !i.pending ? i.todos.filter((t) => !t.done) : [])).length,
        pendingSuggestions: own.filter((i) => i.pending).length,
        activity: summarizeActivity(idea.id, activity[idea.id], now),
      };
    });
    // Most active first, so what is moving is what you see.
    summaries.sort((a, b) => b.activity.score - a.activity.score);
    return { todos, reminders, summaries };
  }, [ideas, items, activity, loadedAt]);

  const toggleTodo = useCallback(
    (entry: DashboardTodo) => {
      const item = items.find((i) => i.id === entry.itemId);
      if (!item || item.kind !== 'todos') return;
      const todos = item.todos.map((t) => (t.id === entry.todo.id ? { ...t, done: !t.done } : t));
      setItems((list) => list.map((i) => (i.id === item.id ? { ...item, todos } : i)));
      api.updateItem(item.ideaId, item.id, { todos }).catch((err: Error) => setError(err.message));
    },
    [items],
  );

  const data = useMemo(() => ({ ideas, items, activity }), [ideas, items, activity]);
  return { status, error, reload, ...derived, toggleTodo, data };
}
