import MoreVertIcon from '@mui/icons-material/MoreVert';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  IconButton,
  InputAdornment,
  LinearProgress,
  ListItemText,
  Menu,
  MenuItem,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useMemo, useState } from 'react';
import { fmt, fmtMoney, fmtWhen, type AccountState, type AdminApi, type AdminUser } from '../../lib/adminApi';
import { chartColors } from '../../theme/tokens';
import { ErrorState, LoadingState } from '../StateViews';
import { useLoad } from './useLoad';

type Filter = 'all' | AccountState | 'disabled' | 'admin';
type SortKey = 'createdAt' | 'lastSeenAt' | 'name' | 'ideas' | 'aiThisMonth';

const STATE_LABEL: Record<AccountState, string> = {
  paid: 'Paid',
  comped: 'Comped Pro',
  trial: 'Trial',
  free: 'Free',
  new: 'Not started',
};

interface Pending {
  title: string;
  body: string;
  confirm: string;
  danger?: boolean;
  run: () => Promise<unknown>;
}

const stripeUrl = (customer: string) =>
  `https://dashboard.stripe.com/${window.location.hostname === 'floatyard.net' ? '' : 'test/'}customers/${encodeURIComponent(customer)}`;

export function PeopleTab({ api, me }: { api: AdminApi; me?: string }) {
  const [refresh, setRefresh] = useState(0);
  const { data, error, loading, reload } = useLoad(() => api.users(refresh > 0), [refresh]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'createdAt', desc: true });
  const [menu, setMenu] = useState<{ anchor: HTMLElement; user: AdminUser } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: data?.length ?? 0 };
    for (const u of data ?? []) {
      c[u.state] = (c[u.state] ?? 0) + 1;
      if (!u.enabled) c.disabled = (c.disabled ?? 0) + 1;
      if (u.admin) c.admin = (c.admin ?? 0) + 1;
    }
    return c;
  }, [data]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (data ?? []).filter((u) => {
      if (filter === 'disabled' ? u.enabled : filter === 'admin' ? !u.admin : filter !== 'all' && u.state !== filter) return false;
      return !q || u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q) || u.id.includes(q);
    });
    const val = (u: AdminUser) => (sort.key === 'name' ? (u.name || u.email).toLowerCase() : (u[sort.key] ?? ''));
    return [...list].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      const cmp = x < y ? -1 : x > y ? 1 : 0;
      return sort.desc ? -cmp : cmp;
    });
  }, [data, query, filter, sort]);

  const act = (p: Pending) => {
    setMenu(null);
    setPending(p);
  };

  const run = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await pending.run();
      setNotice({ ok: true, text: `${pending.title}: done.` });
      setPending(null);
      setRefresh((n) => n + 1);
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'That did not work.' });
    } finally {
      setBusy(false);
    }
  };

  const who = (u: AdminUser) => u.name || u.email;
  const sortBy = (key: SortKey) => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== 'name' }));
  const header = (key: SortKey, label: string, align: 'left' | 'right' = 'left') => (
    <TableCell align={align} sortDirection={sort.key === key ? (sort.desc ? 'desc' : 'asc') : false}>
      <TableSortLabel active={sort.key === key} direction={sort.key === key && !sort.desc ? 'asc' : 'desc'} onClick={() => sortBy(key)}>
        {label}
      </TableSortLabel>
    </TableCell>
  );

  const u = menu?.user;
  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
        <Typography variant="h2" component="h2" sx={{ flex: 1 }}>
          People
        </Typography>
        <TextField
          size="small"
          placeholder="Search name or email"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }, htmlInput: { 'aria-label': 'Search people' } }}
          sx={{ minWidth: 260 }}
        />
        <Button size="small" startIcon={<RefreshIcon />} onClick={() => setRefresh((n) => n + 1)} disabled={loading}>
          Refresh
        </Button>
      </Stack>
      <ToggleButtonGroup size="small" exclusive value={filter} onChange={(_, v) => v && setFilter(v)} aria-label="Show" sx={{ flexWrap: 'wrap' }}>
        {(['all', 'paid', 'comped', 'trial', 'free', 'new', 'disabled', 'admin'] as Filter[]).map((f) => (
          <ToggleButton key={f} value={f}>
            {f === 'all' ? 'Everyone' : f === 'disabled' ? 'Turned off' : f === 'admin' ? 'Admins' : STATE_LABEL[f]} ({counts[f] ?? 0})
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {loading && <LinearProgress aria-label="Loading" />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {!data && loading && <LoadingState label="Loading people" rows={4} height={48} />}
      {data && (
        <TableContainer sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2 }}>
          <Table size="small" aria-label="People">
            <TableHead>
              <TableRow>
                {header('name', 'Person')}
                <TableCell>Plan</TableCell>
                {header('createdAt', 'Signed up')}
                {header('lastSeenAt', 'Last seen')}
                {header('ideas', 'Ideas', 'right')}
                <TableCell align="right">Items</TableCell>
                {header('aiThisMonth', 'AI this month', 'right')}
                <TableCell>Access</TableCell>
                <TableCell align="right">
                  <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>Actions</span>
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((p) => (
                <TableRow key={p.id} hover sx={{ opacity: p.enabled ? 1 : 0.6 }}>
                  <TableCell>
                    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
                      <Avatar src={p.picture || undefined} alt="" sx={{ width: 32, height: 32, fontSize: '0.875rem' }} slotProps={{ img: { referrerPolicy: 'no-referrer' } }}>
                        {who(p).slice(0, 1).toUpperCase()}
                      </Avatar>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" component="div" sx={{ fontWeight: 600 }} noWrap>
                          {p.name || '(no name)'} {p.id === me && <Chip size="small" label="You" sx={{ ml: 0.5, height: 18 }} />}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" component="p" noWrap>
                          {p.email} · {p.signedUpWith}
                        </Typography>
                      </Box>
                    </Stack>
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
                      {p.state !== 'new' && <Box aria-hidden sx={{ width: 10, height: 10, borderRadius: '3px', bgcolor: chartColors.states[p.state], flexShrink: 0 }} />}
                      <Box>
                        <Typography variant="body2">{p.state === 'paid' ? `${p.planName}, ${p.interval === 'year' ? 'yearly' : 'monthly'}` : STATE_LABEL[p.state]}</Typography>
                        <Typography variant="caption" color="text.secondary" component="p">
                          {p.state === 'paid' && `${fmtMoney(p.mrr)}/mo${p.billingStatus === 'past_due' ? ' · past due' : ''}`}
                          {p.state === 'trial' && p.trialEndsAt && `ends ${new Date(p.trialEndsAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`}
                          {p.state === 'comped' && 'set by an admin'}
                        </Typography>
                      </Box>
                    </Stack>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{p.createdAt ? new Date(p.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '–'}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{fmtWhen(p.lastSeenAt)}</Typography>
                  </TableCell>
                  <TableCell align="right">{fmt(p.ideas)}</TableCell>
                  <TableCell align="right">{fmt(p.items)}</TableCell>
                  <TableCell align="right">{fmt(p.aiThisMonth)}</TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
                      {!p.enabled && <Chip size="small" color="error" label="Turned off" />}
                      {p.admin && <Chip size="small" color="primary" label="Admin" />}
                      {p.status && p.status !== 'CONFIRMED' && p.status !== 'EXTERNAL_PROVIDER' && <Chip size="small" variant="outlined" label={p.status.toLowerCase().replace(/_/g, ' ')} />}
                    </Stack>
                  </TableCell>
                  <TableCell align="right">
                    <IconButton size="small" aria-label={`Actions for ${who(p)}`} aria-haspopup="menu" onClick={(e) => setMenu({ anchor: e.currentTarget, user: p })}>
                      <MoreVertIcon fontSize="small" />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9}>
                    <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
                      Nobody matches.
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Menu anchorEl={menu?.anchor} open={Boolean(menu)} onClose={() => setMenu(null)}>
        {u && [
          <MenuItem key="who" disabled sx={{ '&.Mui-disabled': { opacity: 1 } }}>
            <ListItemText primary={who(u)} secondary={u.id} />
          </MenuItem>,
          <Divider key="d1" />,
          u.state === 'paid' ? (
            <MenuItem key="stripe" component="a" href={u.customerId ? stripeUrl(u.customerId) : undefined} target="_blank" rel="noopener" disabled={!u.customerId}>
              Manage their subscription in Stripe
            </MenuItem>
          ) : (
            [
              <MenuItem
                key="pro"
                disabled={u.state === 'comped'}
                onClick={() => act({ title: 'Give Pro', body: `${who(u)} gets Pro, free of charge, until you change it.`, confirm: 'Give Pro', run: () => api.setPlan(u.id, 'pro') })}
              >
                Give Pro (comped)
              </MenuItem>,
              <MenuItem
                key="free"
                disabled={u.state === 'free' && u.planSet}
                onClick={() => act({ title: 'Put on Free', body: `${who(u)} moves to the Free plan now${u.state === 'trial' ? ', ending their trial' : ''}.`, confirm: 'Put on Free', run: () => api.setPlan(u.id, 'free') })}
              >
                Put on Free
              </MenuItem>,
              <MenuItem
                key="auto"
                disabled={!(u.state === 'comped' || u.planSet)}
                onClick={() => act({ title: 'Back to the usual plan', body: `${who(u)} goes back to the usual rule: the 7-day trial from their first visit, then Free.`, confirm: 'Reset plan', run: () => api.setPlan(u.id, null) })}
              >
                Back to the usual plan (trial, then Free)
              </MenuItem>,
            ]
          ),
          <Divider key="d2" />,
          u.admin ? (
            <MenuItem
              key="unadmin"
              disabled={u.id === me}
              onClick={() => act({ title: 'Remove admin', body: `${who(u)} will no longer see the admin area after their next sign-in.`, confirm: 'Remove admin', run: () => api.setAdmin(u.id, false) })}
            >
              Remove admin
            </MenuItem>
          ) : (
            <MenuItem
              key="admin"
              disabled={!u.enabled}
              onClick={() =>
                act({ title: 'Make admin', body: `${who(u)} will see this admin area, with everyone's account details, after their next sign-in.`, confirm: 'Make admin', danger: true, run: () => api.setAdmin(u.id, true) })
              }
            >
              Make admin
            </MenuItem>
          ),
          u.enabled ? (
            <MenuItem
              key="off"
              disabled={u.id === me}
              sx={{ color: 'error.main' }}
              onClick={() =>
                act({
                  title: 'Turn off sign-in',
                  body: `${who(u)} is signed out everywhere and cannot sign in again until you turn it back on. Their ideas are kept. A session already open can last up to an hour.${u.state === 'paid' ? ' Their Stripe subscription is not cancelled: do that in Stripe if needed.' : ''}`,
                  confirm: 'Turn off',
                  danger: true,
                  run: () => api.setAccess(u.id, false),
                })
              }
            >
              Turn off sign-in
            </MenuItem>
          ) : (
            <MenuItem key="on" onClick={() => act({ title: 'Turn sign-in back on', body: `${who(u)} can sign in again.`, confirm: 'Turn on', run: () => api.setAccess(u.id, true) })}>
              Turn sign-in back on
            </MenuItem>
          ),
        ]}
      </Menu>

      <Dialog open={Boolean(pending)} onClose={() => !busy && setPending(null)} aria-labelledby="admin-confirm-title">
        <DialogTitle id="admin-confirm-title">{pending?.title}</DialogTitle>
        <DialogContent>
          <DialogContentText>{pending?.body}</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPending(null)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="contained" color={pending?.danger ? 'error' : 'primary'} onClick={run} disabled={busy}>
            {pending?.confirm}
          </Button>
        </DialogActions>
      </Dialog>
      <Snackbar open={Boolean(notice)} autoHideDuration={5000} onClose={() => setNotice(null)}>
        <Alert severity={notice?.ok ? 'success' : 'error'} onClose={() => setNotice(null)} variant="filled">
          {notice?.text}
        </Alert>
      </Snackbar>
    </Stack>
  );
}
