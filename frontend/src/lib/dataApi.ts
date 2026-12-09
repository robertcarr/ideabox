/**
 * The data layer the hooks use, with two implementations:
 * - local (lib/api.ts): the browser's own storage; local development, tests, and no sign-in configured;
 * - remote (lib/remoteApi.ts): the Ideaboard API, once someone is signed in.
 * Hooks never know which one they have (hooks/dataApi.ts provides it).
 */
import type { ActivityRecord } from './activity';
import * as local from './api';
import type { DeskItem, DeskItemPatch, ID, Idea, NewDeskItem } from './types';

export interface Dashboard {
  ideas: Idea[];
  items: DeskItem[];
  activity: Record<ID, ActivityRecord>;
}

export interface DataApi {
  mode: 'local' | 'remote';
  listIdeas(): Promise<Idea[]>;
  createIdea(title: string): Promise<Idea>;
  updateIdea(id: ID, patch: Partial<Pick<Idea, 'title' | 'tags'>>): Promise<Idea>;
  deleteIdea(id: ID): Promise<void>;
  listItems(ideaId: ID): Promise<DeskItem[]>;
  createItem(ideaId: ID, input: NewDeskItem): Promise<DeskItem>;
  /** Puts back a deleted item exactly as it was (undo). */
  restoreItem(item: DeskItem): Promise<DeskItem>;
  updateItem(ideaId: ID, id: ID, patch: DeskItemPatch): Promise<DeskItem>;
  moveItems(ideaId: ID, moves: { id: ID; x: number; y: number }[]): Promise<void>;
  deleteItem(ideaId: ID, id: ID): Promise<void>;
  dashboard(): Promise<Dashboard>;
}

export const localDataApi: DataApi = {
  mode: 'local',
  listIdeas: local.listIdeas,
  createIdea: local.createIdea,
  updateIdea: local.updateIdea,
  deleteIdea: local.deleteIdea,
  listItems: local.listItems,
  createItem: local.createItem,
  restoreItem: local.restoreItem,
  updateItem: local.updateItem,
  moveItems: async (ideaId, moves) => {
    await local.moveItems(ideaId, moves);
  },
  deleteItem: local.deleteItem,
  dashboard: local.dashboard,
};
