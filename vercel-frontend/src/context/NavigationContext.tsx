import React, { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';

interface HistoryEntry {
  key: string;
  pathname: string;
}

interface NavigationContextValue {
  goToDashboard: () => void;
  goToRoute: (path: string, options?: { replace?: boolean }) => void;
}

const NavigationContext = createContext<NavigationContextValue | null>(null);

export function NavigationProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();

  const stackRef = useRef<HistoryEntry[]>([
    { key: location.key, pathname: location.pathname },
  ]);
  const cursorRef = useRef<number>(0);

  useEffect(() => {
    const current = stackRef.current[cursorRef.current];
    if (current && current.key === location.key && current.pathname === location.pathname) {
      return;
    }

    if (navigationType === 'PUSH') {
      stackRef.current = stackRef.current.slice(0, cursorRef.current + 1);
      stackRef.current.push({ key: location.key, pathname: location.pathname });
      cursorRef.current = stackRef.current.length - 1;
    } else if (navigationType === 'REPLACE') {
      stackRef.current[cursorRef.current] = {
        key: location.key,
        pathname: location.pathname,
      };
    } else if (navigationType === 'POP') {
      const existingIndex = stackRef.current.findIndex(
        (entry) => entry.key === location.key
      );
      if (existingIndex !== -1) {
        cursorRef.current = existingIndex;
      } else {
        stackRef.current = [{ key: location.key, pathname: location.pathname }];
        cursorRef.current = 0;
      }
    }
  }, [location.key, location.pathname, navigationType]);

  const goToDashboard = useCallback(() => {
    if (location.pathname === '/') {
      return;
    }

    for (let i = cursorRef.current - 1; i >= 0; i -= 1) {
      if (stackRef.current[i]?.pathname === '/') {
        const delta = i - cursorRef.current;
        navigate(delta);
        return;
      }
    }

    navigate('/', { replace: true });
  }, [location.pathname, navigate]);

  const goToRoute = useCallback(
    (path: string, options?: { replace?: boolean }) => {
      if (path === '/') {
        goToDashboard();
        return;
      }
      if (location.pathname === path) {
        return;
      }
      navigate(path, options);
    },
    [goToDashboard, location.pathname, navigate]
  );

  return (
    <NavigationContext.Provider value={{ goToDashboard, goToRoute }}>
      {children}
    </NavigationContext.Provider>
  );
}

export function useAppNavigation(): NavigationContextValue {
  const ctx = useContext(NavigationContext);
  const navigate = useNavigate();

  if (!ctx) {
    return {
      goToDashboard: () => navigate('/', { replace: true }),
      goToRoute: (path, options) => navigate(path, options),
    };
  }
  return ctx;
}
