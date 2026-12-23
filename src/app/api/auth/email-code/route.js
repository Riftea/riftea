export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// POST { email } → manda un código de 6 números para entrar (o crear la cuenta) con ese mail.
import { headers } from "next/headers";
import { issueCode, normEmail, validEmail } from "@/lib/login-code.server";
import { sendMail, mailerReady } from "@/lib/mailer";

// GET → { ready }: si el envío de mails está configurado (si no, la pantalla de ingreso no muestra la opción)
export async function GET() {
  return Response.json({ ready: mailerReady() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const email = normEmail(body.email);
  if (!validEmail(email)) return Response.json({ ok: false, error: "Revisá el mail: no parece válido." }, { status: 400 });
  if (!mailerReady()) return Response.json({ ok: false, error: "El ingreso con mail todavía no está disponible. Entrá con Google." }, { status: 503 });

  const h = await headers();
  const ip = (h.get("x-forwarded-for") || "").split(",")[0].trim() || h.get("x-real-ip") || "";
  const r = await issueCode(email, ip);
  if (r.error) return Response.json({ ok: false, error: r.error, wait: r.wait || null }, { status: 429 });

  const nice = `${r.code.slice(0, 3)} ${r.code.slice(3)}`;
  try {
    await sendMail({
      to: email,
      subject: `${nice} es tu código para entrar a Riftea`,
      text: `Tu código para entrar a Riftea es ${r.code}. Vence en 10 minutos.\n\nSi no lo pediste, ignorá este mail: nadie puede entrar sin el código.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px;color:#18181b">
  <h2 style="margin:0 0 8px">Tu código para entrar a Riftea</h2>
  <p style="margin:0 0 16px;color:#52525b">Escribilo en la pantalla de ingreso. Vence en 10 minutos.</p>
  <div style="font-size:36px;font-weight:800;letter-spacing:8px;background:#fff7ed;border:2px solid #f97316;border-radius:14px;padding:16px;text-align:center">${r.code}</div>
  <p style="margin:16px 0 0;font-size:13px;color:#71717a">Si no lo pediste, ignorá este mail: nadie puede entrar sin el código.</p>
</div>`,
    });
  } catch (e) {
    console.error("[email-code] no se pudo mandar:", e?.message || e);
    return Response.json({ ok: false, error: "No pudimos mandar el mail. Probá de nuevo en un rato o entrá con Google." }, { status: 502 });
  }
  return Response.json({ ok: true });
}
