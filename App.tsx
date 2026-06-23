import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import FinancePage from './pages/FinancePage';
import HRPage from './pages/HRPage';
import SupplyChainPage from './pages/SupplyChainPage';
import ForecastingPage from './pages/ForecastingPage';
import ProjectsPage from './pages/ProjectsPage';
import AuditPage from './pages/AuditPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="finance" element={<FinancePage />} />
        <Route path="hr" element={<HRPage />} />
        <Route path="supply-chain" element={<SupplyChainPage />} />
        <Route path="forecasting" element={<ForecastingPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="audit" element={<AuditPage />} />
      </Route>
    </Routes>
  );
}
