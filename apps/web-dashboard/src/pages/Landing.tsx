import Viewport1Hero from '../components/scenes/v3/Viewport1Hero';
import ArchitecturalStatsStrip from '../components/landing/ArchitecturalStatsStrip';
import ThreatMarqueeManifesto from '../components/landing/ThreatMarqueeManifesto';
import Testimonials from '../components/landing/Testimonials';
import PlatformEcosystemStrip from '../components/landing/PlatformEcosystemStrip';
import ComparisonMatrix from '../components/landing/ComparisonMatrix';
import CallToAction from '../components/landing/CallToAction';
import Viewport8Trust from '../components/scenes/v3/Viewport8Trust';
import SEO from '../components/SEO';

export default function Landing() {
  return (
    <div style={{ color: 'var(--text-primary)', overflowX: 'hidden', position: 'relative', background: 'transparent' }}>
      <SEO
        title="Phishtra - On-Device Phishing & Scam Protection"
        description="Browse the web safely. Phishtra blocks fake login pages, lookalike links, and scam texts on your device without tracking your browsing."
      />

      {/* 1. Hero Overview */}
      <Viewport1Hero />

      {/* 2. Key Protection Metrics */}
      <ArchitecturalStatsStrip />

      {/* 3. Plain-English Threat & Privacy Manifesto */}
      <ThreatMarqueeManifesto />

      {/* 4. Supported Browsers & Platforms */}
      <PlatformEcosystemStrip />

      {/* 5. Phishtra vs Cloud Blocklists */}
      <ComparisonMatrix />

      {/* 4. Verifiable Security Guarantees */}
      <Testimonials />

      {/* 6. Call to Action */}
      <CallToAction />

      {/* 7. Trust Architecture & Support */}
      <Viewport8Trust />
    </div>
  );
}
