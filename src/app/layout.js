// src/app/layout.js
import "./globals.css";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Providers } from "./providers";
import Header from "../components/header/Header.jsx";
import RouteSplashProvider from "@/components/providers/RouteSplashProvider";
import ReferralCapture from "@/components/ReferralCapture";
import InstallPrompt from "@/components/pwa/InstallPrompt";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { themeScript } from "@/components/theme/theme";

export const metadata = {
  title: "Riftea",
  description: "Plataforma de sorteos y ventas digitales",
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
              <main className="pt-20">{children}</main>
              <InstallPrompt />
            </Providers>
          </RouteSplashProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
