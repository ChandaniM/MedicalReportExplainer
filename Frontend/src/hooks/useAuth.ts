import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AUTH_QUERY_KEY } from '../constants/api';
import type { ApiError } from '../services/apiClient';
import { getCurrentUser, login, logout, signup } from '../services/authService';
import type { Credentials, User } from '../types/auth';

const AUTH_KEY = [AUTH_QUERY_KEY];

/**
 * Who is logged in (null when nobody is).
 * @returns The TanStack query
 */
export function useCurrentUser() {
  return useQuery<User | null, ApiError>({ queryKey: AUTH_KEY, queryFn: getCurrentUser, retry: false, staleTime: Infinity });
}

/**
 * Login or sign-up mutation. On success the logged-in user is stored, so the app opens.
 * @param mode - "login" or "signup"
 * @returns The TanStack mutation; call `mutate(credentials)`
 */
export function useLoginOrSignup(mode: 'login' | 'signup') {
  const queryClient = useQueryClient();
  return useMutation<User, ApiError, Credentials>({
    mutationFn: mode === 'login' ? login : signup,
    onSuccess: (user) => queryClient.setQueryData(AUTH_KEY, user),
  });
}

/**
 * Log-out mutation. Afterwards every cached report is dropped, so the next user never sees them.
 * @returns The TanStack mutation; call `mutate()`
 */
export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, void>({
    mutationFn: logout,
    onSettled: () => {
      queryClient.clear();
      queryClient.setQueryData(AUTH_KEY, null);
    },
  });
}
