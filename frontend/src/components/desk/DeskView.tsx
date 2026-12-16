import { Alert, Box, Button, Snackbar, Typography } from '@mui/material';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTour } from '../../hooks/tour';
import { GridSnapContext, useGridSnapSetting } from '../../hooks/deskGrid';
import { useAssistant } from '../../hooks/useAssistant';
import { CollectionHoverContext, DeskPlacementContext, FolderHoverContext } from '../../hooks/deskDrop';
import { onDesk, type DeskDropTarget, type FileDragPayload } from '../../lib/deskDrop';
import type { CollectionItem } from '../../lib/types';
import { placeOnDesk, type Point, type UseDesk } from '../../hooks/useDesk';
import { usePasteAndDrop } from '../../hooks/usePasteAndDrop';
import { itemFromPastedText, newItemOf } from '../../lib/defaults';
import { widthOf } from '../../plugins/registry';
import type { DeskItem, DeskItemKind, Idea } from '../../lib/types';
import { desk as deskTokens } from '../../theme/tokens';
import { visuallyHidden } from '../../theme/a11y';
import { EmptyState, ErrorState, LoadingState } from '../StateViews';
import { AssistantBar } from './AssistantBar';
import { MOVE_HELP_ID, RESIZE_HELP_ID } from './DeskItemFrame';
import { DeskItemView } from './DeskItemView';
import { DeskToolbar } from './DeskToolbar';

interface Props {
  idea: Idea;
  desk: UseDesk;
  onAddTags: (tags: string[]) => void;
}

/** Puts keyboard focus in the first field of a new item, once it has rendered. */
function focusItem(item: DeskItem | null) {
  if (!item) return;
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>(`[data-item-id="${item.id}"]`);
    el?.querySelector<HTMLElement>('[contenteditable="true"], textarea, input:not([type="checkbox"]), button')?.focus();
  });
}

