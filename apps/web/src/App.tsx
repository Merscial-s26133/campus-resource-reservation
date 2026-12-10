import type { ReactElement } from 'react';
import { createBrowserRouter, Link, RouterProvider, useRouteError } from 'react-router';
import { Layout } from './components/Layout';
import { ToastProvider } from './components/Toaster';
import { EmptyState, ErrorState } from './components/ui';
import { AdminAudit, AdminLayout, AdminOverview, AdminResources, AdminUsers } from './features/admin/AdminPages';
import { RegisterPage, SignInPage } from './features/auth/AuthPages';
import { RequireAuth } from './features/auth/RequireAuth';
import { BookingDetailPage, MyBookingsPage } from './features/bookings/BookingPages';
import { DashboardPage } from './features/home/DashboardPage';
import { HomePage } from './features/home/HomePage';
import { ManageResourcePage } from './features/manager/ManageResourcePage';
import { ManagerDashboard } from './features/manager/ManagerDashboard';
import { NotificationsPage } from './features/notifications/NotificationsPage';
import { ProfilePage } from './features/profile/ProfilePage';
import { CataloguePage } from './features/resources/CataloguePage';
import { ResourceDetailPage } from './features/resources/ResourceDetailPage';

function NotFound() {
  return (
    <EmptyState title="Page not found">
      <Link to="/" className="font-bold text-signal underline">
        Back to the home page
      </Link>
    </EmptyState>
  );
}

const member = (el: ReactElement) => <RequireAuth>{el}</RequireAuth>;
const staff = (el: ReactElement) => <RequireAuth roles={['manager', 'admin']}>{el}</RequireAuth>;
const admin = (el: ReactElement) => <RequireAuth roles={['admin']}>{el}</RequireAuth>;

/** Shown instead of a blank page if a render error escapes a page. */
function CrashScreen() {
  const error = useRouteError();
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <ErrorState error={error instanceof Error ? error : new Error('Unexpected error')} onRetry={() => window.location.reload()} />
      <a href="/" className="mt-4 inline-block font-bold text-signal underline">
        Back to the home page
      </a>
    </div>
  );
}

const router = createBrowserRouter([
  {
    // Toasts render router links, so they live inside the router.
    element: (
      <ToastProvider>
        <Layout />
      </ToastProvider>
    ),
    errorElement: <CrashScreen />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/resources', element: <CataloguePage /> },
      { path: '/resources/:id', element: <ResourceDetailPage /> },
      { path: '/sign-in', element: <SignInPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/dashboard', element: member(<DashboardPage />) },
      { path: '/bookings', element: member(<MyBookingsPage />) },
      { path: '/bookings/:id', element: member(<BookingDetailPage />) },
      { path: '/notifications', element: member(<NotificationsPage />) },
      { path: '/profile', element: member(<ProfilePage />) },
      { path: '/manage', element: staff(<ManagerDashboard />) },
      { path: '/manage/resources/:id', element: staff(<ManageResourcePage />) },
      {
        path: '/admin',
        element: admin(<AdminLayout />),
        children: [
          { index: true, element: <AdminOverview /> },
          { path: 'users', element: <AdminUsers /> },
          { path: 'resources', element: <AdminResources /> },
          { path: 'audit', element: <AdminAudit /> },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
