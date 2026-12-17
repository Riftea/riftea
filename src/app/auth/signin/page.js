// src/app/auth/signin/page.js
"use client";
// Ingreso con Google. Después de entrar vuelve a donde estaba el usuario (callbackUrl),
// y si ya tiene sesión no se queda en esta pantalla.
import { Suspense, useEffect } from "react";
import { signIn, useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";

// Solo volvemos a páginas de Riftea (nunca a otro sitio) y nunca a esta misma pantalla
function safeTarget(raw) {
  if (!raw || typeof window === "undefined") return "/";
  try {
    const u = new URL(raw, window.location.origin);
    if (u.origin !== window.location.origin) return "/";
    if (u.pathname.startsWith("/auth/")) return "/";
    return `${u.pathname}${u.search}${u.hash}` || "/";
  } catch {
    return "/";
  }
}

const ERRORS = {
  OAuthCallback: "No se pudo completar el ingreso con Google. Probá de nuevo.",
  OAuthSignin: "No se pudo iniciar el ingreso con Google. Probá de nuevo.",
  AccessDenied: "No tenés permiso para ingresar con esa cuenta.",
};

function SignInContent() {
  const sp = useSearchParams();
  const router = useRouter();
  const { status } = useSession();
  const target = safeTarget(sp.get("callbackUrl"));
  const error = sp.get("error");

  // Ya con sesión: directo a donde iba
  useEffect(() => {
    if (status === "authenticated") router.replace(target);
  }, [status, target, router]);

  if (status === "authenticated") {
    return <p className="text-center text-sm text-muted">Entrando…</p>;
  }

  return (
    <div className="w-full max-w-sm rounded-2xl shadow border border-line bg-card p-6 space-y-5">
      <header className="text-center space-y-1">
        <h1 className="text-2xl font-semibold text-fg">Ingresar</h1>
        <p className="text-sm text-muted">Elegí un método para continuar.</p>
      </header>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {ERRORS[error] || "No se pudo ingresar. Probá de nuevo."}
        </div>
      )}

      <div className="space-y-3">
        <button
          onClick={() => signIn("google", { callbackUrl: target })}
          className="w-full rounded-xl border border-line bg-card hover:bg-hover text-fg px-4 py-2.5 transition"
        >
          Continuar con Google
        </button>
      </div>

      <p className="text-center text-xs text-muted">Al continuar aceptás nuestros términos y políticas.</p>
    </div>
  );
}

export default function SignInPage() {
  return (
    <main className="min-h-dvh flex items-center justify-center p-6 bg-app app-glow text-fg">
      <Suspense fallback={null}>
        <SignInContent />
      </Suspense>
    </main>
  );
}
