const fs = require('fs');

const filesToClean = [
  'src/pages/UserPortal.tsx',
  'src/pages/Pricing.tsx',
  'src/pages/InfoPage.tsx',
  'src/pages/Features.tsx',
  'src/pages/DiagnosticsHub.tsx',
  'src/layouts/PublicLayout.tsx',
  'src/layouts/DashboardLayout.tsx'
];

filesToClean.forEach(file => {
  let content = fs.readFileSync(file, 'utf8');
  
  content = content.replace(/ className="dot-matrix-bg"/g, '');
  content = content.replace(/<div className="scan-line-overlay"[^>]*\/>\n?/g, '');
  content = content.replace(/<div className="scan-line-overlay" \/>\n?/g, '');
  content = content.replace(/<div className="cyber-grid-bg" \/>\n?/g, '');
  
  if (file.includes('Layout.tsx') && !content.includes('aurora-bg')) {
     content = content.replace(
         /<div className="noise-overlay" \/>/, 
         '<div className="noise-overlay" />\n      <div className="aurora-bg" />'
     );
  }
  
  fs.writeFileSync(file, content, 'utf8');
  console.log('Cleaned: ' + file);
});
