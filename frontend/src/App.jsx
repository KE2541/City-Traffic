import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { AuthProvider, GuestRoute, RequireAuth } from './lib/auth-context'
import { SettingsProvider } from './lib/settings-context'
import { ToastProvider } from './lib/toast-context'
import { AppLayout } from './components/layout'
import { PWAInstallPrompt } from './components/PWAInstallPrompt'
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  RootRedirect,
  SplashPage,
} from './pages/AuthPages'
import { DashboardPage } from './pages/DashboardPage'
import { TrafficPage } from './pages/TrafficPage'
import { IncidentsPage } from './pages/IncidentsPage'
import { CitiesPage } from './pages/CitiesPage'
import { ProfilePage } from './pages/ProfilePage'
import { SettingsPage } from './pages/SettingsPage'
import { AdminPage } from './pages/AdminPage'
import { PricingPage } from './pages/PricingPage'

function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <Compass size={38} className="text-brand" />
      <h1 className="mt-5 text-2xl font-extrabold text-ink">Page not found</h1>
      <p className="mt-2 text-sm text-muted">The road you’re looking for doesn’t exist.</p>
      <Link to="/dashboard" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-brand-strong px-5 text-sm font-semibold text-white">
        Back to dashboard
      </Link>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <SettingsProvider>
          <AuthProvider>
            <Routes>
              <Route path="/" element={<RootRedirect />} />
              <Route path="/welcome" element={<SplashPage />} />
              <Route path="/login" element={<GuestRoute><LoginPage /></GuestRoute>} />
              <Route path="/register" element={<GuestRoute><RegisterPage /></GuestRoute>} />
              <Route path="/forgot-password" element={<GuestRoute><ForgotPasswordPage /></GuestRoute>} />
              <Route path="/reset-password" element={<GuestRoute><ResetPasswordPage /></GuestRoute>} />
              <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/traffic" element={<TrafficPage />} />
                <Route path="/incidents" element={<IncidentsPage />} />
                <Route path="/cities" element={<CitiesPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/pricing" element={<PricingPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/admin" element={<AdminPage />} />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
            <PWAInstallPrompt />
          </AuthProvider>
        </SettingsProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
