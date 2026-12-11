import type { Metadata } from "next";

export const metadata: Metadata = { title: "Aviso de privacidad · FOCUS OS" };
const contact = process.env.PUBLIC_CONTACT_EMAIL;

/** Página pública (sin inicio de sesión): la piden las redes sociales (p. ej. TikTok) para autorizar la conexión. */
export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-5 py-12 text-sm leading-relaxed">
      <h1 className="text-2xl font-semibold">Aviso de privacidad de FOCUS OS</h1>
      <p className="text-muted">Última actualización: diciembre de 2026.</p>
      <p>FOCUS OS es la herramienta interna de FOCUS, una agencia de marketing de Monterrey, México. La usa únicamente el equipo de FOCUS para administrar el contenido de redes sociales de sus clientes. No es una aplicación pública y los clientes no inician sesión en ella.</p>
      <h2 className="text-lg font-semibold">Qué información usamos</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Datos de las cuentas de redes sociales que el titular o la agencia autoriza conectar: nombre de usuario y el permiso (token) que la red nos entrega.</li>
        <li>El contenido que FOCUS prepara para esas cuentas (videos, fotos, textos y fechas de publicación).</li>
        <li>Datos de los miembros del equipo de FOCUS que usan la herramienta (nombre, correo y actividad dentro del sistema).</li>
      </ul>
      <h2 className="text-lg font-semibold">Para qué la usamos</h2>
      <p>Solo para publicar, en la cuenta que lo autorizó, el contenido que el equipo de FOCUS preparó y aprobó previamente. No publicamos nada que no haya sido aprobado por una persona, no leemos mensajes privados y no vendemos ni compartimos esta información con terceros con fines comerciales.</p>
      <h2 className="text-lg font-semibold">Cómo la protegemos</h2>
      <p>Los permisos de las redes se guardan cifrados. El acceso al sistema está limitado al equipo de FOCUS, con verificación en dos pasos, y la información de cada cliente se mantiene separada de la de los demás.</p>
      <h2 className="text-lg font-semibold">Cómo retirar el permiso o pedir que borremos tus datos</h2>
      <p>Puedes retirar el acceso de FOCUS OS en cualquier momento desde la configuración de seguridad de tu cuenta en la red social. También puedes pedirnos que eliminemos los permisos y datos guardados de tu cuenta{contact ? <> escribiendo a <a className="text-accent underline" href={`mailto:${contact}`}>{contact}</a></> : " comunicándote con tu contacto en FOCUS"}.</p>
    </main>
  );
}
