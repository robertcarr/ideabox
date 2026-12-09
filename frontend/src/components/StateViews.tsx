import { Alert, Box, Button, Skeleton, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { visuallyHidden } from '../theme/a11y';

/** Placeholder blocks shown while content loads, sized like the content they stand in for. */
export function LoadingState({ label, rows = 3, height = 120 }: { label: string; rows?: number; height?: number }) {
  return (
    <Stack spacing={2} role="status" aria-live="polite" aria-busy="true">
      <Box component="span" sx={visuallyHidden}>
        {label}
      </Box>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} variant="rounded" height={height} />
      ))}
    </Stack>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <Stack spacing={1.5} sx={{ textAlign: 'center', alignItems: 'center', py: 6, px: 3, maxWidth: 420, mx: 'auto' }}>
      <Typography variant="h3" component="p">
        {title}
      </Typography>
      {children && (
        <Typography variant="body1" color="text.secondary">
          {children}
        </Typography>
      )}
      {action}
    </Stack>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Alert
      severity="error"
      role="alert"
      action={
        onRetry && (
          <Button color="inherit" onClick={onRetry}>
            Try again
          </Button>
        )
      }
    >
      {message}
    </Alert>
  );
}
