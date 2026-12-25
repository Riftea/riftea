// src/app/layout.js
import "./globals.css";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Providers } from "./providers";
import Header from "../components/header/Header.jsx";
import RouteSplashProvider from "@/components/providers/RouteSplashProvider";
import ReferralCapture from "@/components/ReferralCapture";
import StartPage from "@/components/start/StartPage";
import CartaAviso from "@/components/carta/CartaAviso";
import InstallPrompt from "@/components/pwa/InstallPrompt";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { themeScript } from "@/components/theme/theme";

export const metadata = {
  // Base para armar links absolutos (imágenes al compartir en WhatsApp, Facebook, etc.)
  metadataBase: new URL(process.env.NEXTAUTH_URL || "https://www.riftea.com"),
  title: "Riftea",
  description: "Plataforma de sorteos y ventas digitales",
  openGraph: { siteName: "Riftea", locale: "es_AR", type: "website" },
};

export default function RootLayout({ children }) {
  return (
    <html lang="es" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* En el <head> (no por streaming) para que Chrome detecte la app instalable */}
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="theme-color" content="#ffffff" />
      </head>
      <body>
        <ThemeProvider>
          <RouteSplashProvider durationMs={900} minShowMs={450}>
            <Providers>
              <Header />
              <ReferralCapture />
              <StartPage />
              <main className="pt-20">{children}</main>
              <CartaAviso />
              <InstallPrompt />
            </Providers>
          </RouteSplashProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
