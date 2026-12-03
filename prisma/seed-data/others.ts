import { commonPending, focus, official, pending, rule, secondary, unverified, type SeedClient } from "./types";

const PF = "https://powerflag.mx/";
const PF_SUB = "https://powerflag.mx/suscripcion/";
const IG = "https://www.instagram.com/focus.entmt/";
const PIXNOY = "https://www.pixnoy.com/profile/focus.entmt/";
const AUTOLATINO = "https://autolatino.net/polarizado-de-carros/nuevo-leon/monterrey/";
const TP = "https://www.tramiteypension.mx/";
const TP_ABOUT = "https://www.tramiteypension.mx/about-1";
const LI = "https://mx.linkedin.com/in/cintya-ovalle-pensiones-imss-451b1464";

export const powerFlag: SeedClient = {
  slug: "power-flag-elite", tradeName: "Power Flag Elite", sector: "SPORTS", requiresProfessionalReview: false,
  summary: "FOCUS mantiene una relación de promotoría y socio estratégico. Dos unidades de marca con identidad y calendario de contenidos independientes: Power Flag Elite (deporte) y Super Star Elite (entretenimiento).",
  brands: [
    { name: "Power Flag Elite", slug: "power-flag-elite", tagline: "El poder de las banderas", description: "División deportiva.", isPrimary: true },
    { name: "Super Star Elite", slug: "super-star-elite", description: "División de entretenimiento y experiencias con personalidades, creadores e influencers." },
  ],
  entries: [
    official("EMPRESA", "Descripción", "Sistema nacional de Flag Football con procesos de inscripción, categorías deportivas y registro de equipos.", PF, { brand: "Power Flag Elite" }),
    official("IDENTIDAD_MARCA", "Frase institucional", "El poder de las banderas", PF, { brand: "Power Flag Elite" }),
    official("SERVICIOS", "Categorías deportivas", "U8, U10, U12, U14, U16, U18 y Open.", PF_SUB, { brand: "Power Flag Elite" }),
    official("MANUAL_COMUNICACION", "Lineamientos de registro", "El sitio publica lineamientos de registro, documentación de participantes y condiciones de participación.", PF_SUB, { brand: "Power Flag Elite" }),
    focus("EMPRESA", "Relación con FOCUS", "Promotoría y socio estratégico."),
    focus("EMPRESA", "Visión", "Visión nacional; estrategia en distintas regiones de México; torneos y etapas regionales; conectar el deporte con experiencias de entretenimiento; trabajo con patrocinadores, medios e influencers.", { brand: "Power Flag Elite" }),
    focus("MANUAL_COMUNICACION", "Ejes de comunicación", "Competencia, disciplina, rendimiento deportivo, desarrollo de atletas, formación, comunidad, espíritu de equipo, superación, competencias regionales y nacionales. Ambiente familiar; el crecimiento deportivo es el eje principal.", { brand: "Power Flag Elite" }),
    focus("IDENTIDAD_MARCA", "Concepto ELITE", "Llegar a ese nivel requiere esfuerzo, disciplina y mérito deportivo.", { brand: "Power Flag Elite" }),
    focus("PUBLICO_OBJETIVO", "Públicos", "Jugadores, padres de familia, equipos, entrenadores, organizadores, patrocinadores e instituciones deportivas.", { brand: "Power Flag Elite" }),
    focus("SERVICIOS", "Contenidos de la subcuenta", "Contenidos deportivos, torneos, resultados, convocatorias, inscripciones, categorías, patrocinios, historias de atletas y comunidad deportiva.", { brand: "Power Flag Elite" }),
    focus("EMPRESA", "Descripción de la división", "División de entretenimiento y experiencias con personalidades, creadores, influencers y figuras públicas vinculadas al proyecto deportivo. Identidad y calendario de contenidos independientes.", { brand: "Super Star Elite" }),
    focus("SERVICIOS", "Contenidos de la subcuenta", "Personalidades, influencers, exhibiciones, retos, activaciones, entretenimiento, experiencias y campañas comerciales.", { brand: "Super Star Elite" }),
    focus("OTRO", "Funcionalidades especiales del expediente", "Calendario de torneos, registro de eventos, control de sedes, categorías, equipos, patrocinadores, contratos, personalidades, derechos de imagen, entregables por patrocinador, reportes de alcance, resultados de campañas, material audiovisual. Calendario compartido cuando ambas marcas participen en un mismo evento."),
    rule("Temporadas anteriores", "No utilizar fechas, precios, participantes o patrocinios de temporadas anteriores como información vigente sin confirmación."),
    rule("No mezclar con otras unidades", "No mezclar información con FOCUS Entertainment aunque existan colaboraciones comerciales."),
    pending("OTRO", "Calendario oficial actualizado"),
    pending("MANUAL_COMUNICACION", "Reglamento vigente"),
    pending("SUCURSALES", "Directorio de sedes"),
    pending("CONTACTOS", "Contactos institucionales"),
    pending("OTRO", "Lista actual de patrocinadores"),
    pending("OTRO", "Derechos de uso de imagen", undefined, { brand: "Super Star Elite" }),
    pending("OTRO", "Personalidades confirmadas", undefined, { brand: "Super Star Elite" }),
    pending("DOCUMENTOS", "Contratos comerciales"),
    pending("PRECIOS", "Presupuestos de eventos", undefined, { isSensitive: true }),
    ...commonPending().filter((e) => e.field !== "Manual de identidad oficial" && e.field !== "Redes sociales oficiales"),
    pending("IDENTIDAD_MARCA", "Manual de identidad oficial", undefined, { brand: "Power Flag Elite" }),
    pending("IDENTIDAD_MARCA", "Manual de identidad oficial", undefined, { brand: "Super Star Elite" }),
    pending("ACCESOS", "Redes sociales oficiales", undefined, { brand: "Power Flag Elite" }),
    pending("ACCESOS", "Redes sociales oficiales", undefined, { brand: "Super Star Elite" }),
  ],
};

