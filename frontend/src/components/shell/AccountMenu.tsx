import { Avatar, Divider, IconButton, ListItemText, Menu, MenuItem, Tooltip } from '@mui/material';
import { useState } from 'react';
import { useDataApi } from '../../hooks/dataApi';
import { useTour } from '../../hooks/tour';
import { useAuth } from '../../hooks/useAuth';
import { SettingsDialog } from '../settings/SettingsDialog';
import { PlanDialog } from './PlanDialog';

/** The signed-in person's avatar, with their details, settings, plan and Sign out. Hidden when sign-in is not configured. */
export function AccountMenu() {
  const { status, user, signOut } = useAuth();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const hasPlans = Boolean(useDataApi().getPlan);
  const tour = useTour();
  if (status !== 'signedIn' || !user) return null;

  const open = (show: (v: boolean) => void) => () => {
    setAnchor(null);
    show(true);
  };

  return (
    <>
      <Tooltip title={user.name}>
        <IconButton aria-label={`Account: ${user.name}`} aria-haspopup="menu" onClick={(e) => setAnchor(e.currentTarget)} sx={{ mb: 0.5 }}>
          <Avatar src={user.picture} alt={user.name} sx={{ width: 32, height: 32, bgcolor: 'primary.light', color: 'primary.dark' }} slotProps={{ img: { referrerPolicy: 'no-referrer' } }}>
            {user.name.slice(0, 1).toUpperCase()}
          </Avatar>
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        <MenuItem disabled sx={{ '&.Mui-disabled': { opacity: 1 } }}>
          <ListItemText primary={user.name} secondary={user.email} />
        </MenuItem>
        <Divider />
        <MenuItem onClick={open(setSettingsOpen)}>Settings</MenuItem>
        <MenuItem
          onClick={() => {
            setAnchor(null);
            tour.start();
          }}
        >
          Take the tour
        </MenuItem>
        {hasPlans && <MenuItem onClick={open(setPlanOpen)}>Plan & usage</MenuItem>}
        {user.isAdmin && (
          <MenuItem component="a" href="/admin">
            Admin
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            setAnchor(null);
            signOut();
          }}
        >
          Sign out
        </MenuItem>
      </Menu>
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      {hasPlans && <PlanDialog open={planOpen} onClose={() => setPlanOpen(false)} />}
    </>
  );
}
