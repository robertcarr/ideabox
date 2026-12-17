import { Box, CssBaseline, ThemeProvider } from '@mui/material';
import { useEffect, useState } from 'react';
import { AdminApp } from './components/admin/AdminApp';
import { isAdminPath } from './components/admin/paths';
import { trackPage } from './lib/analytics';
import { AuthGate, AuthProvider } from './components/auth/AuthProvider';
import { HomeView } from './components/home/HomeView';
import { IdeaView } from './components/IdeaView';
import { BillingReturnNotice } from './components/shell/BillingReturnNotice';
import { FeedbackButton } from './components/shell/FeedbackButton';
import { HOME, TopBar } from './components/shell/TopBar';
import { ErrorState, LoadingState } from './components/StateViews';
import { TourProvider } from './hooks/tour';
import { useIdeas } from './hooks/useIdeas';
import { FirstRunTour } from './components/tour/FirstRunTour';
import type { ID } from './lib/types';
import { theme } from './theme/theme';
import { brand } from './config/brand';

export default function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AuthProvider>
        <AuthGate>{isAdminPath() ? <AdminApp /> : <Workspace />}</AuthGate>
      </AuthProvider>
    </ThemeProvider>
  );
}

function Workspace() {
  const { status, ideas, error, reload, createIdea, updateIdea, deleteIdea } = useIdeas();
  const [selected, setSelected] = useState<ID | null>(null);

  // Until someone picks a tab, open the first idea's desk.
  const active = selected ?? ideas[0]?.id ?? HOME;
  const idea = ideas.find((i) => i.id === active);
  // Analytics sees only which kind of page this is, never which idea.
  const page = status === 'ready' ? (idea ? 'app-idea' : 'app-home') : null;
  useEffect(() => {
    if (page) trackPage(page);
  }, [page, active]);

  return (
    // "Take the tour" from Home opens the first idea's desk, where the tour points.
    <TourProvider onStart={() => !idea && ideas[0] && setSelected(ideas[0].id)}>
    <Box sx={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
        <TopBar
          ideas={ideas}
          // No tab is selected until ideas load: otherwise Home looks selected, a click on it
          // changes nothing, and the first idea opens anyway once loading finishes.
          active={status === 'ready' ? (idea ? idea.id : HOME) : false}
          onSelect={setSelected}
          onCreate={async (title) => {
            const created = await createIdea(title);
            setSelected(created.id);
          }}
        />
        {status === 'loading' && (
          <Box sx={{ p: 3 }}>
            <LoadingState label={`Loading ${brand.name}`} rows={3} />
          </Box>
        )}
        {status === 'error' && (
          <Box sx={{ p: 3 }}>
            <ErrorState message={error ?? 'Could not load your ideas.'} onRetry={reload} />
          </Box>
        )}
        {status === 'ready' &&
          (idea ? (
            <IdeaView
              key={idea.id}
              idea={idea}
              onUpdate={updateIdea}
              onDelete={async (id) => {
                await deleteIdea(id);
                setSelected(HOME);
              }}
            />
          ) : (
            <HomeView onOpenIdea={setSelected} />
          ))}
        <FeedbackButton view={idea ? 'idea' : 'home'} />
        <FirstRunTour />
        <BillingReturnNotice />
    </Box>
    </TourProvider>
  );
}
