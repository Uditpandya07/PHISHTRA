import { BrowserRouter, Routes, Route } from 'react-router-dom';
import PublicLayout from './layouts/PublicLayout';
import DashboardLayout from './layouts/DashboardLayout';
import Landing from './pages/Landing';
import UserPortal from './pages/UserPortal';
import DashboardOverview from './pages/DashboardOverview';
import LicenseManager from './pages/LicenseManager';
import DiagnosticsHub from './pages/DiagnosticsHub';
import Login from './pages/Login';
import InfoPage from './pages/InfoPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public Routes */}
        <Route path="/" element={<PublicLayout />}>
          <Route index element={<Landing />} />
          <Route path="portal" element={<UserPortal />} />
          <Route path="login" element={<Login />} />
          <Route path="docs" element={<InfoPage />} />
          <Route path="api-reference" element={<InfoPage />} />
          <Route path="blog" element={<InfoPage />} />
          <Route path="threat-reports" element={<InfoPage />} />
          <Route path="about" element={<InfoPage />} />
          <Route path="careers" element={<InfoPage />} />
          <Route path="privacy" element={<InfoPage />} />
          <Route path="terms" element={<InfoPage />} />
          <Route path="cookies" element={<InfoPage />} />
          <Route path="extension" element={<InfoPage />} />
          <Route path="mobile" element={<InfoPage />} />
        </Route>

        {/* Admin Dashboard Routes */}
        <Route path="/admin" element={<DashboardLayout />}>
          <Route index element={<DashboardOverview />} />
          <Route path="licenses" element={<LicenseManager />} />
          <Route path="diagnostics" element={<DiagnosticsHub />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
