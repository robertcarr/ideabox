import { createContext, useContext } from 'react';
import type { FolderDropTarget } from '../lib/deskDrop';

/** The folder a desk item is being dragged over, so that folder can highlight itself. */
export const FolderHoverContext = createContext<FolderDropTarget | null>(null);

export function useFolderHover(): FolderDropTarget | null {
  return useContext(FolderHoverContext);
}

/** Lets a folder widget put one of its files on the desk (the keyboard alternative to dragging it out). */
export interface DeskPlacement {
  placeOnDesk: (folderItemId: string, entryId: string) => void;
  /** Puts a desk item into a desk folder (e.g. a row dragged from one desk folder to another). */
  putInCollection: (itemId: string, collectionId: string) => void;
  /** Takes an item out of its desk folder and back onto the desk. */
  takeOutOfCollection: (itemId: string) => void;
}

/** The desk folder a desk item is being dragged over, so it can highlight itself. */
export const CollectionHoverContext = createContext<string | null>(null);

export function useCollectionHover(): string | null {
  return useContext(CollectionHoverContext);
}

export const DeskPlacementContext = createContext<DeskPlacement | null>(null);

export function useDeskPlacement(): DeskPlacement | null {
  return useContext(DeskPlacementContext);
}
