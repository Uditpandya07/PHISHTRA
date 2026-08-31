import { Link, useLocation } from 'react-router-dom';
import { ChevronRight, Home } from 'lucide-react';

export default function Breadcrumbs() {
  const location = useLocation();
  const paths = location.pathname.split('/').filter(x => x);

  if (paths.length === 0) return null;

  return (
    <nav style={{ 
      display: 'flex', 
      alignItems: 'center', 
      gap: '8px', 
      padding: '16px 24px', 
      fontFamily: 'var(--font-mono)', 
      fontSize: '11px',
      textTransform: 'uppercase',
      letterSpacing: '0.5px'
    }}>
      <Link to="/" style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center' }}>
        <Home size={12} />
      </Link>
      
      {paths.map((path, index) => {
        const routeTo = `/${paths.slice(0, index + 1).join('/')}`;
        const isLast = index === paths.length - 1;
        const formattedPath = path.replace(/-/g, ' ');

        return (
          <div key={path} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ChevronRight size={12} color="var(--text-muted)" />
            {isLast ? (
              <span style={{ color: 'var(--primary)', fontWeight: 700 }}>
                {formattedPath}
              </span>
            ) : (
              <Link to={routeTo} style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>
                {formattedPath}
              </Link>
            )}
          </div>
        );
      })}
    </nav>
  );
}
