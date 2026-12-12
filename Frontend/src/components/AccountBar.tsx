import { MESSAGES } from '../constants/messages';
import { useLogout } from '../hooks/useAuth';
import type { User } from '../types/auth';

/**
 * Thin bar at the top of the app: who is signed in, and a Log out button.
 * @param props.user - The logged-in user
 * @param props.onLoggedOut - Called after logging out (the app goes back to its first page)
 * @returns The bar
 */
export function AccountBar({ user, onLoggedOut }: { user: User; onLoggedOut: () => void }) {
  const logout = useLogout();
  return (
    <div className="account-bar">
      <span className="account-bar__user">
        {MESSAGES.AUTH_SIGNED_IN_AS} <strong>{user.email}</strong>
      </span>
      <button type="button" className="button-secondary account-bar__logout" disabled={logout.isPending} onClick={() => logout.mutate(undefined, { onSettled: onLoggedOut })}>
        {MESSAGES.AUTH_LOGOUT}
      </button>
    </div>
  );
}
