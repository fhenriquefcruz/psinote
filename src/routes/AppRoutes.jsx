import { lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import MainLayout from '../layouts/MainLayout/MainLayout';
import AuthLayout from '../layouts/AuthLayout/AuthLayout';

// Páginas públicas
import Login from '../pages/Login/Login';
import Register from '../pages/Register/Register';
import ForgotPassword from '../pages/ForgotPassword/ForgotPassword';

// Páginas privadas, carregadas sob demanda
const Dashboard = lazy(() => import('../pages/Dashboard/Dashboard'));
const Patients = lazy(() => import('../pages/Patients/Patients'));
const PatientProfile = lazy(() => import('../pages/Patients/PatientProfile'));
const PatientForm = lazy(() => import('../pages/Patients/PatientForm'));
const Sessions = lazy(() => import('../pages/Sessions/Sessions'));
const SessionWorkspace = lazy(() => import('../pages/Sessions/SessionWorkspace'));
const Agenda = lazy(() => import('../pages/Agenda/Agenda'));
const Finance = lazy(() => import('../pages/Finance/Finance'));
const Documents = lazy(() => import('../pages/Documents/Documents'));
const DocumentGeneratorPage = lazy(() => import('../pages/Documents/DocumentGeneratorPage'));
const Reports = lazy(() => import('../pages/Reports/Reports'));
const Settings = lazy(() => import('../pages/Settings/Settings'));
const Admin = lazy(() => import('../pages/Admin/Admin'));

const BASENAME = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

const Loading = () => (
  <div style={{ textAlign: 'center', padding: '3rem' }}>Carregando...</div>
);

const PrivateRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  return user ? children : <Navigate to="/login" />;
};

const AdminRoute = ({ children }) => {
  const { user, loading, isAdmin } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" />;
  if (!isAdmin) return <Navigate to="/dashboard" />;
  return children;
};

export default function AppRoutes() {
  return (
    <BrowserRouter basename={BASENAME}>
      <Routes>
        {/* Rotas públicas */}
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
        </Route>

        {/* Rotas privadas */}
        <Route element={<PrivateRoute><MainLayout /></PrivateRoute>}>
          <Route path="/" element={<Navigate to="/dashboard" />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/patients" element={<Patients />} />
          <Route path="/patients/new" element={<PatientForm />} />
          <Route path="/patients/edit/:id" element={<PatientForm />} />
          <Route path="/patients/:id" element={<PatientProfile />} />
          <Route path="/sessions" element={<Sessions />} />
          <Route path="/sessions/new" element={<SessionWorkspace />} />
          <Route path="/sessions/:id" element={<SessionWorkspace />} />
          <Route path="/agenda" element={<Agenda />} />
          <Route path="/finance" element={<Finance />} />
          <Route path="/documents" element={<Documents />} />
          <Route path="/documents/generate" element={<DocumentGeneratorPage />} />
          <Route path="/documents/generate/:patientId" element={<DocumentGeneratorPage />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/admin" element={<AdminRoute><Admin /></AdminRoute>} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
