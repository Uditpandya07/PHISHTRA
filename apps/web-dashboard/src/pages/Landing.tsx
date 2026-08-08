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
