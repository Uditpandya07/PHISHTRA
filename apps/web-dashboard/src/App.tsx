import { BrowserRouter, Routes, Route } from 'react-router-dom';
import PublicLayout from './layouts/PublicLayout';
import DashboardLayout from './layouts/DashboardLayout';
import Landing from './pages/Landing';
import UserPortal from './pages/UserPortal';
import DashboardOverview from './pages/DashboardOverview';
import LicenseManager from './pages/LicenseManager';
import DiagnosticsHub from './pages/DiagnosticsHub';
import AdminLogin from './pages/AdminLogin';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public Routes */}
        <Route path="/" element={<PublicLayout />}>
          <Route index element={<Landing />} />
          <Route path="portal" element={<UserPortal />} />
        </Route>

        {/* Admin Dashboard Routes */}
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin" element={<DashboardLayout />}>
          <Route index element={<DashboardOverview />} />
          <Route path="licenses" element={<LicenseManager />} />
          <Route path="diagnostics" element={<DiagnosticsHub />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
