import FolderIcon from '@mui/icons-material/Folder';
import FolderOpenIcon from '@mui/icons-material/FolderOpen';
import { Badge, Box, Button, ButtonBase, InputBase, Stack, Typography } from '@mui/material';
import { useState, type DragEvent } from 'react';
import { useCollectionHover, useDeskPlacement } from '../../hooks/deskDrop';
import { useWorkspace } from '../../hooks/workspace';
import { contentsOf, DESK_ITEM_DRAG_TYPE, readDeskItemDrag } from '../../lib/deskDrop';
import { itemLabel } from '../../lib/labels';
import type { CollectionItem, DeskItem } from '../../lib/types';
import { findKind } from '../../plugins/registry';
import type { OnItemChange } from './ItemBodies';

function ContentIcon({ item }: { item: DeskItem }) {
  if (item.kind === 'image') {
    return <Box component="img" src={item.src} alt="" sx={{ width: 32, height: 32, objectFit: 'cover', borderRadius: 0.5, flexShrink: 0 }} />;
  }
  const Icon = findKind(item.kind)?.icon ?? FolderIcon;
  return (
    <Box sx={{ width: 32, display: 'flex', justifyContent: 'center', color: 'text.secondary', flexShrink: 0 }}>
      <Icon fontSize="small" aria-hidden />
    </Box>
  );
}

/**
 * A desk folder: an icon that holds desk items to tidy the desk. Drag items onto
 * it by their handle; open it to see them, drag them back out or use Take out.
 */
export function CollectionBody({ item, onChange }: { item: CollectionItem; onChange: OnItemChange }) {
  const { items } = useWorkspace();
  const placement = useDeskPlacement();
  const hoverFromDesk = useCollectionHover() === item.id;
  const [dragOver, setDragOver] = useState(false);
  const contents = contentsOf(items, item.id);
  const open = Boolean(item.open);
  const name = item.title || 'Desk folder';
  const highlight = hoverFromDesk || dragOver;

  const isDeskItemDrag = (e: DragEvent) => Array.from(e.dataTransfer.types).includes(DESK_ITEM_DRAG_TYPE);

  return (
    <Box
      data-collection-item={item.id}
      // Rows dragged here from another desk folder are handled below, not by the desk.
      data-drop-zone
      onDragOver={(e) => {
        if (!isDeskItemDrag(e)) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setDragOver(false);
      }}
      onDrop={(e) => {
        setDragOver(false);
        const id = readDeskItemDrag(e.dataTransfer);
        if (!id) return;
        e.preventDefault();
        placement?.putInCollection(id, item.id);
      }}
    >
      <Stack spacing={0.5} sx={{ alignItems: 'center' }}>
        <ButtonBase
          onClick={() => onChange({ open: !open })}
          aria-expanded={open}
          aria-label={`${open ? 'Close' : 'Open'} desk folder ${name}, ${contents.length} item${contents.length === 1 ? '' : 's'}`}
          sx={{
            borderRadius: 2,
            p: 1,
            outline: highlight ? 2 : 0,
            outlineStyle: 'dashed',
            outlineColor: 'primary.main',
            bgcolor: highlight ? 'desk.suggestion' : 'transparent',
            '&:hover': { bgcolor: 'desk.suggestion' },
          }}
        >
          <Badge badgeContent={contents.length} color="primary" max={99} overlap="circular" anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
            {open ? (
              <FolderOpenIcon aria-hidden="true" sx={{ fontSize: 64, color: 'idea.blue' }} />
            ) : (
              <FolderIcon aria-hidden="true" sx={{ fontSize: 64, color: 'idea.blue' }} />
            )}
          </Badge>
        </ButtonBase>
        <InputBase
          value={item.title}
          onChange={(e) => onChange({ title: e.target.value }, { debounce: true })}
          placeholder="Desk folder"
          slotProps={{ input: { 'aria-label': 'Desk folder name', style: { textAlign: 'center' } } }}
          sx={{ typography: 'body2', fontWeight: 600, width: '100%', '& input': { p: 0.25 } }}
        />
      </Stack>

      {open && (
        <Box sx={{ mt: 1, bgcolor: 'background.paper', border: 1, borderColor: 'desk.line', borderRadius: 1 }}>
          {contents.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>
              Empty. Drag desk items onto this folder by their handle.
            </Typography>
          ) : (
            <Box component="ul" aria-label={`In ${name}`} sx={{ listStyle: 'none', m: 0, p: 0.5, maxHeight: 320, overflowY: 'auto' }}>
              {contents.map((c) => {
                const label = itemLabel(c);
                return (
                  <Stack
                    component="li"
                    key={c.id}
                    direction="row"
                    spacing={1}
                    draggable
                    onDragStart={(e: DragEvent) => {
                      e.dataTransfer.setData(DESK_ITEM_DRAG_TYPE, JSON.stringify({ itemId: c.id }));
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    title="Drag onto the desk to take it out"
                    sx={{ alignItems: 'center', minHeight: 44, px: 0.5, borderRadius: 1, cursor: 'grab', '&:hover': { bgcolor: 'desk.main' } }}
                  >
                    <ContentIcon item={c} />
                    <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
                      {label}
                    </Typography>
                    {placement && (
                      <Button size="small" color="inherit" aria-label={`Take out ${label}`} onClick={() => placement.takeOutOfCollection(c.id)} sx={{ flexShrink: 0 }}>
                        Take out
                      </Button>
                    )}
                  </Stack>
                );
              })}
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}