export function DeskView({ idea, desk, onAddTags }: Props) {
  // The first time someone sees a desk with cards on it, the tour starts (once per person).
  const { autoStart } = useTour();
  const deskReady = desk.status === 'ready' && desk.items.length > 0;
  useEffect(() => {
    if (deskReady) autoStart();
  }, [deskReady, autoStart]);

  const scroller = useRef<HTMLDivElement>(null);
  const [snap, setSnap] = useGridSnapSetting();
  const [dropHover, setDropHover] = useState<DeskDropTarget | null>(null);
  const folderHover = dropHover?.kind === 'folder' ? dropHover : null;
  const collectionHover = dropHover?.kind === 'collection' ? dropHover.collectionId : null;
  // Only items not tucked into a desk folder are drawn on the desk.
  const visible = useMemo(() => onDesk(desk.items), [desk.items]);
  const collections = useMemo(() => desk.items.filter((i): i is CollectionItem => i.kind === 'collection'), [desk.items]);
  const itemActions = useMemo(() => ({ ...desk, setDropHover, collections }), [desk, collections]);

  /** A spot near the top-middle of what is on screen, for new items. */
  const visibleSpot = useCallback((kind: DeskItemKind): Point => {
    const el = scroller.current;
    if (!el) return { x: 120, y: 120 };
    const jitter = Math.round(Math.random() * 40);
    return {
      x: el.scrollLeft + el.clientWidth / 2 - widthOf({ kind }) / 2 + jitter,
      y: el.scrollTop + Math.min(120, el.clientHeight / 4) + jitter,
    };
  }, []);

  const clientToDesk = useCallback((client: Point): Point => {
    const el = scroller.current;
    if (!el) return client;
    const rect = el.getBoundingClientRect();
    return { x: client.x - rect.left + el.scrollLeft, y: client.y - rect.top + el.scrollTop };
  }, []);

  const { addItem, addImage } = desk;

  const add = useCallback(
    async (kind: DeskItemKind) => {
      const spot = visibleSpot(kind);
      focusItem(await addItem(newItemOf(kind), placeOnDesk({ kind }, spot.x, spot.y, snap)));
    },
    [addItem, visibleSpot, snap],
  );

  const onImage = useCallback(
    async (file: File, client?: Point) => {
      const at = client ? clientToDesk(client) : visibleSpot('image');
      focusItem(await addImage(file, at));
    },
    [addImage, clientToDesk, visibleSpot],
  );

  const onText = useCallback(
    async (text: string) => {
      const input = itemFromPastedText(text);
      focusItem(await addItem(input, visibleSpot(input.kind)));
    },
    [addItem, visibleSpot],
  );

  const { moveOutOfFolder } = desk;
  const onFolderFile = useCallback(
    (payload: FileDragPayload, client: Point) => {
      const at = clientToDesk(client);
      // Centre the image under the pointer.
      void moveOutOfFolder(payload.folderItemId, payload.entryId, { x: at.x - widthOf({ kind: 'image' }) / 2, y: at.y - 40 });
    },
    [moveOutOfFolder, clientToDesk],
  );
  const { moveIntoCollection, takeOutOfCollection } = desk;
  const placement = useMemo(
    () => ({
      placeOnDesk: (folderItemId: string, entryId: string) => void moveOutOfFolder(folderItemId, entryId),
      putInCollection: (itemId: string, collectionId: string) => void moveIntoCollection(itemId, collectionId),
      takeOutOfCollection: (itemId: string) => takeOutOfCollection(itemId),
    }),
    [moveOutOfFolder, moveIntoCollection, takeOutOfCollection],
  );
  // A row dragged out of an open desk folder and dropped on the desk lands under the pointer.
  const onDeskItemOut = useCallback(
    (itemId: string, client: Point) => {
      const at = clientToDesk(client);
      takeOutOfCollection(itemId, { x: at.x - 40, y: at.y - 20 });
    },
    [takeOutOfCollection, clientToDesk],
  );

  const dragging = usePasteAndDrop(scroller, { onImage, onText, onFolderFile, onDeskItemOut });

  const assistant = useAssistant({
    idea,
    items: desk.items,
    addSuggestions: desk.addSuggestions,
    applyMoves: desk.applyMoves,
    addTags: onAddTags,
    fetchAdded: desk.fetchAdded,
  });

  return (
    <Box sx={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex' }}>
      <Box component="p" id={MOVE_HELP_ID} sx={visuallyHidden}>
        Drag to move, or use the arrow keys. Hold Shift to move further. Press Delete to remove.
      </Box>
      <Box component="p" id={RESIZE_HELP_ID} sx={visuallyHidden}>
        Drag to change the width, or use the left and right arrow keys. Hold Shift for bigger steps. Home goes back to the usual width.
      </Box>

      <DeskToolbar onAdd={add} onImageFile={(f) => onImage(f)} snap={snap} onSnapChange={setSnap} />

      <Box
        ref={scroller}
        role="region"
        aria-label={`Desk for ${idea.title}`}
        sx={{
          flex: 1,
          overflow: 'auto',
          borderTop: 1,
          borderColor: 'desk.line',
          outline: dragging ? 3 : 0,
          outlineColor: 'primary.main',
          outlineOffset: -3,
        }}
      >
        <Box
          sx={{
            position: 'relative',
            width: deskTokens.width,
            height: deskTokens.height,
            bgcolor: 'desk.main',
            backgroundImage: (t) => `radial-gradient(${t.palette.desk.dot} 1px, transparent 1px)`,
            backgroundSize: `${deskTokens.dotSpacing}px ${deskTokens.dotSpacing}px`,
          }}
        >
          <GridSnapContext.Provider value={snap}>
            <DeskPlacementContext.Provider value={placement}>
              <FolderHoverContext.Provider value={folderHover}>
                <CollectionHoverContext.Provider value={collectionHover}>
                  {desk.status === 'ready' && visible.map((item) => <DeskItemView key={item.id} item={item} actions={itemActions} />)}
                </CollectionHoverContext.Provider>
              </FolderHoverContext.Provider>
            </DeskPlacementContext.Provider>
          </GridSnapContext.Provider>
        </Box>
      </Box>

      {/* Loading, error and empty states sit over the desk, clear of the toolbar. */}
      {desk.status !== 'ready' || desk.items.length === 0 ? (
        <Box sx={{ position: 'absolute', top: 24, left: 96, right: 24, maxWidth: 640, mx: 'auto', zIndex: deskTokens.layers.overlay - 1 }}>
          {desk.status === 'loading' && <LoadingState label="Loading desk" rows={2} />}
          {desk.status === 'error' && <ErrorState message={desk.error ?? 'Could not load this desk.'} onRetry={desk.reload} />}
          {desk.status === 'ready' && desk.items.length === 0 && (
            <Box sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'desk.line', borderRadius: 2 }}>
              <EmptyState
                title="This desk is empty"
                action={
                  <Button variant="contained" onClick={() => add('note')}>
                    Add a note
                  </Button>
                }
              >
                Paste an image, text, a web address, cells from a spreadsheet or a Google Sheets link anywhere, drop an image file here, or add something from the toolbar.
              </EmptyState>
            </Box>
          )}
        </Box>
      ) : null}

      {dragging && (
        <Typography
          variant="h3"
          component="p"
          sx={{ position: 'absolute', top: 24, left: '50%', transform: 'translateX(-50%)', zIndex: deskTokens.layers.overlay, bgcolor: 'background.paper', px: 2, py: 1, borderRadius: 1 }}
        >
          Drop it to put it on the desk
        </Typography>
      )}

      <AssistantBar assistant={assistant} onAsk={(p) => assistant.ask(p, visibleSpot('note'))} />

      <Snackbar
        open={Boolean(desk.lastRemoved)}
        autoHideDuration={6000}
        message="Item deleted"
        action={
          <Button color="inherit" onClick={desk.undoRemove}>
            Undo
          </Button>
        }
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      />
      <Snackbar open={Boolean(desk.notice)} autoHideDuration={5000} onClose={desk.clearNotice} message={desk.notice} anchorOrigin={{ vertical: 'top', horizontal: 'center' }} />
      <Snackbar open={Boolean(desk.saveError)} anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
        <Alert severity="error" role="alert" onClose={desk.clearSaveError}>
          {desk.saveError}
        </Alert>
      </Snackbar>
    </Box>
  );
}
