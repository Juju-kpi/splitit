const isDev = process.env.NODE_ENV !== 'production'

const api = [
  process.env.NEXT_PUBLIC_API_URL_PRIMARY || 'https://splitit-9x32.onrender.com',
  process.env.NEXT_PUBLIC_API_URL_FALLBACK || 'https://splitit-13dz.onrender.com',
].map(u => new URL(u).origin).join(' ')

// 'unsafe-inline' : Next.js injecte ses donnees de page en script inline. Le
// reste est ferme : un script injecte ne peut ni charger de code ailleurs, ni
// envoyer les jetons vers une autre adresse que notre API.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  "font-src 'self' data:",
  `connect-src 'self' ${api}${isDev ? ' ws:' : ''}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: csp },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        // Les liens contiennent des codes d'invitation et de reinitialisation.
        { key: 'Referrer-Policy', value: 'same-origin' },
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
      ],
    }]
  },
}
module.exports = nextConfig
