import { Avatar, Divider, IconButton, ListItemText, Menu, MenuItem, Tooltip } from '@mui/material';
import { useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { AiCoachSettings } from './AiCoachSettings';

/** The signed-in person's avatar, with their details and Sign out. Hidden when sign-in is not configured. */
export function AccountMenu() {
  const { status, user, signOut } = useAuth();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [coachOpen, setCoachOpen] = useState(false);
  if (status !== 'signedIn' || !user) return null;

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
        <MenuItem
          onClick={() => {
            setAnchor(null);
            setCoachOpen(true);
          }}
        >
          AI coach settings
        </MenuItem>
        <MenuItem
          onClick={() => {
            setAnchor(null);
            signOut();
          }}
        >
          Sign out
        </MenuItem>
      </Menu>
      <AiCoachSettings open={coachOpen} onClose={() => setCoachOpen(false)} />
    </>
  );
}