export const focusEntertainment: SeedClient = {
  slug: "focus-entertainment", tradeName: "FOCUS Entertainment", sector: "ENTERTAINMENT", requiresProfessionalReview: false,
  summary: "Unidad de negocio independiente de la operación tradicional de marketing: promotora de eventos y booking de artistas.",
  brands: [{ name: "FOCUS Entertainment", slug: "focus-entertainment", isPrimary: true }],
  entries: [
    official("EMPRESA", "Actividades publicadas", "Producción de eventos, booking de artistas, logística y seguridad, staff, influencer marketing y management.", IG),
    official("EMPRESA", "Publicaciones promocionales", "Presentaciones musicales, eventos y venta de boletos.", IG),
    secondary("EMPRESA", "Referencia pública alternativa", "Espejo público del perfil de Instagram @focus.entmt.", PIXNOY),
    focus("EMPRESA", "Naturaleza del negocio", "Unidad de negocio independiente. Actividad principal: promotora de eventos y booking de artistas."),
    focus("SERVICIOS", "Línea A — Booking de artistas", "Directorio de artistas, géneros, tarifas, disponibilidad, representantes, contactos, contratos, riders técnicos y de hospitalidad, condiciones comerciales, propuestas, seguimiento de negociaciones."),
    focus("SERVICIOS", "Línea B — Producción de eventos", "Evento, fecha, lugar, aforo, presupuesto, producción, logística, staff, seguridad, proveedores, artistas, patrocinadores, taquilla y venta de boletos."),
    focus("SERVICIOS", "Línea C — Marketing de eventos", "Campañas promocionales, materiales, videos, contenido de artistas, influencers, publicidad pagada, cobertura audiovisual, reportes de venta y resultados."),
    focus("SERVICIOS", "Línea D — Management y relaciones comerciales", "Contactos, negociaciones, contratos, seguimientos, propuestas comerciales, representantes y patrocinios."),
    rule("Tarifas de artistas", "Las tarifas no deben ser visibles para usuarios no autorizados.", { isSensitive: true }),
    rule("No mezclar con Power Flag Elite", "No mezclar información con Power Flag Elite aunque existan colaboraciones comerciales."),
    pending("ACCESOS", "Dominio oficial"),
    pending("EMPRESA", "Datos fiscales"),
    pending("PRODUCTOS", "Catálogo de artistas"),
    pending("PRECIOS", "Tarifas vigentes", undefined, { isSensitive: true }),
    pending("DOCUMENTOS", "Contratos de representación"),
    pending("CONTACTOS", "Proveedores"),
    pending("OTRO", "Inventario técnico"),
    pending("MANUAL_COMUNICACION", "Políticas comerciales"),
    ...commonPending(),
  ],
};

export const revolution: SeedClient = {
  slug: "revolution-detailing-monterrey", tradeName: "Revolution Detailing Monterrey", sector: "AUTOMOTIVE", requiresProfessionalReview: false,
  summary: "Servicios automotrices y detailing en Monterrey, Nuevo León. Catálogo real de servicios pendiente de confirmación.",
  brands: [{ name: "Revolution Detailing Monterrey", slug: "revolution-detailing-monterrey", isPrimary: true }],
  entries: [
    focus("EMPRESA", "Categoría provisional", "Servicios automotrices y detailing"),
    focus("EMPRESA", "Mercado", "Monterrey, Nuevo León"),
    secondary("EMPRESA", "Existencia en directorio", "Negocio listado como Revolution Detailing Monterrey en un directorio público.", AUTOLATINO, { note: "El directorio lo clasifica también como refacciones, reparación y polarizado; eso NO confirma el catálogo real de servicios." }),
    unverified("DIRECCIONES", "Dirección publicada", "Av. Lázaro Cárdenas 2929, Valle del Márquez, 64790, Monterrey, Nuevo León.", "Directorio AutoLatino", AUTOLATINO, "Dirección de directorio; requiere confirmación.", { location: "Monterrey, Nuevo León" }),
    unverified("CONTACTOS", "Teléfono publicado", "+52 81 1154 2922", "Directorio AutoLatino", AUTOLATINO, "Teléfono de directorio; requiere confirmación."),
    unverified("SUCURSALES", "Horario publicado", "Lunes a viernes 9:00–18:00; sábado 9:00–15:00.", "Directorio AutoLatino", AUTOLATINO, "Horario de directorio; requiere confirmación vigente."),
    unverified("SERVICIOS", "Categorías de servicio por investigar", "Detallado automotriz; lavado especializado; corrección de pintura; pulido; encerado; protección de pintura; tratamientos cerámicos; limpieza interior; detallado de interiores; polarizado; protección de superficies; servicios especiales para vehículos.", "Anexo maestro (categorías de investigación)", undefined, "Categorías de investigación, NO servicios confirmados."),
    focus("OTRO", "Marketing requerido", "Contenido visual de vehículos; antes y después; videos de procesos y resultados; promoción de servicios; campañas locales; promociones; solicitudes de cotización; medición de prospectos y conversiones."),
    pending("SERVICIOS", "Catálogo real de servicios"),
    pending("PRECIOS", "Precios", undefined, { isSensitive: true }),
    pending("SERVICIOS", "Paquetes"),
    pending("SERVICIOS", "Garantías"),
    pending("PRODUCTOS", "Marcas de productos utilizados"),
    ...commonPending(),
  ],
};

