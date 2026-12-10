import ImageIcon from '@mui/icons-material/ImageOutlined';
import { IconButton, Paper, Tooltip } from '@mui/material';
import { useRef } from 'react';
import type { DeskItemKind } from '../../lib/types';
import { desk } from '../../theme/tokens';
import { toolbarKinds } from '../../plugins/registry';

interface Props {
  onAdd: (kind: DeskItemKind) => void;
  onImageFile: (file: File) => void;
}

export function DeskToolbar({ onAdd, onImageFile }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <Paper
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
