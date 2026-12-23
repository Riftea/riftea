"use client";
// Botón "Seguir" del perfil de un organizador: avisa cuando publica un sorteo nuevo.
import { useEffect, useState } from "react";
import { useSession, signIn } from "next-auth/react";

export default function FollowButton({ organizerId, isOwner = false, className = "" }) {
  const { data: session } = useSession();
  const [st, setSt] = useState({ following: false, followers: 0, loaded: false });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!organizerId) return;
    let alive = true;
    fetch(`/api/stores/${encodeURIComponent(organizerId)}/follow`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => alive && j?.ok && setSt({ following: !!j.following, followers: j.followers || 0, loaded: true }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [organizerId, session?.user?.id]);

  async function toggle() {
    if (!session?.user?.id) {
      signIn(undefined, { callbackUrl: window.location.href });
      return;
    }
    setBusy(true);
    try {
      const r = await fetch(`/api/stores/${encodeURIComponent(organizerId)}/follow`, { method: st.following ? "DELETE" : "POST" });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j?.ok) setSt({ following: !!j.following, followers: j.followers || 0, loaded: true });
    } finally {
      setBusy(false);
    }
  }

  const count = (
    <span className="text-sm text-muted">
      <b className="text-fg">{st.followers}</b> {st.followers === 1 ? "seguidor" : "seguidores"}
    </span>
  );

  if (isOwner) return st.loaded ? count : null;

  return (
    <span className={`inline-flex items-center gap-3 ${className}`}>
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-pressed={st.following}
        title={st.following ? "Dejar de seguir" : "Te avisamos cuando publique un sorteo nuevo"}
        className={`rounded-full px-4 py-1.5 text-sm font-bold transition disabled:opacity-60 ${
          st.following
            ? "bg-card text-fg ring-1 ring-line hover:bg-hover"
            : "bg-gradient-to-r from-orange-500 to-pink-600 text-white shadow-sm hover:brightness-110 dark:from-violet-500 dark:to-fuchsia-500"
        }`}
      >
        {st.following ? "✓ Siguiendo" : "＋ Seguir"}
      </button>
      {st.loaded && count}
    </span>
  );
}
