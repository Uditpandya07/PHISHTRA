import Viewport1Hero from '../components/scenes/v3/Viewport1Hero';
import ArchitecturalStatsStrip from '../components/landing/ArchitecturalStatsStrip';
import ThreatMarqueeManifesto from '../components/landing/ThreatMarqueeManifesto';
import FeatureBento from '../components/landing/FeatureBento';
import StickyPillars from '../components/landing/StickyPillars';
import Viewport2Demo from '../components/scenes/v3/Viewport2Demo';
import Viewport5Comparison from '../components/scenes/v3/Viewport5Comparison';
import Testimonials from '../components/landing/Testimonials';
import Viewport7Deployment from '../components/scenes/v3/Viewport7Deployment';
import Pricing from './Pricing';
import FAQ from '../components/landing/FAQ';
import CallToAction from '../components/landing/CallToAction';
import Viewport8Trust from '../components/scenes/v3/Viewport8Trust';
import SEO from '../components/SEO';

export default function Landing() {
  return (
    <div style={{ color: 'var(--text-primary)', overflowX: 'hidden', position: 'relative', background: 'transparent' }}>
      <SEO
        title="Phishtra - Zero-Trust On-Device Phishing Defense"
        description="Browse the web fearlessly. Phishtra neutralizes lookalike links, credential stealers, and zero-day scams before you click. 100% on-device. Zero cloud relays. Free for personal use."
      />
      
      {/* 1. Master Cinematic Hero Viewport (Apogee + Aura + NovaAI) */}
      <Viewport1Hero />

      {/* 2. Architectural Stats Strip with Hairline ScaleY Rules (Security #5 + Intel #3) */}
      <ArchitecturalStatsStrip />

      {/* 3. Scroll-Coupled Bi-Directional Threat Marquee & Privacy Manifesto (Jack #2 + NovaAI #7) */}
      <ThreatMarqueeManifesto />

      {/* 4. Liquid-Glass Engineering Bento Grid with 3-Item Capability Panel (Aura #4 + NovaAI #7) */}
      <FeatureBento />

      {/* 5. Sticky-Stacking Defense Cards (Jack #2 + Mostar #6) */}
      <StickyPillars />

      {/* 6. Realistic 3-Column Interactive Threat Forensics Cockpit (Aura #4) */}
      <div id="threat-lab">
        <Viewport2Demo />
      </div>

      {/* 7. Performance & Privacy Architecture Comparison */}
      <Viewport5Comparison />

      {/* 8. Real-World User Stories & Testimonials */}
      <Testimonials />

      {/* 9. Multi-Platform One-Click Download Hub */}
      <Viewport7Deployment />

      {/* 10. Transparent Pricing with 9rem Background Watermark (Aura #4) */}
      <div id="pricing">
        <Pricing />
      </div>

      {/* 11. Frequently Asked Questions (Accordion) */}
      <FAQ />

      {/* 12. Final Call to Action */}
      <CallToAction />

      {/* 13. Enterprise Trust, Compliance & Lawful Standards */}
      <Viewport8Trust />
    </div>
  );
}
