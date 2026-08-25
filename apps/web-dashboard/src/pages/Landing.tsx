import Viewport1Hero from '../components/scenes/v3/Viewport1Hero';
import Viewport2Demo from '../components/scenes/v3/Viewport2Demo';
import Viewport3Engine from '../components/scenes/v3/Viewport3Engine';
import Viewport4Dashboard from '../components/scenes/v3/Viewport4Dashboard';
import Viewport5Comparison from '../components/scenes/v3/Viewport5Comparison';
import Viewport6Command from '../components/scenes/v3/Viewport6Command';
import Viewport7Deployment from '../components/scenes/v3/Viewport7Deployment';
import Pricing from './Pricing';

export default function Landing() {
  return (
    <div style={{ color: 'var(--text-primary)', overflowX: 'hidden', position: 'relative', background: 'transparent' }}>
      <h1 className="sr-only" style={{ display: 'none' }}>Phishtra - Ultimate Enterprise Anti-Phishing Solution</h1>
      <p className="sr-only" style={{ display: 'none' }}>
        Protect your business with Phishtra's next-generation AI-powered cybersecurity engine. Defend against phishing attacks, malware, and advanced threats with our premium threat intelligence platform.
      </p>
      {/* 
        Phishtra Premium Interactive Product Laboratory
        Structured Full-Page Scroll Architecture (Stitch & Flow Inspired)
      */}
      <Viewport1Hero />
      <Viewport2Demo />
      <Viewport3Engine />
      <Viewport4Dashboard />
      <Viewport5Comparison />
      <Viewport6Command />
      <div id="pricing">
        <Pricing />
      </div>
      <Viewport7Deployment />
    </div>
  );
}
