import { createContext, useContext } from 'react';
import type { DeskItem, Idea, NewDeskItem } from '../lib/types';
import type { Point } from './useDesk';

/** What any part of an idea's tab needs to talk to the assistant about one item. */
export interface Workspace {
  idea: Idea;
  items: DeskItem[];
  addItem: (input: NewDeskItem, at?: Point) => Promise<DeskItem | null>;
}

export const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const ws = useContext(WorkspaceContext);
  if (!ws) throw new Error('useWorkspace must be used inside an idea tab (WorkspaceContext.Provider).');
  return ws;
}
