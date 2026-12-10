import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui';
import type { UserRole } from '../../lib/types';
import { useAuth } from './AuthProvider';

/** Guards member, manager and admin pages. The API enforces the same rules. */
export function RequireAuth({ roles, children }: { roles?: UserRole[]; children: ReactNode }) {
  const { session, me, loading, meError, refreshMe } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingState label="Checking your session…" />;
  if (!session) return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search }} />;
  if (meError || !me) return <ErrorState error={meError ?? new Error('Profile unavailable')} onRetry={() => void refreshMe()} />;
  if (roles && !roles.includes(me.role)) {
    return (
      <EmptyState title="Not available for your account">
        This page is reserved for {roles.join(' or ')} accounts.
      </EmptyState>
    );
  }
  return <>{children}</>;
}
