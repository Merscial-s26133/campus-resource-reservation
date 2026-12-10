// Top navigation on desktop, collapsible menu on mobile (section 6).
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { isAdmin, isStaff, useAuth } from '../features/auth/AuthProvider';
import { useRealtimeNotifications } from '../features/notifications/useRealtimeNotifications';
import { useNotifications } from '../features/queries';
import { onSlowRequest, pingHealth } from '../lib/apiClient';
import { isConfigured } from '../lib/env';
import { TZ } from '../lib/time';
import { cx } from './ui';

function NavItem({ to, children, onClick }: { to: string; children: string; onClick?: () => void }) {
  return (
    <NavLink
      to={to}
      onClick={onClick}
      className={({ isActive }) =>
        cx(
          'relative px-1 py-1 font-bold transition-colors',
          isActive ? 'text-ink after:absolute after:inset-x-0 after:-bottom-[3px] after:h-[3px] after:bg-signal' : 'text-ink-2 hover:text-ink',
        )
      }
    >
      {children}
    </NavLink>
  );
}

function Bell() {
  const { session } = useAuth();
  const { data } = useNotifications(1, !!session);
  const unread = data?.unread ?? 0;
  return (
    <Link
      to="/notifications"
      aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      className="relative inline-flex h-10 w-10 items-center justify-center border border-rule bg-card hover:border-ink"
    >
      <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
        <path d="M10 20a2 2 0 0 0 4 0" />
      </svg>
      {unread > 0 && (
        <span className="tabular absolute -right-2 -top-2 min-w-5 bg-signal px-1 text-center text-xs font-bold leading-5 text-paper">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
}

/** NFR-07: tells the user the free-tier server is waking up. */
function WakeBanner() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    void pingHealth();
    return onSlowRequest(setSlow);
  }, []);
  if (!slow) return null;
  return (
    <div role="status" className="hatch-signal border-b border-signal bg-signal-soft">
      <p className="mx-auto max-w-6xl px-4 py-2 text-sm font-bold">
        <span className="bg-signal-soft px-1">Waking up the server… the first request after a quiet period can take up to a minute.</span>
      </p>
    </div>
  );
}

export function Layout() {
  const { session, me, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  useRealtimeNotifications(me?.id, session?.access_token);

  useEffect(() => setOpen(false), [location.pathname]);

  const links = (
    <>
      <NavItem to="/resources">Catalogue</NavItem>
      {me && <NavItem to="/dashboard">Dashboard</NavItem>}
      {me && <NavItem to="/bookings">My bookings</NavItem>}
      {isStaff(me) && <NavItem to="/manage">Manage</NavItem>}
      {isAdmin(me) && <NavItem to="/admin">Admin</NavItem>}
    </>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-ink focus:px-3 focus:py-2 focus:text-paper">
        Skip to content
      </a>
      <WakeBanner />
      {!isConfigured && (
        <div className="bg-wait-soft px-4 py-2 text-center text-sm">
          Supabase is not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
        </div>
      )}
      <header className="sticky top-0 z-30 border-b-2 border-ink bg-paper/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <Link to="/" className="group flex items-baseline gap-2">
            <span className="font-display text-2xl font-bold leading-none tracking-tight">
              Campus<span className="text-signal">/</span>Reserve
            </span>
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-6 md:flex">
            {links}
          </nav>
          <div className="flex items-center gap-2">
            {session && <Bell />}
            {session ? (
              <div className="hidden items-center gap-2 md:flex">
                <Link to="/profile" className="border border-rule bg-card px-3 py-2 text-sm font-bold hover:border-ink">
                  {me?.displayName ?? 'Profile'}
                </Link>
                <button
                  type="button"
                  className="px-2 py-2 text-sm font-bold text-ink-2 hover:text-signal"
                  onClick={async () => {
                    await signOut();
                    navigate('/');
                  }}
                >
                  Sign out
                </button>
              </div>
            ) : (
              <Link to="/sign-in" className="hidden border border-ink bg-ink px-3 py-2 text-sm font-bold text-paper hover:bg-signal md:inline-block">
                Sign in
              </Link>
            )}
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center border border-rule bg-card md:hidden"
              aria-expanded={open}
              aria-controls="mobile-menu"
              aria-label="Menu"
              onClick={() => setOpen((v) => !v)}
            >
              <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
          </div>
        </div>
        {open && (
          <nav id="mobile-menu" aria-label="Mobile" className="flex animate-fade flex-col gap-3 border-t border-rule bg-paper px-4 py-4 md:hidden">
            {links}
            {session ? (
              <>
                <NavItem to="/profile">Profile</NavItem>
                <button
                  type="button"
                  className="text-left font-bold text-signal"
                  onClick={async () => {
                    await signOut();
                    navigate('/');
                  }}
                >
                  Sign out
                </button>
              </>
            ) : (
              <NavItem to="/sign-in">Sign in</NavItem>
            )}
          </nav>
        )}
      </header>

      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:py-12">
        <Outlet />
      </main>

      <footer className="border-t-2 border-ink">
        <div className="tabular mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-ink-3">
          <span>Campus Resource Reservation Platform</span>
          <span>All times · {TZ}</span>
        </div>
      </footer>
    </div>
  );
}
