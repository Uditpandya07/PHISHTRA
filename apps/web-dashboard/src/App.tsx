import { useEffect } from 'react';
import { HashRouter, Routes, Route, useLocation } from 'react-router-dom';
import { initGA, trackPageView } from './utils/analytics';
import { ensureValidSession, markSessionActive } from './utils/session';
import ServiceStatusPage from './pages/ServiceStatusPage';
import PublicLayout from './layouts/PublicLayout';
import DashboardLayout from './layouts/DashboardLayout';
import Landing from './pages/Landing';
import UserPortal from './pages/UserPortal';
import DashboardOverview from './pages/DashboardOverview';
import LicenseManager from './pages/LicenseManager';
import DiagnosticsHub from './pages/DiagnosticsHub';
import SupportInbox from './pages/SupportInbox';
import Login from './pages/Login';
import AdminLogin from './pages/AdminLogin';
import InfoPage from './pages/InfoPage';
import Features from './pages/Features';
import ThreatLab from './pages/ThreatLab';
import Pricing from './pages/Pricing';
import NotFound from './pages/NotFound';
import ThankYou from './pages/ThankYou';
import PrivacyPolicy from './pages/PrivacyPolicy';
import Terms from './pages/Terms';
import Sitemap from './pages/Sitemap';
import SecurityCenter from './pages/SecurityCenter';
import Status from './pages/Status';
import Dpa from './pages/Dpa';
import Accessibility from './pages/Accessibility';
import SmoothScrollProvider from './components/animations/SmoothScrollProvider';
import ErrorBoundary from './components/ErrorBoundary';

import DemoReel from './pages/DemoReel';
import RealEmailApp from './pages/RealEmailApp';
import AndroidMailDemo from './pages/AndroidMailDemo';
import YoutubePromo from './pages/YoutubePromo';

function RouteAnalyticsTracker() {
  const location = useLocation();
  useEffect(() => {
    initGA();
    trackPageView(location.pathname + location.search);
    void ensureValidSession();
  }, [location.pathname, location.search]);

  useEffect(() => {
    let lastTouch = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - lastTouch > 60_000) {
        lastTouch = now;
        markSessionActive();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void ensureValidSession();
      }
    };
    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <SmoothScrollProvider>
      <HashRouter>
        <RouteAnalyticsTracker />
        <Routes>
          {/* YouTube Brand Promo Route */}
          <Route path="/youtube-promo" element={<YoutubePromo />} />
          {/* Android Mobile Phone Email Demo Route */}
          <Route path="/android-mail-demo" element={<AndroidMailDemo />} />
          {/* Real Email App Direct Route */}
          <Route path="/real-email-app" element={<RealEmailApp />} />
          {/* Demo Reel Direct Route */}
          <Route path="/demo-reel" element={<DemoReel />} />

          {/* Public Routes */}
          <Route path="/" element={<PublicLayout />}>
            <Route index element={<Landing />} />
            <Route path="threat-lab" element={<ThreatLab />} />
            <Route path="features" element={<Features />} />
            <Route path="pricing" element={<Pricing />} />
            <Route path="portal" element={<UserPortal />} />
            <Route path="login" element={<Login />} />
            <Route path="admin-login" element={<AdminLogin />} />
            <Route path="docs" element={<InfoPage />} />
            <Route path="api-reference" element={<InfoPage />} />
            <Route path="blog" element={<InfoPage />} />
            <Route path="threat-reports" element={<InfoPage />} />
            <Route path="about" element={<InfoPage />} />
            <Route path="careers" element={<InfoPage />} />
            <Route path="privacy" element={<PrivacyPolicy />} />
            <Route path="terms" element={<Terms />} />
            <Route path="cookies" element={<InfoPage />} />
            <Route path="sitemap" element={<Sitemap />} />
            <Route path="security" element={<SecurityCenter />} />
            <Route path="status" element={<Status />} />
            <Route path="dpa" element={<Dpa />} />
            <Route path="accessibility" element={<Accessibility />} />
            <Route path="extension" element={<InfoPage />} />
            <Route path="mobile" element={<InfoPage />} />
            <Route path="thank-you" element={<ThankYou />} />
            <Route path="server-down" element={<ServiceStatusPage kind="server-down" />} />
            <Route path="payment-down" element={<ServiceStatusPage kind="payment-down" />} />
            <Route path="maintenance" element={<ServiceStatusPage kind="maintenance" />} />
            <Route path="unauthorized" element={<ServiceStatusPage kind="unauthorized" />} />
            <Route path="forbidden" element={<ServiceStatusPage kind="unauthorized" />} />
            <Route path="rate-limited" element={<ServiceStatusPage kind="rate-limited" />} />
            <Route path="*" element={<NotFound />} />
          </Route>

          {/* Admin Dashboard Routes */}
          <Route path="/admin" element={<DashboardLayout />}>
            <Route index element={<DashboardOverview />} />
            <Route path="licenses" element={<LicenseManager />} />
            <Route path="diagnostics" element={<DiagnosticsHub />} />
            <Route path="support" element={<SupportInbox />} />
          </Route>
        </Routes>
      </HashRouter>
      </SmoothScrollProvider>
    </ErrorBoundary>
  );
}
