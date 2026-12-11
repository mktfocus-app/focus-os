import type { Metadata } from "next";

export const metadata: Metadata = { title: "Términos del servicio · FOCUS OS" };
const contact = process.env.PUBLIC_CONTACT_EMAIL;

/** Página pública (sin inicio de sesión): la piden las redes sociales (p. ej. TikTok) para autorizar la conexión. */
export default function TermsPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-5 py-12 text-sm leading-relaxed">
      <h1 className="text-2xl font-semibold">Términos del servicio de FOCUS OS</h1>
      <p className="text-muted">Última actualización: diciembre de 2026.</p>
      <p>FOCUS OS es una herramienta interna de FOCUS, agencia de marketing de Monterrey, México. Estos términos aplican a las cuentas de redes sociales que se conectan a ella.</p>
      <ul className="list-disc space-y-2 pl-5">
        <li>Solo conectamos cuentas cuyo titular o responsable autorizó expresamente a FOCUS para administrarlas.</li>
        <li>FOCUS OS publica únicamente contenido que el equipo de FOCUS preparó y aprobó antes. El titular de la cuenta puede retirar el permiso cuando quiera.</li>
        <li>El contenido publicado debe respetar las normas de la comunidad de cada red social y las leyes aplicables. FOCUS revisa el contenido antes de aprobarlo.</li>
        <li>FOCUS puede dejar de publicar o desconectar una cuenta en cualquier momento si hay dudas sobre la autorización.</li>
        <li>FOCUS OS se ofrece tal como está, para uso interno de la agencia, y no es un servicio abierto al público.</li>
      </ul>
      <p>Dudas: {contact ? <a className="text-accent underline" href={`mailto:${contact}`}>{contact}</a> : "comunícate con tu contacto en FOCUS"}. Consulta también el <a className="text-accent underline" href="/privacidad">aviso de privacidad</a>.</p>
    </main>
  );
}
