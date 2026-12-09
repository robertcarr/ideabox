import { useEffect, useState, type RefObject } from 'react';
import { DESK_ITEM_DRAG_TYPE, isFileDrag, readDeskItemDrag, readFileDrag, type FileDragPayload } from '../lib/deskDrop';
import { firstImageFile } from '../lib/images';

interface Handlers {
  /** Called with an image and, for drops, the drop point in client coordinates. */
  onImage: (file: File, client?: { x: number; y: number }) => void;
  onText: (text: string) => void;
  /** A file dragged out of a folder widget and dropped on the desk. */
  onFolderFile?: (payload: FileDragPayload, client: { x: number; y: number }) => void;
  /** A desk item dragged out of an open desk folder and dropped on the desk. */
  onDeskItemOut?: (itemId: string, client: { x: number; y: number }) => void;
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * Pasting anywhere on the page (outside a text field) puts the clipboard on the
 * desk: images become image items, text becomes a sticky note. Image files
 * dropped on the desk land where they are dropped.
 *
 * Returns whether a file is being dragged over the desk, for a drop hint.
 */
export function usePasteAndDrop(target: RefObject<HTMLElement | null>, { onImage, onText, onFolderFile, onDeskItemOut }: Handlers): boolean {
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isEditable(e.target)) return;
      const image = firstImageFile(e.clipboardData);
      if (image) {
        e.preventDefault();
        onImage(image);
        return;
      }
      const text = e.clipboardData?.getData('text/plain').trim();
      if (text) {
        e.preventDefault();
        onText(text);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [onImage, onText]);

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    // Widgets that take their own drops (like folders) mark themselves with data-drop-zone.
    const inZone = (e: DragEvent) => e.target instanceof Element && e.target.closest('[data-drop-zone]') !== null;
    const fromFolder = (e: DragEvent) => {
      const types = Array.from(e.dataTransfer?.types ?? []);
      return isFileDrag(types) || types.includes(DESK_ITEM_DRAG_TYPE);
    };
    const onOver = (e: DragEvent) => {
      if (!(hasFiles(e) || fromFolder(e)) || inZone(e)) {
        setDragging(false);
        return;
      }
      e.preventDefault();
      setDragging(true);
    };
    const onLeave = (e: DragEvent) => {
      if (e.relatedTarget instanceof Node && el.contains(e.relatedTarget)) return;
      setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      setDragging(false);
      if (inZone(e)) return;
      const deskItemId = readDeskItemDrag(e.dataTransfer);
      if (deskItemId) {
        e.preventDefault();
        onDeskItemOut?.(deskItemId, { x: e.clientX, y: e.clientY });
        return;
      }
      const payload = readFileDrag(e.dataTransfer);
      if (payload) {
        e.preventDefault();
        onFolderFile?.(payload, { x: e.clientX, y: e.clientY });
        return;
      }
      const image = firstImageFile(e.dataTransfer);
      if (!image) return;
      e.preventDefault();
      onImage(image, { x: e.clientX, y: e.clientY });
    };
    el.addEventListener('dragover', onOver);
    el.addEventListener('dragleave', onLeave);
    el.addEventListener('drop', onDrop);
    return () => {
      el.removeEventListener('dragover', onOver);
      el.removeEventListener('dragleave', onLeave);
      el.removeEventListener('drop', onDrop);
    };
  }, [target, onImage, onFolderFile, onDeskItemOut]);

  return dragging;
}
