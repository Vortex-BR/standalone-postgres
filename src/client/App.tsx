import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Login } from './components/Login';
import { Shell } from './components/Shell';
import { useAuth } from './contexts/AuthContext';
import { CampaignDetail } from './views/CampaignDetail';
import { CampaignsView } from './views/CampaignsView';
import { SettingsView } from './views/SettingsView';
import { UsersView } from './views/UsersView';

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen bg-slate-950 text-white grid place-items-center">Carregando…</div>;

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
        <Route element={user ? <Shell /> : <Navigate to="/login" replace />}>
          <Route index element={<CampaignsView />} />
          <Route path="/campaigns/:campaignId" element={<CampaignDetail />} />
          <Route path="/settings" element={<SettingsView />} />
          <Route path="/users" element={user?.role === 'admin' ? <UsersView /> : <Navigate to="/" replace />} />
        </Route>
        <Route path="*" element={<Navigate to={user ? '/' : '/login'} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