export const cintya: SeedClient = {
  slug: "cintya-ovalle", tradeName: "Cintya Ovalle", sector: "FINANCIAL_ADVISORY", requiresProfessionalReview: true,
  summary: "Consultoría y asesoría en pensiones, trámites y planeación de retiro (Trámite y Pensión). Marca comercial relacionada: A&E Consultores. Mercado nacional.",
  brands: [{ name: "Cintya Ovalle", slug: "cintya-ovalle", isPrimary: true }],
  entries: [
    official("EMPRESA", "Titular y marca relacionada", "Cintya Ovalle es directora de A&E Consultores.", TP),
    official("HISTORIA", "Biografía", "Licenciada en Ciencias de la Comunicación (UANL); trayectoria en el sector financiero desde 2002; Grupo Sura 2002–2013; fundó A&E Consultores en 2011; experiencia en cálculos actuariales y pensiones; autora de «10 Formas Básicas para obtener una mejor pensión».", TP_ABOUT),
    official("SERVICIOS", "Servicios publicados", "Pensiones por cesantía y vejez; invalidez; riesgo de trabajo; viudez; orfandad; rectificación de pensión; conservación de derechos; Modalidad 40; Ley del Seguro Social; planeación fiscal; capacitación empresarial; conferencias corporativas.", TP),
    secondary("EMPRESA", "Referencia profesional", "Perfil profesional de Cintya Ovalle en pensiones IMSS.", LI),
    focus("EMPRESA", "Mercado", "Nacional, México."),
    focus("TONO_VOZ", "Orientación de la comunicación", "Educativa y de asesoría: ayudar a comprender pensiones, retiro y trámites de seguridad social."),
    focus("OTRO", "Categoría de contenido A — Educación", "Ley 73, Ley 97, Modalidad 40, cesantía, vejez, invalidez, viudez, beneficiarios, AFORE, conservación de derechos."),
    focus("OTRO", "Categoría de contenido B — Autoridad", "Explicaciones de Cintya Ovalle, preguntas frecuentes, casos ilustrativos autorizados, videos educativos, conferencias, entrevistas, publicaciones."),
    focus("OTRO", "Categoría de contenido C — Comercial", "Asesorías, consultas, servicios de cálculo, trámites, planeación, contacto y seguimiento."),
    focus("OTRO", "Categoría de contenido D — Empresarial", "Capacitaciones, conferencias, planeación fiscal, consultoría, estrategias de retiro."),
    rule("Montos y promesas", "No garantizar montos de pensión ni prometer incrementos específicos."),
    rule("Estimaciones", "No presentar estimaciones como resoluciones oficiales."),
    rule("Requisitos legales", "No inventar requisitos legales; verificar la legislación y normativa vigente."),
    rule("Educación vs. asesoría", "Diferenciar información educativa de asesoría personalizada."),
    rule("Revisión de la especialista", "Someter información jurídica y fiscal a revisión de la especialista antes de publicarla."),
    unverified("CONTACTOS", "Correo publicado", "cintyaovalle@tramiteypension.mx", "Sitio web", TP, "Verificar antes de utilizarlo en campañas."),
    unverified("CONTACTOS", "Teléfono publicado", "+52 811 536 5925", "Sitio web", TP, "Verificar antes de utilizarlo en campañas."),
    unverified("DIRECCIONES", "Dirección publicada", "Calle Matamoros 1106, Barrio Antiguo, Monterrey, Nuevo León.", "Sitio web", TP, "Verificar antes de utilizarla en campañas.", { location: "Monterrey, Nuevo León" }),
    pending("ACCESOS", "Dominio definitivo (trámiteypension.mx o tramiteypensiones.mx)"),
    pending("SERVICIOS", "Catálogo vigente de servicios"),
    pending("PRECIOS", "Precios", undefined, { isSensitive: true }),
    pending("SUCURSALES", "Horarios"),
    ...commonPending(),
  ],
};
