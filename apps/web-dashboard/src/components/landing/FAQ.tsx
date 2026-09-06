import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import FadeIn from '../animations/FadeIn';

const FAQS = [
  {
    question: "Does Phishtra collect my browsing history?",
    answer: "No. Unlike other security extensions that send every URL you visit to a cloud server for analysis, Phishtra downloads the detection model directly to your device. All analysis happens locally within your browser, ensuring 100% privacy."
  },
  {
    question: "Will it slow down my browser?",
    answer: "Absolutely not. The core detection engine is written in Rust and compiled to WebAssembly (WASM), running in a separate background thread. It takes less than 2 milliseconds to analyze a page, meaning zero noticeable latency."
  },
  {
    question: "How is this different from Chrome's built-in protection?",
    answer: "Browser built-in protections rely on 'blacklists' of known bad URLs. If a phishing site is newly created (which is common), it won't be on the list. Phishtra uses AI to analyze the actual content and behavior of the page in real-time, catching zero-day attacks that blacklists miss."
  },
  {
    question: "Does it work on mobile?",
    answer: "Yes! Your license covers the browser extension for desktop (Chrome, Edge, Safari, Firefox) as well as our standalone mobile applications for both Android and iOS."
  }
];

export default function FAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section style={{ padding: '40px 24px 30px', position: 'relative', zIndex: 10 }}>
      <div style={{ maxWidth: '800px', margin: '0 auto' }}>
        
        <FadeIn>
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <h2 style={{ fontSize: 'clamp(32px, 4vw, 48px)', fontWeight: 800, fontFamily: 'var(--font-heading)', margin: '0 0 16px', color: 'var(--text-primary)' }}>
              Frequently Asked Questions
            </h2>
          </div>
        </FadeIn>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {FAQS.map((faq, index) => {
            const isOpen = openIndex === index;
            return (
              <FadeIn key={index} delay={index * 0.1}>
                <div 
                  style={{
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid rgba(0, 240, 255, 0.1)',
                    boxShadow: '0 4px 30px rgba(0, 0, 0, 0.2)',
                    borderRadius: '16px',
                    overflow: 'hidden',
                    backdropFilter: 'blur(12px)'
                  }}
                >
                  <button
                    onClick={() => setOpenIndex(isOpen ? null : index)}
                    style={{
                      width: '100%',
                      padding: '24px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-primary)',
                      fontSize: '18px',
                      fontWeight: 600,
                      textAlign: 'left',
                      cursor: 'pointer'
                    }}
                  >
                    {faq.question}
                    <motion.div
                      animate={{ rotate: isOpen ? 180 : 0 }}
                      transition={{ duration: 0.3 }}
                    >
                      <ChevronDown size={20} style={{ color: 'var(--text-secondary)' }} />
                    </motion.div>
                  </button>
                  
                  <AnimatePresence>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3 }}
                      >
                        <div style={{ padding: '0 24px 24px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                          {faq.answer}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </FadeIn>
            );
          })}
        </div>
      </div>
    </section>
  );
}
