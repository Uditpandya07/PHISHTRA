import { motion } from 'framer-motion';
import { Star } from 'lucide-react';
import FadeIn from '../animations/FadeIn';

const REVIEWS = [
  {
    name: "Alex M.",
    role: "Software Engineer",
    text: "Finally, a security extension that doesn't send all my URLs to some random cloud server. The offline detection is mind-blowing.",
    rating: 5
  },
  {
    name: "Sarah T.",
    role: "Small Business Owner",
    text: "I deployed Phishtra to all my employees' devices. It caught a sophisticated spear-phishing attack on day one. Worth every penny.",
    rating: 5
  },
  {
    name: "David K.",
    role: "Cybersecurity Analyst",
    text: "The WASM engine is incredibly fast. I've benchmarked it against leading antivirus extensions and Phishtra wins by a landslide in both speed and memory usage.",
    rating: 5
  },
  {
    name: "Elena R.",
    role: "Freelancer",
    text: "I used to ignore suspicious links, but now I feel completely safe. It's totally invisible until you need it.",
    rating: 5
  }
];

export default function Testimonials() {
  return (
    <section style={{ padding: '120px 24px', background: 'transparent', position: 'relative', zIndex: 10 }}>
      <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
        
        <FadeIn>
          <div style={{ textAlign: 'center', marginBottom: '60px' }}>
            <h2 style={{ fontSize: 'clamp(32px, 4vw, 48px)', fontWeight: 800, fontFamily: 'var(--font-heading)', margin: '0 0 16px', color: 'var(--text-primary)' }}>
              Trusted by professionals.
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '18px', maxWidth: '600px', margin: '0 auto' }}>
              Don't just take our word for it. See what people are saying about the next generation of web security.
            </p>
          </div>
        </FadeIn>

        <div style={{ 
          display: 'grid', 
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', 
          gap: '24px'
        }}>
          {REVIEWS.map((review, i) => (
            <FadeIn key={i} delay={i * 0.1}>
              <div style={{
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(0, 240, 255, 0.1)',
                boxShadow: '0 4px 30px rgba(0, 0, 0, 0.2)',
                borderRadius: '16px',
                padding: '32px',
                height: '100%',
                backdropFilter: 'blur(12px)',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px'
              }}>
                <div style={{ display: 'flex', gap: '4px' }}>
                  {[...Array(review.rating)].map((_, j) => (
                    <Star key={j} size={18} fill="var(--warning)" color="var(--warning)" />
                  ))}
                </div>
                <p style={{ color: 'var(--text-primary)', fontSize: '15px', lineHeight: 1.6, flex: 1, fontStyle: 'italic' }}>
                  "{review.text}"
                </p>
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{review.name}</div>
                  <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{review.role}</div>
                </div>
              </div>
            </FadeIn>
          ))}
        </div>
      </div>
    </section>
  );
}
