import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, ArrowRight } from 'lucide-react';
import SEO from '../components/SEO';

export default function ThankYou() {
  return (
    <div style={{ 
      minHeight: 'calc(100vh - 80px)', 
      display: 'flex', 
      alignItems: 'center', 
      justifyContent: 'center', 
      flexDirection: 'column',
      padding: '0 24px',
      textAlign: 'center',
      background: 'transparent'
    }}>
      <SEO title="Thank You" description="Thank you for choosing Phishtra." />
      
      <motion.div 
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.5, type: 'spring' }}
        style={{
          width: '80px',
          height: '80px',
          borderRadius: '50%',
          background: 'rgba(0, 240, 255, 0.1)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '32px',
          border: '1px solid rgba(0, 240, 255, 0.2)'
        }}
      >
        <CheckCircle2 size={40} color="var(--primary)" />
      </motion.div>
      
      <h1 style={{ 
        fontFamily: 'var(--font-heading)', 
        fontSize: 'clamp(36px, 6vw, 64px)', 
        fontWeight: 900, 
        color: 'var(--text-primary)', 
        margin: '0', 
        lineHeight: 1.1,
        letterSpacing: '-1px'
      }}>
        Thank You!
      </h1>
      
      <h2 style={{ 
        fontFamily: 'var(--font-mono)', 
        fontSize: '14px', 
        color: 'var(--primary)', 
        marginTop: '16px',
        marginBottom: '24px',
        fontWeight: 700,
        letterSpacing: '1px'
      }}>
        YOUR ACCOUNT IS PROVISIONED
      </h2>
      
      <p style={{ 
        fontFamily: 'var(--font-sans)', 
        color: 'var(--text-secondary)', 
        maxWidth: '500px',
        marginBottom: '40px',
        lineHeight: 1.6
      }}>
        Welcome to the next generation of cybersecurity. You can now access your User Portal to manage licenses, set up rulepacks, and download the browser extensions.
      </p>
      
      <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', justifyContent: 'center' }}>
        <Link to="/portal" className="btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '12px 32px' }}>
          ACCESS PORTAL <ArrowRight size={18} />
        </Link>
      </div>
    </div>
  );
}
