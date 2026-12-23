// app/terminos/page.js
export default function TerminosPage() {
  return (
    <div className="min-h-screen bg-app app-glow text-fg">
      <div className="container mx-auto px-4 py-12">
        <div className="max-w-4xl mx-auto bg-card backdrop-blur-lg rounded-3xl border border-line shadow-xl shadow-black/5 dark:shadow-black/40 p-8 md:p-12">
          
          {/* Header */}
          <div className="text-center mb-12">
            <h1 className="text-4xl md:text-5xl font-bold text-fg mb-4">
              📋 Términos y Condiciones
            </h1>
            <p className="text-xl text-fg/85">
              Participación en Sorteos - Riftea
            </p>
            <div className="w-24 h-1 bg-gradient-to-r from-purple-500 to-pink-500 mx-auto mt-6"></div>
          </div>

          {/* Disclaimer Principal */}
          <div className="bg-gradient-to-r from-green-500/20 to-emerald-500/20 border border-green-400/30 rounded-2xl p-6 mb-8">
            <div className="flex items-start space-x-4">
              <div className="text-3xl">🎁</div>
              <div>
                <h2 className="text-2xl font-bold text-fg mb-3">
                  ⚡ Importante: Los Tickets son SIEMPRE un Regalo
                </h2>
                <p className="text-lg text-fg leading-relaxed">
                  <strong>Todos los tickets de participación son completamente GRATUITOS</strong> y se otorgan como 
                  muestra de agradecimiento por tu compra en nuestra plataforma. No estás obligado/a a participar 
                  en ningún sorteo. Los tickets son un regalo adicional por confiar en nosotros.
                </p>
              </div>
            </div>
          </div>

          {/* Secciones de Términos */}
          <div className="space-y-8 text-fg">
            
            {/* 1. Participación Voluntaria */}
            <section className="bg-card rounded-2xl p-6 backdrop-blur-sm">
              <h3 className="text-2xl font-bold text-fg mb-4 flex items-center">
                <span className="text-blue-600 dark:text-blue-400 mr-3">🤝</span>
                1. Participación Voluntaria
              </h3>
              <div className="space-y-3 text-lg leading-relaxed">
                <p>
                  • La participación en todos los sorteos es <strong>completamente voluntaria</strong>.
                </p>
                <p>
                  • Los tickets se otorgan automáticamente como <strong>regalo por tu compra</strong>, pero puedes elegir no usarlos.
                </p>
                <p>
                  • Puedes solicitar la <strong>devolución de tickets no utilizados</strong> antes del sorteo.
                </p>
                <p>
                  • No existe ninguna obligación de participar para recibir tu producto/servicio.
                </p>
              </div>
            </section>

            {/* 2. Sistema de Financiamiento */}
            <section className="bg-card rounded-2xl p-6 backdrop-blur-sm">
              <h3 className="text-2xl font-bold text-fg mb-4 flex items-center">
                <span className="text-green-600 dark:text-green-400 mr-3">💰</span>
                2. Sistema de Financiamiento Transparente
              </h3>
              <div className="space-y-3 text-lg leading-relaxed">
                <p>
                  • <strong>50% del valor</strong> de tu compra se destina exclusivamente al fondo de premios.
                </p>
                <p>
                  • <strong>50% restante</strong> cubre costos operativos de la plataforma.
                </p>
                <p>
                  • El sorteo se hace automáticamente al <strong>completarse el cupo</strong>, o en la <strong>fecha elegida</strong> por el organizador si la definió.
                </p>
                <p>
                  • Todos los fondos destinados a premios son <strong>auditables y transparentes</strong>.
                </p>
              </div>
            </section>

            {/* 3. Proceso del Sorteo */}
            <section className="bg-card rounded-2xl p-6 backdrop-blur-sm">
              <h3 className="text-2xl font-bold text-fg mb-4 flex items-center">
                <span className="text-purple-600 dark:text-purple-400 mr-3">🎲</span>
                3. Proceso del Sorteo
              </h3>
              <div className="space-y-3 text-lg leading-relaxed">
                <p>
                  • Se participa con <strong>chances</strong>: cada $2.000 en contenido digital da <strong>1 chance</strong> y 5 chances forman 1 ticket (si la compra no llega a 5, el ticket queda con las chances pagadas), que se pueden repartir entre distintos sorteos. Cada chance es un número en el sorteo.
                </p>
                <p>
                  • Por defecto el sorteo se hace <strong>al completarse el cupo</strong>, con azar público (drand) que cualquiera puede verificar. El orden completo queda publicado.
                </p>
                <p>
                  • <strong>Sorteo en una fecha:</strong> si el organizador eligió una fecha, a esa hora se sortea con las personas que haya participado, aunque no se complete el cupo. El organizador entrega el premio completo y cobra solo lo recaudado. Si participa una sola persona, gana directamente solo si el organizador lo aceptó al crear el sorteo; si no, se cancela y recupera sus chances.
                </p>
                <p>
                  • <strong>Servicios:</strong> el organizador indica la zona donde presta el servicio. Si el ganador está fuera de esa zona y no es viable prestarlo, el organizador puede entregarle el valor del premio en dinero, coordinándolo con él.
                </p>
              </div>
            </section>

            {/* 4. Cancelaciones y tickets */}
            <section className="bg-card rounded-2xl p-6 backdrop-blur-sm">
              <h3 className="text-2xl font-bold text-fg mb-4 flex items-center">
                <span className="text-orange-600 dark:text-orange-400 mr-3">🔄</span>
                4. Cancelaciones y tickets
              </h3>
              <div className="space-y-3 text-lg leading-relaxed">
                <p>
                  • Si un sorteo vence sin completarse (o, en un sorteo en una fecha, con menos de 2 participaciones) o se cancela, <strong>las chances vuelven a sus dueños</strong> para usarlas en otro sorteo.
                </p>
                <p>
                  • Los tickets no se canjean por dinero. Lo que se compra es el contenido digital; los tickets vienen de regalo.
                </p>
                <p>
                  • El ganador tiene <strong>20 días</strong> para reclamar el premio. Si no lo hace, pasa al siguiente del ranking.
                </p>
              </div>
            </section>

            {/* 5. Responsabilidades y Limitaciones */}
            <section className="bg-card rounded-2xl p-6 backdrop-blur-sm">
              <h3 className="text-2xl font-bold text-fg mb-4 flex items-center">
                <span className="text-red-600 dark:text-red-400 mr-3">⚖️</span>
                5. Responsabilidades y Limitaciones
              </h3>
              <div className="space-y-3 text-lg leading-relaxed">
                <p>
                  • Riftea actúa únicamente como <strong>plataforma facilitadora</strong> de sorteos.
                </p>
                <p>
                  • Los premios son financiados <strong>exclusivamente por las contribuciones</strong> de las compras.
                </p>
                <p>
                  • No garantizamos que todos los sorteos completen su cupo: los que vencen sin completarse se cancelan y devuelven las chances, salvo los sorteos en una fecha, que se sortean con los que haya.
                </p>
                <p>
                  • La plataforma se reserva el derecho de <strong>suspender sorteos</strong> por causas técnicas o legales.
                </p>
              </div>
            </section>

            {/* 6. Privacidad y Datos */}
            <section className="bg-card rounded-2xl p-6 backdrop-blur-sm">
              <h3 className="text-2xl font-bold text-fg mb-4 flex items-center">
                <span className="text-cyan-600 dark:text-cyan-400 mr-3">🔐</span>
                6. Privacidad y Protección de Datos
              </h3>
              <div className="space-y-3 text-lg leading-relaxed">
                <p>
                  • Todos los datos personales se manejan conforme a la <strong>Ley de Protección de Datos Personales (Argentina)</strong>.
                </p>
                <p>
                  • Los tickets utilizan <strong>identificadores anónimos</strong> para proteger tu privacidad.
                </p>
                <p>
                  • Solo compartimos información del ganador con su <strong>consentimiento explícito</strong>.
                </p>
                <p>
                  • Puedes solicitar la <strong>eliminación de tus datos</strong> en cualquier momento.
                </p>
              </div>
            </section>

          </div>

          {/* Contacto y Soporte */}
          <div className="mt-12 bg-gradient-to-r from-blue-500/20 to-purple-500/20 border border-blue-400/30 rounded-2xl p-6">
            <h3 className="text-2xl font-bold text-fg mb-4 flex items-center">
              <span className="text-blue-600 dark:text-blue-400 mr-3">📧</span>
              Contacto y Ayuda
            </h3>
            <p className="text-lg text-fg mb-4">
              Si tienes dudas sobre estos términos o necesitás ayuda:
            </p>
            <div className="grid md:grid-cols-2 gap-4 text-fg/85">
              <div>
                <strong>Email:</strong> ayuda@riftea.com
              </div>
              <div>
                <strong>Horario:</strong> Lun-Vie 9:00-18:00 (GMT-3)
              </div>
            </div>
          </div>

          {/* Footer Legal */}
          <div className="mt-8 pt-6 border-t border-line text-center text-muted">
            <p className="text-sm">
              Última actualización: {new Date().toLocaleDateString('es-AR')}<br/>
              Estos términos están sujetos a la legislación argentina y cualquier disputa 
              será resuelta en los tribunales de la Ciudad Autónoma de Buenos Aires.
            </p>
          </div>

        </div>
      </div>
    </div>
  );
}