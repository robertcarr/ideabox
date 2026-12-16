import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useDataApi } from './dataApi';

export interface TourState {
  active: boolean;
  /** The step showing, from 0. */
  step: number;
  /** Starts the tour from the first step (the account menu's "Take the tour"). */
  start: () => void;
  /** Starts the tour if this person has never finished or skipped it (called once a desk shows). */
  autoStart: () => void;
  goTo: (step: number) => void;
  /** Finishes or skips the tour; it then never starts by itself again. */
  end: () => void;
}

const TourContext = createContext<TourState>({ active: false, step: 0, start: () => {}, autoStart: () => {}, goTo: () => {}, end: () => {} });

/**
 * The first-visit tour's state. It starts by itself the first time a desk shows, once per person
 * (remembered on the server, or in this browser without one). `onStart` lets the app open a desk
 * first when the tour is started from somewhere else, such as Home.
 */
export function TourProvider({ children, onStart }: { children: ReactNode; onStart?: () => void }) {
  const api = useDataApi();
  const [done, setDone] = useState<boolean | null>(null); // null until known
  const [active, setActive] = useState(false);
  const [step, setStep] = useState(0);
  const autoStarted = useRef(false);
  const wanted = useRef(false); // a desk asked to start before we knew whether the tour was done

  useEffect(() => {
    let cancelled = false;
    api
      .getTour()
      .then((t) => !cancelled && setDone(t.done))
      .catch(() => !cancelled && setDone(true)); // never nag when the answer is unknown
    return () => {
      cancelled = true;
    };
  }, [api]);

  const start = useCallback(() => {
    setStep(0);
    setActive(true);
    onStart?.();
  }, [onStart]);

  const autoStart = useCallback(() => {
    if (autoStarted.current) return;
    if (done === null) {
      wanted.current = true;
      return;
    }
    if (done) return;
    autoStarted.current = true;
    setStep(0);
    setActive(true);
  }, [done]);

  useEffect(() => {
    if (done !== null && wanted.current) {
      wanted.current = false;
      autoStart();
    }
  }, [done, autoStart]);

  const end = useCallback(() => {
    setActive(false);
    autoStarted.current = true;
    setDone(true);
    api.setTourDone(true).catch(() => {}); // at worst it shows once more next time
  }, [api]);

  const value = useMemo(() => ({ active, step, start, autoStart, goTo: setStep, end }), [active, step, start, autoStart, end]);
  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
}

export function useTour(): TourState {
  return useContext(TourContext);
}
