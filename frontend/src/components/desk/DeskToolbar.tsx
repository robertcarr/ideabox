import GridIcon from '@mui/icons-material/Grid4x4';
import ImageIcon from '@mui/icons-material/ImageOutlined';
import { Divider, IconButton, Paper, Tooltip } from '@mui/material';
import { useRef } from 'react';
import type { DeskItemKind } from '../../lib/types';
import { desk } from '../../theme/tokens';
import { toolbarKinds } from '../../plugins/registry';

interface Props {
  onAdd: (kind: DeskItemKind) => void;
  onImageFile: (file: File) => void;
  /** Whether items snap to the desk's grid, and turning that on or off. */
  snap: boolean;
  onSnapChange: (on: boolean) => void;
}

export function DeskToolbar({ onAdd, onImageFile, snap, onSnapChange }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <Paper
      data-tour="desk-toolbar"
      role="toolbar"
      aria-label="Add to desk"
      aria-orientation="vertical"
      variant="outlined"
      sx={{ position: 'absolute', left: 16, top: 16, zIndex: desk.layers.overlay, p: 0.5, display: 'flex', flexDirection: 'column', gap: 0.5 }}
    >
      {/* One button per kind that plugins put on the toolbar. */}
      {toolbarKinds().map(({ kind, toolbar, icon: Icon }) => (
        <Tooltip key={kind} title={toolbar!.label} placement="right">
          <IconButton aria-label={toolbar!.label} onClick={() => onAdd(kind)} sx={{ color: 'text.primary' }}>
            <Icon />
          </IconButton>
        </Tooltip>
      ))}
      <Tooltip title="Add image" placement="right">
        <IconButton aria-label="Add image" onClick={() => fileInput.current?.click()} sx={{ color: 'text.primary' }}>
          <ImageIcon />
        </IconButton>
      </Tooltip>
      <Divider flexItem sx={{ my: 0.25 }} />
      <Tooltip title={snap ? 'Snap to grid is on: items line up with the dots' : 'Snap to grid is off: place items anywhere'} placement="right">
        <IconButton
          aria-label="Snap to grid"
          aria-pressed={snap}
          onClick={() => onSnapChange(!snap)}
          sx={{ color: snap ? 'primary.main' : 'text.primary', bgcolor: snap ? 'primary.light' : undefined, '&:hover': { bgcolor: snap ? 'primary.light' : undefined } }}
        >
          <GridIcon />
        </IconButton>
      </Tooltip>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onImageFile(file);
          e.target.value = '';
        }}
      />
    </Paper>
  );
}
