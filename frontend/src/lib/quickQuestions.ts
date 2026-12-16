/**
 * Quick questions on an item's sparkle panel: the app's built-in ones, plus the person's own.
 *
 * A person's question has a short button label, an optional longer question (the label is asked
 * when it is empty), and a scope: every kind of item ('all') or one kind ('note', 'sticky', …).
 * `hideBuiltIn` lists the scopes where the built-in questions are hidden, so the person's own
 * questions replace them there. Saved per person (Settings › Quick questions; the server checks the
 * same limits in backend/src/ideaboard_core/quick_questions.py).
 */
import { ITEM_ACTIONS, type AnalysisRequest } from './analyze';

export type QuickQuestionScope = 'all' | string;

export interface QuickQuestion {
  id: string;
  label: string;
  prompt: string;
  scope: QuickQuestionScope;
}

export interface QuickQuestionSettings {
  questions: QuickQuestion[];
  hideBuiltIn: QuickQuestionScope[];
}

export const QUICK_QUESTION_LIMITS = { label: 40, prompt: 500, count: 40 } as const;

export const EMPTY_QUICK_QUESTIONS: QuickQuestionSettings = { questions: [], hideBuiltIn: [] };

/** One button on the sparkle panel. */
export interface QuickQuestionButton {
  key: string;
  label: string;
  request: AnalysisRequest;
  /** The person's own question (editable), or a built-in one. */
  custom: boolean;
}

export function builtInHidden(settings: QuickQuestionSettings, kind: string): boolean {
  return settings.hideBuiltIn.includes('all') || settings.hideBuiltIn.includes(kind);
}

/** The person's own questions that apply to `kind`: those for every item first, then this kind's. */
export function customQuestionsFor(settings: QuickQuestionSettings, kind: string): QuickQuestion[] {
  return [...settings.questions.filter((q) => q.scope === 'all'), ...settings.questions.filter((q) => q.scope === kind)];
}

/** The buttons for an item of `kind`: built-in ones (unless hidden there), then the person's own. */
export function quickQuestionsFor(settings: QuickQuestionSettings, kind: string): QuickQuestionButton[] {
  const builtIn = builtInHidden(settings, kind)
    ? []
    : ITEM_ACTIONS.map((a) => ({ key: `builtin-${a.action}`, label: a.label, request: { action: a.action }, custom: false }));
  const own = customQuestionsFor(settings, kind).map((q) => ({
    key: q.id,
    label: q.label,
    request: { prompt: q.prompt.trim() || q.label, label: q.label },
    custom: true,
  }));
  return [...builtIn, ...own];
}

export function newQuickQuestionId(): string {
  return `qq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Adds or replaces a question (by id). */
export function withQuestion(settings: QuickQuestionSettings, question: QuickQuestion): QuickQuestionSettings {
  const clean = { ...question, label: question.label.trim().slice(0, QUICK_QUESTION_LIMITS.label), prompt: question.prompt.trim().slice(0, QUICK_QUESTION_LIMITS.prompt) };
  const exists = settings.questions.some((q) => q.id === question.id);
  return { ...settings, questions: exists ? settings.questions.map((q) => (q.id === question.id ? clean : q)) : [...settings.questions, clean] };
}

export function withoutQuestion(settings: QuickQuestionSettings, id: string): QuickQuestionSettings {
  return { ...settings, questions: settings.questions.filter((q) => q.id !== id) };
}

export function withBuiltInHidden(settings: QuickQuestionSettings, scope: QuickQuestionScope, hidden: boolean): QuickQuestionSettings {
  const rest = settings.hideBuiltIn.filter((s) => s !== scope);
  return { ...settings, hideBuiltIn: hidden ? [...rest, scope] : rest };
}
