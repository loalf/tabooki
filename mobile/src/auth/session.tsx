import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState } from 'react';

import { getToken, onTokenChange } from '@/api/auth';

type Session = { status: 'loading' | 'signed-in' | 'signed-out' };

const SessionContext = createContext<Session>({ status: 'loading' });

/**
 * Whether this phone is signed in: it has an app token (src/api/auth.ts). Follows sign-in,
 * sign-out, and the API rejecting the token. Signing out drops every cached query, so the next
 * person to sign in on this phone sees none of the last one's data.
 */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Session['status']>('loading');

  useEffect(() => {
    let alive = true;
    getToken().then((token) => alive && setStatus(token === null ? 'signed-out' : 'signed-in'));
    const unsubscribe = onTokenChange((signedIn) => {
      if (!signedIn) queryClient.clear();
      setStatus(signedIn ? 'signed-in' : 'signed-out');
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [queryClient]);

  return <SessionContext.Provider value={{ status }}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  return useContext(SessionContext);
}
