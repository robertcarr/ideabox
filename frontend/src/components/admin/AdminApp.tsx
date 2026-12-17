/**
 * The admin area at /admin (M6): Overview, Backend, People and Support tabs.
 * Shown to members of the platform-admins group; the admin API checks the group on every request,
 * so this page's own check only decides what to show.
 */
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { Box, Button, Stack, Tab, Tabs, Typography } from '@mui/material';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { brand } from '../../config/brand';
import { useAuth } from '../../hooks/useAuth';
import { createAdminApi, type AdminApi } from '../../lib/adminApi';
import { EmptyState } from '../StateViews';
import { BackendTab } from './BackendTab';
import { OverviewTab } from './OverviewTab';
import { PeopleTab } from './PeopleTab';
import { SupportTab } from './SupportTab';

import { ADMIN_PATH } from './paths';

const TABS = [
  { id: 'overview', label: 'Overview', path: ADMIN_PATH },
  { id: 'backend', label: 'Backend', path: `${ADMIN_PATH}/backend` },
  { id: 'people', label: 'People', path: `${ADMIN_PATH}/people` },
  { id: 'support', label: 'Support', path: `${ADMIN_PATH}/support` },
] as const;
type TabId = (typeof TABS)[number]['id'];

const tabFromPath = (path: string): TabId => TABS.find((t) => t.path === path.replace(/\/$/, ''))?.id ?? 'overview';

export function AdminApp({ api: apiProp }: { api?: AdminApi }) {
  const { api: client, user, status } = useAuth();
  const api = useMemo(() => apiProp ?? (client ? createAdminApi(client) : null), [apiProp, client]);
  const [tab, setTab] = useState<TabId>(() => tabFromPath(window.location.pathname));

  useEffect(() => {
    const onPop = () => setTab(tabFromPath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const go = useCallback((id: TabId) => {
    const target = TABS.find((t) => t.id === id)!.path;
    if (window.location.pathname !== target) window.history.pushState({}, '', target);
    setTab(id);
  }, []);

  useEffect(() => {
    document.title = `Admin · ${brand.name}`;
  }, []);

  const allowed = Boolean(api) && (apiProp !== undefined || user?.isAdmin);

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <Box component="header" sx={{ bgcolor: 'chrome.main', color: 'chrome.text', px: { xs: 2, md: 3 }, pt: 1.5 }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mb: 0.5 }}>
          <Typography variant="h2" component="h1" sx={{ flex: 1 }}>
            {brand.name} admin
          </Typography>
          <Button href="/" startIcon={<ArrowBackIcon />} sx={{ color: 'chrome.text' }}>
            Back to the app
          </Button>
        </Stack>
        {allowed && (
          <Tabs
            value={tab}
            onChange={(_, v: TabId) => go(v)}
            textColor="inherit"
            aria-label="Admin sections"
            sx={{ '& .MuiTab-root': { color: 'chrome.textMuted', '&.Mui-selected': { color: 'chrome.text' } }, '& .MuiTabs-indicator': { bgcolor: 'chrome.text' } }}
          >
            {TABS.map((t) => (
              <Tab key={t.id} value={t.id} label={t.label} />
            ))}
          </Tabs>
        )}
      </Box>
      <Box component="main" sx={{ p: { xs: 2, md: 3 }, maxWidth: 1440, mx: 'auto' }}>
        {!allowed || !api ? (
          <EmptyState title="This area is for administrators">
            {status === 'disabled'
              ? 'Sign-in is not set up here, so there is no admin area to show.'
              : 'Your account is not in the admin group. If it was just added, sign out and in again.'}
          </EmptyState>
        ) : (
          <>
            {tab === 'overview' && <OverviewTab api={api} onOpen={go} />}
            {tab === 'backend' && <BackendTab api={api} />}
            {tab === 'people' && <PeopleTab api={api} me={user?.id} />}
            {tab === 'support' && <SupportTab api={api} />}
          </>
        )}
      </Box>
    </Box>
  );
}
