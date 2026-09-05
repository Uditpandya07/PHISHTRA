import { Helmet } from 'react-helmet-async';

interface SEOProps {
  title?: string;
  description?: string;
  canonicalUrl?: string;
  ogImage?: string;
  keywords?: string;
  type?: string;
}

export default function SEO({ 
  title, 
  description = 'Phishtra - Zero-Trust On-Device Anti-Phishing Security. Sub-2ms local WebAssembly inspection, zero cloud leakage, and real-time defense against lookalike domains, credential stealers, and QR fraud.',
  canonicalUrl = 'https://phishtra.com',
  ogImage = '/social-share.png',
  keywords = 'anti-phishing, cybersecurity, zero-trust security, WebAssembly security, phishing detection, IDN homograph defense, QR code scanner, browser extension',
  type = 'website'
}: SEOProps) {
  const defaultTitle = 'Phishtra | Zero-Trust On-Device Anti-Phishing Protection';
  const fullTitle = title ? `${title} | Phishtra` : defaultTitle;

  const jsonLdSchema = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Phishtra Zero-Trust Anti-Phishing',
    operatingSystem: 'Windows, macOS, Linux, Android, iOS, Chrome, Edge, Firefox, Safari',
    applicationCategory: 'SecurityApplication',
    offers: {
      '@type': 'Offer',
      price: '0.00',
      priceCurrency: 'USD',
    },
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: '4.9',
      reviewCount: '5200',
    },
    description: description,
    publisher: {
      '@type': 'Organization',
      name: 'Phishtra Inc.',
      url: 'https://phishtra.com',
      logo: 'https://phishtra.com/phishtra-android-icon.png',
    },
  };

  return (
    <Helmet>
      {/* Primary Meta Tags */}
      <title>{fullTitle}</title>
      <meta name="title" content={fullTitle} />
      <meta name="description" content={description} />
      <meta name="keywords" content={keywords} />
      <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
      <meta name="theme-color" content="#030712" />

      {/* Canonical Link */}
      <link rel="canonical" href={canonicalUrl} />

      {/* Open Graph / Facebook */}
      <meta property="og:type" content={type} />
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={ogImage} />
      <meta property="og:site_name" content="Phishtra" />
      <meta property="og:locale" content="en_US" />

      {/* Twitter */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:url" content={canonicalUrl} />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={ogImage} />
      <meta name="twitter:creator" content="@phishtra_sec" />

      {/* Structured Data (JSON-LD) */}
      <script type="application/ld+json">
        {JSON.stringify(jsonLdSchema)}
      </script>
    </Helmet>
  );
}
