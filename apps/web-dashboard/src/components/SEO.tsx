import { Helmet } from 'react-helmet-async';

interface SEOProps {
  title?: string;
  description?: string;
  canonicalUrl?: string;
  ogImage?: string;
}

export default function SEO({ 
  title, 
  description = 'Phishtra - The ultimate AI-driven anti-phishing solution for enterprise security and threat intelligence.',
  canonicalUrl = 'https://phishtra.com',
  ogImage = '/social-share.png'
}: SEOProps) {
  const defaultTitle = 'Phishtra | AI-Powered Enterprise Anti-Phishing Security';
  const fullTitle = title ? `${title} | Phishtra` : defaultTitle;

  return (
    <Helmet>
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      
      {/* Open Graph / Facebook */}
      <meta property="og:type" content="website" />
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={ogImage} />

      {/* Twitter */}
      <meta property="twitter:card" content="summary_large_image" />
      <meta property="twitter:url" content={canonicalUrl} />
      <meta property="twitter:title" content={fullTitle} />
      <meta property="twitter:description" content={description} />
      <meta property="twitter:image" content={ogImage} />

      <link rel="canonical" href={canonicalUrl} />
    </Helmet>
  );
}
