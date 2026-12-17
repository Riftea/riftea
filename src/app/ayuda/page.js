// app/ayuda/page.js — pedidos de ayuda (la urgencia la clasifica un admin, no el usuario)
"use client";
import { useState } from "react";
import { useSession } from "next-auth/react";
import Tikito from "@/components/tikito/Tikito";
import { useTikitoOn, setTikitoOn } from "@/components/tikito/Tip";

export default function AyudaPage() {
  const { data: session } = useSession();
  const tikitoOn = useTikitoOn();
  const [formData, setFormData] = useState({
    subject: '',
    category: 'general',
    message: '',
    email: ''
  });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);

    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          email: session?.user?.email || formData.email,
          userName: session?.user?.name
        })
      });

      const j = await res.json().catch(() => ({}));
      if (res.ok) {
        setSent(true);
        setFormData({ subject: '', category: 'general', message: '', email: '' });
      } else {
        alert(j?.error || 'Error al enviar el mensaje');
      }
    } catch (error) {
      alert('Error de conexión');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-app app-glow pt-20 text-fg">
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        
        <h1 className="text-4xl font-bold text-fg mb-8">🛟 Centro de Ayuda</h1>

        {/* Ayudante: Tikito */}
        <div className="mb-8 flex items-center gap-4 rounded-3xl border border-line bg-card p-5">
          <Tikito expr={tikitoOn ? "guino" : "sorpresa"} size={64} />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-fg">Ayudante Tiketito</h2>
            <p className="text-sm text-muted">
              Donde veas un <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-orange-500 text-[10px] font-black text-white dark:bg-violet-500">!</span>{" "}
              te explica qué es cada cosa. Si lo apagás, igual ves el consejo, pero sin Tiketito.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={tikitoOn}
            onClick={() => setTikitoOn(!tikitoOn)}
            className={`relative h-7 w-12 shrink-0 rounded-full transition ${tikitoOn ? "bg-orange-500 dark:bg-violet-500" : "bg-line"}`}
            aria-label="Ayudante Tiketito"
          >
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${tikitoOn ? "left-6" : "left-1"}`} />
          </button>
        </div>

        {sent && (
          <div className="bg-green-500/20 border border-green-500/50 rounded-2xl p-6 mb-8">
            <div className="flex items-center gap-3">
              <span className="text-2xl">✅</span>
              <div>
                <h3 className="text-green-700 dark:text-green-300 font-bold">¡Mensaje enviado!</h3>
                <p className="text-green-800 dark:text-green-200/80">Te responderemos pronto a tu email.</p>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Formulario de Contacto */}
          <div className="lg:col-span-2">
            <div className="bg-card backdrop-blur-lg rounded-3xl p-8 border border-line">
              <h2 className="text-2xl font-bold text-fg mb-6">📝 Contacto</h2>
              
              <form onSubmit={handleSubmit} className="space-y-6">
                
                <div className="grid grid-cols-1 gap-4">
                  <div>
                    <label className="block text-muted text-sm mb-2">Categoría</label>
                    <select 
                      value={formData.category}
                      onChange={(e) => setFormData({...formData, category: e.target.value})}
                      className="w-full px-4 py-3 bg-app border border-line rounded-xl text-fg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="general">Consulta General</option>
                      <option value="technical">Problema Técnico</option>
                      <option value="payment">Pagos y Facturas</option>
                      <option value="account">Cuenta y Perfil</option>
                      <option value="abuse">Reportar Abuso</option>
                    </select>
                  </div>
                  
                </div>

                {!session && (
                  <div>
                    <label className="block text-muted text-sm mb-2">Tu email</label>
                    <input
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="para poder responderte"
                      className="w-full px-4 py-3 bg-app border border-line rounded-xl text-fg placeholder:text-subtle focus:outline-none focus:ring-2 focus:ring-blue-500"
                      required
                    />
                  </div>
                )}

                <div>
                  <label className="block text-muted text-sm mb-2">Asunto</label>
                  <input 
                    type="text"
                    value={formData.subject}
                    onChange={(e) => setFormData({...formData, subject: e.target.value})}
                    placeholder="Describí tu consulta brevemente…"
                    className="w-full px-4 py-3 bg-app border border-line rounded-xl text-fg placeholder:text-subtle focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-muted text-sm mb-2">Mensaje</label>
                  <textarea 
                    rows={6}
                    value={formData.message}
                    onChange={(e) => setFormData({...formData, message: e.target.value})}
                    placeholder="Contanos más detalles sobre tu consulta…"
                    className="w-full px-4 py-3 bg-app border border-line rounded-xl text-fg placeholder:text-subtle focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                    required
                  ></textarea>
                </div>

                <button 
                  type="submit"
                  disabled={sending}
                  className="w-full py-3 bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 disabled:opacity-50 text-white font-bold rounded-xl shadow-lg hover:shadow-xl transform hover:scale-105 transition-all duration-200"
                >
                  {sending ? 'Enviando...' : '📨 Enviar Mensaje'}
                </button>
                <p className="text-xs text-muted text-center">
                  Podés mandar 1 consulta por día. Si tenés una abierta, esperá nuestra respuesta antes de mandar otra.
                </p>
              </form>
            </div>
          </div>

          {/* Información y FAQ */}
          <div className="space-y-6">
            
            {/* Contacto Directo */}
            <div className="bg-card backdrop-blur-lg rounded-2xl p-6 border border-line">
              <h3 className="text-lg font-bold text-fg mb-4">📞 Contacto Directo</h3>
              
              <div className="space-y-3 text-sm">
                <div className="flex items-center gap-3">
                  <span>📧</span>
                  <div>
                    <p className="text-fg">Email</p>
                    <p className="text-blue-700 dark:text-blue-300">ayuda@riftea.com</p>
                  </div>
                </div>
                
                <div className="flex items-center gap-3">
                  <span>💬</span>
                  <div>
                    <p className="text-fg">WhatsApp</p>
                    <p className="text-green-700 dark:text-green-300">+54 9 11 1234-5678</p>
                  </div>
                </div>
                
                <div className="flex items-center gap-3">
                  <span>🕰</span>
                  <div>
                    <p className="text-fg">Horarios</p>
                    <p className="text-muted">Lun-Vie 9:00-18:00</p>
                  </div>
                </div>
              </div>
            </div>

            {/* FAQ Rápido */}
            <div className="bg-card backdrop-blur-lg rounded-2xl p-6 border border-line">
              <h3 className="text-lg font-bold text-fg mb-4">❓ Preguntas Frecuentes</h3>
              
              <div className="space-y-4">
                <details className="group">
                  <summary className="flex cursor-pointer items-center justify-between text-fg hover:text-fg">
                    <span>¿Cómo crear un sorteo?</span>
                    <span className="transition group-open:rotate-180">↓</span>
                  </summary>
                  <p className="mt-2 text-muted text-sm">
                    Ve a &quot;Crear Sorteo&quot; en tu menú, completa los datos y publica cuando esté listo.
                  </p>
                </details>
                
                <details className="group">
                  <summary className="flex cursor-pointer items-center justify-between text-fg hover:text-fg">
                    <span>¿Cómo comprar tickets?</span>
                    <span className="transition group-open:rotate-180">↓</span>
                  </summary>
                  <p className="mt-2 text-muted text-sm">
                    Entra al sorteo, selecciona cantidad y completa el pago.
                  </p>
                </details>
                
                <details className="group">
                  <summary className="flex cursor-pointer items-center justify-between text-fg hover:text-fg">
                    <span>¿Cuándo se sortea?</span>
                    <span className="transition group-open:rotate-180">↓</span>
                  </summary>
                  <p className="mt-2 text-muted text-sm">
                    Cada sorteo tiene fecha límite. Se sortea automáticamente al completarse.
                  </p>
                </details>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}