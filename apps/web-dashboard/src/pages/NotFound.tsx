import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ShieldAlert, Home } from 'lucide-react';
import SEO from '../components/SEO';

export default function NotFound() {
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
      <SEO title="Page Not Found (404)" description="The page you are looking for could not be found on Phishtra." />
      
      <motion.div 
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.5, type: 'spring' }}
        style={{
          width: '80px',
          height: '80px',
          borderRadius: '50%',
          background: 'rgba(255, 50, 50, 0.1)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '32px',
          border: '1px solid rgba(255, 50, 50, 0.2)'
        }}
      >
        <ShieldAlert size={40} color="var(--error)" />
      </motion.div>
      
      <h1 style={{ 
        fontFamily: 'var(--font-heading)', 
        fontSize: 'clamp(48px, 8vw, 120px)', 
        fontWeight: 900, 
        color: 'var(--error)', 
        margin: '0', 
        lineHeight: 1,
        letterSpacing: '-2px',
        textShadow: '0 0 20px rgba(255, 50, 50, 0.4)'
      }}>404</h1>
      
      <h2 style={{ 
        fontFamily: 'var(--font-heading)', 
        fontSize: '24px', 
        color: 'var(--text-primary)', 
        marginTop: '16px',
        marginBottom: '16px'
      }}>
        SECTOR NOT FOUND
      </h2>
      
      <p style={{ 
        fontFamily: 'var(--font-sans)', 
        color: 'var(--text-secondary)', 
        maxWidth: '500px',
        marginBottom: '40px',
        lineHeight: 1.6
      }}>
        The requested URL was not found on this server. This sector may have been moved, deleted, or you typed an incorrect address.
      </p>
      
      <Link
        to="/"
        className="btn-gradient"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          padding: '12px 32px',
          borderRadius: '9999px',
          color: '#040812',
          fontWeight: 700,
          textDecoration: 'none',
        }}
      >
        <Home size={18} />
        RETURN TO BASE
      </Link>
    </div>
  );
}
