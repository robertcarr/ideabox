import { createContext, useCallback, useContext, useState } from 'react';

const KEY = 'ideaboard:v1:gridSnap';

/** Whether desk items snap to the grid, remembered in this browser. Off until turned on. */
export function useGridSnapSetting(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(KEY) === 'on';
    } catch {
      return false;
    }
  });
  const set = useCallback((next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(KEY, next ? 'on' : 'off');
    } catch {
      // Private mode or storage full: the setting lasts for this visit only.
    }
  }, []);
  return [on, set];
}

/** Whether items on this desk snap to its grid while moved. */
export const GridSnapContext = createContext(false);

export const useGridSnap = () => useContext(GridSnapContext);
