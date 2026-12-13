// src/app/auth/signin/page.js
"use client";

import { signIn } from "next-auth/react";

export default function SignInPage() {
  return (
    <main className="min-h-dvh flex items-center justify-center p-6 bg-app app-glow text-fg">
      <div className="w-full max-w-sm rounded-2xl shadow border border-line bg-card p-6 space-y-5">
        <header className="text-center space-y-1">
          <h1 className="text-2xl font-semibold text-fg">Ingresar</h1>
          <p className="text-sm text-muted">
            Elegí un método para continuar.
          </p>
        </header>

        <div className="space-y-3">
          <button
            onClick={() => signIn("google")}
            className="w-full rounded-xl border border-line bg-card hover:bg-hover text-fg px-4 py-2.5 transition"
          >
            Continuar con Google
          </button>

          {/* Agregá otros providers si los tenés configurados */}
          {/* <button
            onClick={() => signIn("github")}
            className="w-full rounded-xl border border-line bg-card hover:bg-hover text-fg px-4 py-2.5 transition"
          >
            Continuar con GitHub
          </button> */}
        </div>

        <p className="text-center text-xs text-muted">
          Al continuar aceptás nuestros términos y políticas.
        </p>
      </div>
    </main>
  );
}
