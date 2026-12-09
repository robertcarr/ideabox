import FormatBoldIcon from '@mui/icons-material/FormatBold';
import FormatItalicIcon from '@mui/icons-material/FormatItalic';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import FormatListNumberedIcon from '@mui/icons-material/FormatListNumbered';
import TitleIcon from '@mui/icons-material/Title';
import { Box, IconButton, Stack } from '@mui/material';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import type { ReactNode } from 'react';

interface Props {
  /** Initial HTML. Later changes to this prop are ignored, so typing is never interrupted. */
  html: string;
  label: string;
  onChange: (html: string) => void;
  /** Larger type, for the Notes view. */
  roomy?: boolean;
}

export function RichTextEditor({ html, label, onChange, roomy = false }: Props) {
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [3] } })],
    content: html,
    editorProps: {
      attributes: { 'aria-label': label, role: 'textbox', 'aria-multiline': 'true' },
    },
    onUpdate: ({ editor: e }) => onChange(e.getHTML()),
  });

  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive('bold') ?? false,
      italic: e?.isActive('italic') ?? false,
      heading: e?.isActive('heading') ?? false,
      bullet: e?.isActive('bulletList') ?? false,
      ordered: e?.isActive('orderedList') ?? false,
    }),
  });

  const tool = (name: string, pressed: boolean, run: () => void, icon: ReactNode) => (
    <IconButton
      aria-label={name}
      aria-pressed={pressed}
      size="small"
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
      sx={{ color: pressed ? 'primary.main' : 'text.secondary', bgcolor: pressed ? 'primary.light' : 'transparent' }}
    >
      {icon}
    </IconButton>
  );

  return (
    <Box>
      <Stack direction="row" role="toolbar" aria-label={`Formatting for ${label}`} sx={{ mb: 0.5, flexWrap: 'wrap' }}>
        {tool('Bold', active?.bold ?? false, () => editor?.chain().focus().toggleBold().run(), <FormatBoldIcon fontSize="small" />)}
        {tool('Italic', active?.italic ?? false, () => editor?.chain().focus().toggleItalic().run(), <FormatItalicIcon fontSize="small" />)}
        {tool('Heading', active?.heading ?? false, () => editor?.chain().focus().toggleHeading({ level: 3 }).run(), <TitleIcon fontSize="small" />)}
        {tool('Bulleted list', active?.bullet ?? false, () => editor?.chain().focus().toggleBulletList().run(), <FormatListBulletedIcon fontSize="small" />)}
        {tool('Numbered list', active?.ordered ?? false, () => editor?.chain().focus().toggleOrderedList().run(), <FormatListNumberedIcon fontSize="small" />)}
      </Stack>
      <Box
        sx={{
          typography: 'body1',
          fontSize: roomy ? '1rem' : undefined,
          '& .ProseMirror': { outline: 'none', minHeight: roomy ? 160 : 48, borderRadius: 1 },
          '& .ProseMirror:focus-visible': { outline: 2, outlineColor: 'primary.main', outlineOffset: 4 },
          '& p': { m: 0, mb: 1 },
          '& ul, & ol': { m: 0, mb: 1, pl: 2.5 },
          '& li p': { mb: 0.25 },
          '& h3': { typography: 'h3', m: 0, mb: 1 },
        }}
      >
        <EditorContent editor={editor} />
      </Box>
    </Box>
  );
}
