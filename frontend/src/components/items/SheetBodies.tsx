import AddIcon from '@mui/icons-material/Add';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { Box, Button, InputBase, Link, Stack, TextField, Typography } from '@mui/material';
import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useSheet } from '../../hooks/useSheet';
import { parseGoogleSheetsUrl } from '../../lib/embed';
import { cellName, colName, formatValue, isError } from '../../lib/sheet';
import type { EmbedItem, SheetItem } from '../../lib/types';
import { desk } from '../../theme/tokens';
import type { OnItemChange } from './ItemBodies';

const headerCellSx = {
  bgcolor: 'desk.main',
  color: 'text.secondary',
  typography: 'body2',
  fontWeight: 600,
  border: 1,
  borderColor: 'desk.line',
  px: 0.5,
  textAlign: 'center',
} as const;

export function SheetBody({ item, onChange }: { item: SheetItem; onChange: OnItemChange }) {
  const sheet = useSheet(item, onChange);
  const [focused, setFocused] = useState<string | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  const focusCell = (r: number, c: number) =>
    tableRef.current?.querySelector<HTMLInputElement>(`input[data-cell="${r}:${c}"]`)?.focus();

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      focusCell(e.shiftKey ? Math.max(0, r - 1) : Math.min(sheet.rows - 1, r + 1), c);
    } else if (e.key === 'ArrowDown' && r < sheet.rows - 1) {
      e.preventDefault();
      focusCell(r + 1, c);
    } else if (e.key === 'ArrowUp' && r > 0) {
      e.preventDefault();
      focusCell(r - 1, c);
    }
  };

  return (
    <Stack spacing={1}>
      <InputBase
        value={item.title}
        onChange={(e) => onChange({ title: e.target.value }, { debounce: true })}
        placeholder="Untitled sheet"
        slotProps={{ input: { 'aria-label': 'Sheet title' } }}
        sx={{ typography: 'h3', width: '100%', '& input': { p: 0 } }}
      />
      <Box sx={{ overflowX: 'auto' }}>
        <Box component="table" ref={tableRef} aria-label={item.title || 'Spreadsheet'} sx={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}>
          <colgroup>
            <col style={{ width: 32 }} />
            {Array.from({ length: sheet.cols }, (_, c) => (
              <col key={c} style={{ width: 112 }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <Box component="th" sx={headerCellSx} aria-hidden="true" />
              {Array.from({ length: sheet.cols }, (_, c) => (
                <Box component="th" scope="col" key={c} sx={headerCellSx}>
                  {colName(c)}
                </Box>
              ))}
            </tr>
          </thead>
          <tbody>
            {item.cells.map((row, r) => (
              <tr key={r}>
                <Box component="th" scope="row" sx={headerCellSx}>
                  {r + 1}
                </Box>
                {row.map((raw, c) => {
                  const name = cellName(r, c);
                  const value = sheet.values[r]?.[c] ?? '';
                  const editing = focused === name;
                  const bad = isError(value);
                  return (
                    <Box component="td" key={c} sx={{ border: 1, borderColor: 'desk.line', p: 0, bgcolor: raw.startsWith('=') && !editing ? 'desk.suggestion' : 'background.paper' }}>
                      <InputBase
                        value={editing ? raw : formatValue(value)}
                        onFocus={() => setFocused(name)}
                        onBlur={() => setFocused(null)}
                        onChange={(e) => sheet.setCell(r, c, e.target.value)}
                        onKeyDown={(e) => onKeyDown(e as KeyboardEvent<HTMLInputElement>, r, c)}
                        onPaste={(e) => {
                          if (sheet.pasteAt(r, c, e.clipboardData.getData('text/plain'))) e.preventDefault();
                        }}
                        slotProps={{
                          input: {
                            'aria-label': `Cell ${name}`,
                            'aria-invalid': bad || undefined,
                            'data-cell': `${r}:${c}`,
                          } as object,
                        }}
                        sx={{
                          width: '100%',
                          typography: 'body2',
                          color: bad ? 'error.main' : 'text.primary',
                          fontWeight: r === 0 ? 600 : 400,
                          '& input': { px: 0.75, py: 0.75, textAlign: typeof value === 'number' && !editing ? 'right' : 'left' },
                          '&.Mui-focused': { outline: 2, outlineColor: 'primary.main', outlineOffset: -2 },
                        }}
                      />
                    </Box>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </Box>
      </Box>
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Button size="small" startIcon={<AddIcon />} onClick={sheet.addRow} disabled={!sheet.canAddRow}>
          Row
        </Button>
        <Button size="small" startIcon={<AddIcon />} onClick={sheet.addColumn} disabled={!sheet.canAddColumn}>
          Column
        </Button>
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1, minWidth: 180 }}>
          Formulas start with =, for example =SUM(B2:B5)
        </Typography>
      </Stack>
    </Stack>
  );
}

export function EmbedBody({ item, onChange }: { item: EmbedItem; onChange: OnItemChange }) {
  const embed = useMemo(() => parseGoogleSheetsUrl(item.url), [item.url]);
  const [editing, setEditing] = useState(!embed);
  const [draft, setDraft] = useState(item.url);
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!parseGoogleSheetsUrl(draft)) {
      setError('That is not a Google Sheets link. It should start with https://docs.google.com/spreadsheets/');
      return;
    }
    setError(null);
    onChange({ url: draft.trim() });
    setEditing(false);
  };

  return (
    <Stack spacing={1}>
      <InputBase
        value={item.title}
        onChange={(e) => onChange({ title: e.target.value }, { debounce: true })}
        placeholder="Google Sheet"
        slotProps={{ input: { 'aria-label': 'Embed title' } }}
        sx={{ typography: 'h3', width: '100%', '& input': { p: 0 } }}
      />
      {editing || !embed ? (
        <Stack component="form" spacing={1} onSubmit={submit} noValidate>
          <TextField
            label="Google Sheets link"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            size="small"
            fullWidth
            autoFocus
            error={Boolean(error)}
            helperText={error ?? 'Copy the link from Share or the address bar in Google Sheets.'}
            slotProps={{ formHelperText: { role: error ? 'alert' : undefined } }}
          />
          <Stack direction="row" spacing={1}>
            <Button type="submit" variant="contained" size="small">
              Embed
            </Button>
            {embed && (
              <Button size="small" color="inherit" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            )}
          </Stack>
        </Stack>
      ) : (
        <>
          <Box
            component="iframe"
            src={embed.embedUrl}
            title={`Google Sheet: ${item.title || 'embedded sheet'}`}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            sx={{ width: '100%', height: desk.embedHeight, border: 1, borderColor: 'desk.line', borderRadius: 1, bgcolor: 'background.paper', display: 'block' }}
          />
          <Typography variant="body2" color="text.secondary">
            {embed.published
              ? 'Published sheet: anyone with the link can view it.'
              : 'Shows the sheet if you are signed in to Google with access to it. The assistant cannot read embedded sheets.'}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Link href={embed.openUrl} target="_blank" rel="noopener noreferrer" variant="body2" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, minHeight: 44 }}>
              Open in Google Sheets <OpenInNewIcon fontSize="inherit" aria-hidden="true" />
              <Box component="span" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
                (opens in a new tab)
              </Box>
            </Link>
            <Button
              size="small"
              color="inherit"
              onClick={() => {
                setDraft(item.url);
                setEditing(true);
              }}
            >
              Change link
            </Button>
          </Stack>
        </>
      )}
    </Stack>
  );
}
