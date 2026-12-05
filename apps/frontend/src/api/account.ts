import { useMutation, useQueryClient } from '@tanstack/react-query';
import { setSession } from '../lib/session';
import { resetUserId } from '../lib/userId';
import { apiPostAnonymous, apiPostPublic } from './client';

export interface Credentials {
  login: string;
  password: string;
}

interface SessionResponse {
  login: string;
  token: string;
}

// What the lists show depends on who is signed in, so everything is asked for again.
function useRefreshEverything() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries();
}

// Makes an account of this browser: the reservations it already has become the account's.
export function useRegister() {
  const refresh = useRefreshEverything();
  return useMutation({
    mutationFn: (credentials: Credentials) => apiPostAnonymous<SessionResponse>('/api/accounts', credentials),
    onSuccess: async (session) => {
      setSession(session);
      await refresh();
    },
  });
}

export function useLogin() {
  const refresh = useRefreshEverything();
  return useMutation({
    mutationFn: (credentials: Credentials) =>
      apiPostPublic<SessionResponse>('/api/accounts/login', credentials),
    onSuccess: async (session) => {
      setSession(session);
      await refresh();
    },
  });
}

// Signing out is the browser forgetting the session and taking a new anonymous identity, so that
// nothing booked afterwards lands on the account.
export function useLogout() {
  const refresh = useRefreshEverything();
  return () => {
    setSession(null);
    resetUserId();
    return refresh();
  };
}
