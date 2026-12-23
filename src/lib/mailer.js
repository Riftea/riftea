// Envío de emails con Resend (https://resend.com) por su API HTTP, sin dependencias.
// Variables: RESEND_API_KEY (obligatoria) y EMAIL_FROM (opcional, ej. "Riftea <acceso@riftea.com>").
export const mailerReady = () => !!process.env.RESEND_API_KEY;

export async function sendMail({ to, subject, html, text }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("Falta RESEND_API_KEY");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM || "Riftea <acceso@riftea.com>", to: [to], subject, html, text }),
  });
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`Resend ${r.status}: ${body.slice(0, 200)}`);
  }
  return true;
}
