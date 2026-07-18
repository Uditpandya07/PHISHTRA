import { motion } from 'framer-motion';
import { Shield, Zap, Lock, Globe, Cpu, Eye } from 'lucide-react';

const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.1, delayChildren: 0.2 }
  }
};

const itemVariants = {
  hidden: { opacity: 0, y: 40, scale: 0.95 },
  show: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 300, damping: 24 } }
};

const features = [
  {
    icon: <Cpu size={32} color="var(--primary)" />,
    title: "Local ONNX Inference",
    description: "Our proprietary AI models run directly inside your browser. By utilizing local WebGL and WebAssembly, we detect threats in milliseconds without round-trip latency."
  },
  {
    icon: <Lock size={32} color="var(--primary)" />,
    title: "Zero Data Exfiltration",
    description: "Because inference happens locally, your browsing data, passwords, and sensitive information never leave your device. Complete privacy by design."
  },
  {
    icon: <Zap size={32} color="var(--primary)" />,
    title: "Zero-Day Protection",
    description: "Traditional blocklists fail against new threats. Phishtra analyzes DOM mutations and visual heuristics to block phishing sites before they are ever reported."
  },
  {
    icon: <Globe size={32} color="var(--primary)" />,
    title: "Enterprise SOC Wall",
    description: "Deploy across thousands of endpoints and monitor the health of your entire network globally with our centralized, real-time command center."
  },
  {
    icon: <Eye size={32} color="var(--primary)" />,
    title: "Computer Vision Analysis",
    description: "Phishtra doesn't just read code; it sees what the user sees. Our models can detect brand spoofing and visual deception instantly."
  },
  {
    icon: <Shield size={32} color="var(--primary)" />,
    title: "Seamless MDM Integration",
    description: "Deploy the Phishtra extension effortlessly across your entire workforce using standard Mobile Device Management (MDM) solutions."
  }
];

export default function Features() {
  return (
    <div style={{ minHeight: '100vh', paddingTop: '120px', paddingBottom: '80px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ maxWidth: '1200px', width: '100%', padding: '0 24px' }}>
        
        {/* Header */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          style={{ textAlign: 'center', marginBottom: '80px' }}
        >
          <h1 style={{ fontFamily: 'var(--font-heading)', fontSize: '56px', fontWeight: 900, color: 'var(--text-primary)', textTransform: 'uppercase', margin: '0 0 24px 0', letterSpacing: '-1px' }}>
            Next-Gen Security <br/>
            <span style={{ color: 'var(--primary)' }}>Powered by AI</span>
          </h1>
          <p style={{ fontFamily: 'var(--font-mono)', fontSize: '16px', color: 'var(--text-secondary)', maxWidth: '600px', margin: '0 auto', lineHeight: 1.6 }}>
            Discover the technology that makes Phishtra the fastest, most secure anti-phishing defense system ever built for the modern web.
          </p>
        </motion.div>

        {/* Features Grid */}
        <motion.div 
          variants={containerVariants}
          initial="hidden"
          animate="show"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '32px' }}
        >
          {features.map((feature, idx) => (
            <motion.div 
              key={idx}
              variants={itemVariants}
              whileHover={{ y: -8, scale: 1.02, transition: { type: 'spring', stiffness: 400 } }}
              style={{ 
                background: 'var(--bg-surface)', 
                border: '1px solid var(--border-color)', 
                borderRadius: '16px', 
                padding: '40px',
                display: 'flex',
                flexDirection: 'column',
                gap: '20px',
                position: 'relative',
                overflow: 'hidden',
                boxShadow: '0 20px 40px rgba(0,0,0,0.05)'
              }}
            >
              <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '4px', background: 'var(--primary)' }} />
              
              <div style={{ background: 'var(--primary-glow)', width: '64px', height: '64px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {feature.icon}
              </div>
              <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                {feature.title}
              </h3>
              <p style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', color: 'var(--text-muted)', lineHeight: 1.6, margin: 0 }}>
                {feature.description}
              </p>
            </motion.div>
          ))}
        </motion.div>

      </div>
    </div>
  );
}
