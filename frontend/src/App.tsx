import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import Logo from './components/Logo';
import Layout from './components/Layout';
import { useAuth } from './context/AuthContext';
import AuthPage from './pages/AuthPage';
import OnboardingPage from './pages/OnboardingPage';
import HomePage from './pages/HomePage';
import IntakesPage from './pages/IntakesPage';
import IntakeDetailPage from './pages/IntakeDetailPage';
import SurveyPage from './pages/SurveyPage';
import AnalysesPage from './pages/AnalysesPage';
import ProfilePage from './pages/ProfilePage';
import SettingsPage from './pages/SettingsPage';
import AdminPage from './pages/AdminPage';
import NotFoundPage from './pages/NotFoundPage';

function SplashScreen() {
  return (
    <div className="mesh-light flex min-h-screen flex-col items-center justify-center gap-5 bg-bg px-4 text-ink">
      <Logo />
      <div className="flex items-center gap-2 text-sm text-muted" role="status" aria-live="polite">
        <Loader2 className="h-4 w-4 animate-spin text-forest dark:text-mint-300" aria-hidden="true" />
        Загружаем VitaPulse…
      </div>
    </div>
  );
}

/** Authenticated + onboarded users only. Everyone else is sent to login / onboarding. */
function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <SplashScreen />;
  if (!user) {
    return <Navigate to="/auth" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  if (!user.onboarded) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}

/** Signed-in users who still need to finish onboarding. */
function RequireOnboarding() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <SplashScreen />;
  if (!user) {
    return <Navigate to="/auth" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <Outlet />;
}

/** Admin-only section guard (rendered inside the main layout). */
function RequireAdmin() {
  const { user } = useAuth();
  if (!user || user.role !== 'admin') return <Navigate to="/" replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/auth" element={<AuthPage />} />

      {/* Signed in, no app shell */}
      <Route element={<RequireOnboarding />}>
        <Route path="/onboarding" element={<OnboardingPage />} />
      </Route>

      {/* Protected app shell */}
      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="intakes" element={<IntakesPage />}>
            <Route path=":id" element={<IntakeDetailPage />} />
          </Route>
          <Route path="survey" element={<SurveyPage />} />
          <Route path="analyses" element={<AnalysesPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="admin" element={<RequireAdmin />}>
            <Route index element={<AdminPage />} />
          </Route>
        </Route>
      </Route>

      {/* Fallback */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
