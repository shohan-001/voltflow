import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider } from './context/AuthContext';
import { DeviceProvider } from './context/DeviceContext';
import { WebSocketProvider } from './context/WebSocketContext';
import { AlertProvider } from './context/AlertContext';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { AdminRoute } from './components/auth/AdminRoute';
import { AppShell } from './components/layout/AppShell';

// Eagerly loaded in the main chunk
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { DashboardPage } from './pages/DashboardPage';

// Route-level code splitting for secondary pages
const HistoryPage = React.lazy(() => import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage })));
const EnergyPage = React.lazy(() => import('./pages/EnergyPage').then((m) => ({ default: m.EnergyPage })));
const AlertsPage = React.lazy(() => import('./pages/AlertsPage').then((m) => ({ default: m.AlertsPage })));
const DevicesPage = React.lazy(() => import('./pages/DevicesPage').then((m) => ({ default: m.DevicesPage })));
const ReportsPage = React.lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const AdminFleetPage = React.lazy(() => import('./pages/AdminFleetPage').then((m) => ({ default: m.AdminFleetPage })));

function PageLoader() {
  return (
    <div className="flex h-64 w-full items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <span className="font-mono text-xs text-muted-foreground">Loading instrument...</span>
      </div>
    </div>
  );
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <DeviceProvider>
            <WebSocketProvider>
              <AlertProvider>
                <BrowserRouter>
                <Routes>
                  {/* Public Authentication Routes (in main chunk) */}
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />

                  {/* Protected Application Routes */}
                  <Route element={<ProtectedRoute />}>
                    <Route element={<AppShell />}>
                      <Route index element={<DashboardPage />} />
                      <Route
                        path="history"
                        element={
                          <React.Suspense fallback={<PageLoader />}>
                            <HistoryPage />
                          </React.Suspense>
                        }
                      />
                      <Route
                        path="energy"
                        element={
                          <React.Suspense fallback={<PageLoader />}>
                            <EnergyPage />
                          </React.Suspense>
                        }
                      />
                      <Route
                        path="alerts"
                        element={
                          <React.Suspense fallback={<PageLoader />}>
                            <AlertsPage />
                          </React.Suspense>
                        }
                      />
                      <Route
                        path="devices"
                        element={
                          <React.Suspense fallback={<PageLoader />}>
                            <DevicesPage />
                          </React.Suspense>
                        }
                      />
                      <Route
                        path="reports"
                        element={
                          <React.Suspense fallback={<PageLoader />}>
                            <ReportsPage />
                          </React.Suspense>
                        }
                      />
                      {/* Admin-only route guard */}
                      <Route element={<AdminRoute />}>
                        <Route
                          path="admin"
                          element={
                            <React.Suspense fallback={<PageLoader />}>
                              <AdminFleetPage />
                            </React.Suspense>
                          }
                        />
                      </Route>
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Route>
                  </Route>
                </Routes>
              </BrowserRouter>
            </AlertProvider>
          </WebSocketProvider>
          </DeviceProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
