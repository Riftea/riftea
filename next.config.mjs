/** @type {import('next').NextConfig} */
const nextConfig = {
  // La imagen para compartir sorteos lee estas fuentes y el ícono desde el disco
  outputFileTracingIncludes: {
    '/sorteo/[id]/og': ['./src/assets/fonts/**', './public/brand/riftea-icon.svg'],
    '/sorteo/[id]/og/route': ['./src/assets/fonts/**', './public/brand/riftea-icon.svg'],
    '/guias/creadores': ['./public/guias/**'],
    '/marketplace/[id]/og': ['./src/assets/fonts/**', './public/brand/riftea-icon.svg'],
    '/marketplace/[id]/og/route': ['./src/assets/fonts/**', './public/brand/riftea-icon.svg'],
    '/marketplace/**': ['./src/assets/fonts/**', './public/brand/riftea-icon.svg'],
  },
  // La dirección oficial es www.riftea.com: quien entre por riftea.vercel.app va ahí
  // (si no, el inicio de sesión con Google falla porque vuelve a otra dirección).
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'riftea.vercel.app' }],
        destination: 'https://www.riftea.com/:path*',
        permanent: false,
      },
    ];
  },
  images: {
    // habilitamos AVIF/WebP y los hosts externos que estás usando
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'www.oscarbarbieri.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'oscarbarbieri.com',
        pathname: '/**',
      },
      // Vercel Blob (guardar/cargar imágenes en producción)
      {
        protocol: 'https',
        hostname: '**.vercel-storage.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '**.blob.vercel-storage.com',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;
