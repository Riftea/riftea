// src/app/auth/signin/page.js
"use client";
// Ingreso con Google o con un código que llega por mail. Después de entrar vuelve a donde estaba (callbackUrl),
// y si ya tiene sesión no se queda en esta pantalla.
import { Suspense, useEffect, useState } from "react";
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
  CredentialsSignin: "El código no es correcto o ya venció. Pedí uno nuevo.",
};

// Paso 1: el mail · Paso 2: el código de 6 números que le llega
function EmailCode({ target }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    fetch("/api/auth/email-code", { cache: "no-store" }).then((r) => r.json()).then((j) => setReady(!!j.ready)).catch(() => {});
  }, []);
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  async function sendCode(e) {
    e?.preventDefault();
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/auth/email-code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: j.error || "No se pudo mandar el código." });
    setStep(2);
    setCode("");
    setMsg({ ok: true, text: `Te mandamos un código a ${email}. Fijate también en spam.` });
  }

  async function verify(e) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const r = await signIn("email-code", { email, code, redirect: false, callbackUrl: target });
    setBusy(false);
    if (r?.ok && !r.error) return window.location.assign(target);
    setMsg({ ok: false, text: "El código no es correcto o ya venció. Revisalo o pedí uno nuevo." });
  }

  if (!ready) return null;
  return step === 1 ? (
    <form onSubmit={sendCode} className="space-y-2">
      <div className="flex items-center gap-3 pb-1 text-xs text-muted">
        <span className="h-px flex-1 bg-line" />o con tu mail<span className="h-px flex-1 bg-line" />
      </div>
      <input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="tu@mail.com"
        autoComplete="email"
        className="w-full rounded-xl border border-line bg-card px-4 py-2.5 text-fg"
      />
      <button disabled={busy} className="w-full rounded-xl bg-orange-500 px-4 py-2.5 font-semibold text-white disabled:opacity-60">
        {busy ? "Mandando…" : "Mandame un código"}
      </button>
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
    </form>
  ) : (
    <form onSubmit={verify} className="space-y-2">
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>{msg.text}</p>}
      <input
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        maxLength={7}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/[^0-9 ]/g, ""))}
        placeholder="123 456"
        className="w-full rounded-xl border border-line bg-card px-4 py-3 text-center text-2xl font-bold tracking-[0.3em] text-fg"
      />
      <button disabled={busy || code.replace(/\D/g, "").length !== 6} className="w-full rounded-xl bg-orange-500 px-4 py-2.5 font-semibold text-white disabled:opacity-60">
        {busy ? "Entrando…" : "Entrar"}
      </button>
      <div className="flex justify-between text-xs text-muted">
        <button type="button" onClick={() => { setStep(1); setMsg(null); }} className="hover:underline">← Cambiar mail</button>
        <button type="button" onClick={sendCode} disabled={busy} className="hover:underline">Mandar otro código</button>
      </div>
    </form>
  );
}

function SignInContent() {
  const sp = useSearchParams();
  const router = useRouter();
  const { status } = useSession();
  const target = safeTarget(sp.get("callbackUrl"));
  const error = sp.get("error");
  // Google puede tardar unos segundos en abrir: se avisa, así no parece que el botón no anda
  const [opening, setOpening] = useState(false);
  const google = async () => {
    setOpening(true);
    try {
      await signIn("google", { callbackUrl: target });
    } finally {
      setTimeout(() => setOpening(false), 8000);
    }
  };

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
          onClick={google}
          disabled={opening}
          className="w-full disabled:opacity-70 rounded-xl border border-line bg-card hover:bg-hover text-fg px-4 py-2.5 transition"
        >
          {opening ? "Abriendo Google…" : "Continuar con Google"}
        </button>
        <EmailCode target={target} />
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
