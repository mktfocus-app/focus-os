import { commonPending, focus, healthRules, pending, rule, secondary, unverified, type SeedClient } from "./types";

const DIR = "https://www.directoriometabolico.com.mx/clinicas-para-bajar-de-peso/monterrey/perfilat-control-de-peso-salud-y-belleza/";
const GLASSDOOR = "https://www.glassdoor.co.uk/Job/puerto-vallarta-servicio-al-paciente-jobs-SRCH_IL.0,15_IC3486706_KW16,36.htm";
const SIMPLY = "https://www.simplyhired.mx/job/R-g7uED8NJIndBCUAZVKOeoEHjpzwKV6BRgdxTFBMCyJzWnAlTvlBg";

export const perfilatMonterrey: SeedClient = {
  slug: "perfilat-monterrey", tradeName: "PerfilAT Monterrey", groupName: "PerfilAT", sector: "HEALTH", requiresProfessionalReview: true,
  summary: "Cuenta activa de FOCUS. Opera en Monterrey y Saltillo con distintas sucursales; requiere administración de contenidos por ubicación.",
  brands: [{ name: "PerfilAT Monterrey", slug: "perfilat-monterrey", tagline: "Tu cambio comienza aquí", isPrimary: true }],
  entries: [
    focus("EMPRESA", "Categoría", "Control de peso, salud y belleza"),
    focus("EMPRESA", "Mercado", "Monterrey y Saltillo (Nuevo León y Coahuila), México"),
    focus("EMPRESA", "Estado de la cuenta con FOCUS", "Cuenta activa"),
    focus("IDENTIDAD_MARCA", "Frase de marca", "Tu cambio comienza aquí"),
    focus("TONO_VOZ", "Tono de comunicación", "Profesional, cercano y comercial"),
    focus("SUCURSALES", "Estructura de sucursales", "Distintas sucursales; los contenidos y campañas se administran por ubicación (por sucursal y generales para Monterrey y Saltillo)."),
    secondary("EMPRESA", "Descripción pública", "Marca enfocada en control de peso, salud y belleza; la información pública describe atención médica relacionada con control de peso, obesidad, control metabólico y medicina preventiva.", DIR),
    secondary("CONTACTOS", "Teléfono público localizado", "+52 826 105 4205", DIR, { note: "Teléfono de directorio; no se asume que corresponda a todas las sucursales." }),
    unverified("EMPRESA", "Operación multisucursal y expansión comercial", "Publicaciones de reclutamiento describen una operación de varias sucursales en Monterrey y una expansión comercial.", "Publicaciones de reclutamiento (sin URL específica en el anexo)", undefined, "Falta URL concreta de la publicación."),
    unverified("SERVICIOS", "Líneas de negocio por investigar", "Control de peso; atención médica; nutrición; seguimiento de pacientes; evaluación corporal; medicina preventiva; servicios de salud y belleza.", "Anexo maestro (categorías de investigación)", undefined, "Categorías de investigación, NO servicios confirmados. No asumir que todas están disponibles en todas las sucursales; verificar individualmente."),
    pending("SUCURSALES", "Lista completa y actualizada de sucursales"),
    pending("DIRECCIONES", "Direcciones y teléfonos individuales por sucursal"),
    pending("SUCURSALES", "Horarios por sucursal"),
    pending("SERVICIOS", "Catálogo de servicios por sucursal"),
    pending("PRECIOS", "Precios", undefined, { isSensitive: true }),
    pending("PROMOCIONES", "Promociones vigentes", undefined, { isSensitive: true }),
    ...commonPending(),
    ...healthRules(),
  ],
};

export const perfilatMexico: SeedClient = {
  slug: "perfilat-mexico", tradeName: "PerfilAT México", groupName: "PerfilAT", sector: "HEALTH", requiresProfessionalReview: true,
  summary: "Cuenta independiente de PerfilAT Monterrey. Mercado: Ciudad de México, Estado de México y Puerto Vallarta. Expediente, calendario, campañas, presupuestos y reportes propios.",
  brands: [{ name: "PerfilAT México", slug: "perfilat-mexico", isPrimary: true }],
  entries: [
    focus("EMPRESA", "Categoría", "Control de peso, salud y belleza"),
    focus("EMPRESA", "Mercado", "Ciudad de México, Estado de México y Puerto Vallarta (Jalisco)"),
    focus("EMPRESA", "Independencia del expediente", "Cuenta independiente de PerfilAT Monterrey."),
    secondary("SUCURSALES", "Nuevas aperturas en Puerto Vallarta", "Referencias de contratación de personal para nuevas aperturas de PerfilAT en Puerto Vallarta, zona Centrocity Aramara.", GLASSDOOR, { location: "Puerto Vallarta, Jalisco", note: "Es una referencia de reclutamiento; no confirma dirección definitiva ni apertura." }),
    rule("No copiar ubicaciones de otros expedientes", "Prohibido copiar automáticamente ubicaciones, teléfonos o datos de PerfilAT Monterrey o PerfilAT Kids a este expediente."),
    pending("SUCURSALES", "Nombre y dirección de cada sucursal"),
    pending("SUCURSALES", "Sucursales activas en CDMX", undefined, { location: "Ciudad de México" }),
    pending("SUCURSALES", "Sucursales activas en Estado de México", undefined, { location: "Estado de México" }),
    pending("DIRECCIONES", "Dirección definitiva de Puerto Vallarta", undefined, { location: "Puerto Vallarta, Jalisco" }),
    pending("CONTACTOS", "Teléfonos y WhatsApp"),
    pending("SUCURSALES", "Horarios"),
    pending("SERVICIOS", "Servicios y precios", undefined, { isSensitive: true }),
    pending("PROMOCIONES", "Promociones", undefined, { isSensitive: true }),
    pending("IDENTIDAD_MARCA", "Lineamientos específicos de esta cuenta"),
    ...commonPending(),
    ...healthRules(),
  ],
};

export const perfilatKids: SeedClient = {
  slug: "perfilat-kids", tradeName: "PerfilAT Kids", groupName: "PerfilAT", sector: "HEALTH", requiresProfessionalReview: true,
  summary: "Marca enfocada en control de peso de niños y adolescentes. Comunicación dirigida a madres, padres y tutores.",
  brands: [{ name: "PerfilAT Kids", slug: "perfilat-kids", isPrimary: true }],
  entries: [
    focus("EMPRESA", "Categoría", "Salud, control de peso infantil y acompañamiento especializado"),
    focus("EMPRESA", "Mercado", "México (la referencia pública localizada corresponde a San Nicolás de los Garza, Nuevo León)"),
    focus("EMPRESA", "Enfoque", "Control de peso de niños y adolescentes."),
    focus("PUBLICO_OBJETIVO", "Público objetivo", "Madres, padres y tutores."),
    focus("TONO_VOZ", "Tono de comunicación", "Familiar, profesional y empático."),
    secondary("EMPRESA", "Contratación de pediatras", "Referencias de contratación de médicos pediatras para PerfilAT Kids; la oferta identifica una operación de control de peso, salud y belleza con atención pediátrica.", SIMPLY, { location: "San Nicolás de los Garza, Nuevo León" }),
    unverified("SERVICIOS", "Áreas de contenido (sujetas a validación del catálogo vigente)", "Atención pediátrica; nutrición infantil; acompañamiento familiar; hábitos saludables; actividad física; movilidad; seguimiento médico; educación alimentaria; bienestar infantil y adolescente.", "Proporcionado por FOCUS (como categorías de contenido)", undefined, "Se usan como categorías de contenido, no como catálogo de servicios confirmado."),
    focus("OTRO", "Contenido a generar", "Guiones educativos para padres; reels de concientización; hábitos saludables; videos con especialistas; preguntas frecuentes; actividad física; nutrición; campañas de captación de pacientes."),
    rule("Comunicación hacia los padres", "La comunicación se dirige a los padres, con lenguaje empático."),
    rule("Sin estigmatización", "No promover dietas extremas, no culpabilizar a los niños ni presentar el peso como tema de vergüenza."),
    rule("Menores e imágenes", "No utilizar imágenes de menores sin autorización."),
    rule("Información clínica", "No publicar información clínica identificable."),
    pending("SERVICIOS", "Catálogo oficial de servicios"),
    pending("SUCURSALES", "Sucursales"),
    pending("CONTACTOS", "Especialistas vigentes"),
    pending("SUCURSALES", "Horarios"),
    pending("CONTACTOS", "Contactos"),
    pending("PRECIOS", "Tarifas", undefined, { isSensitive: true }),
    pending("MANUAL_COMUNICACION", "Protocolos institucionales"),
    ...commonPending(),
    ...healthRules(),
  ],
};

export const balanc: SeedClient = {
  slug: "balanc", tradeName: "BalanC", sector: "HEALTH", requiresProfessionalReview: true,
  summary: "Salud, control de peso y medicina estética. Mercado identificado: Monterrey, Nuevo León. No confundir con otras empresas de nombre similar (p. ej. BALANS).",
  brands: [{ name: "BalanC", slug: "balanc", isPrimary: true }],
  entries: [
    focus("EMPRESA", "Categoría provisional", "Salud, control de peso y medicina estética"),
    rule("No confundir con marcas similares", "BalanC no debe confundirse con otras empresas de nombre similar como BALANS."),
    secondary("EMPRESA", "Descripción en directorios", "Negocio identificado como Dr. BalanC, descrito en directorios como centro médico relacionado con medicina estética y control de peso (Monterrey, Nuevo León).", "https://eldoctor.com.mx/clinica/dr-balanc-monterrey", { location: "Monterrey, Nuevo León" }),
    unverified("SERVICIOS", "Servicios y categorías en plataforma de citas", "Control de peso; consulta inicial; consulta de seguimiento; evaluación corporal; medicina estética; tratamientos faciales; servicios de cuidado estético.", "AgendaPro (plataforma de citas)", "https://agendapro.com/site/mx/drbalanc/58525", "Los directorios no garantizan que todos los tratamientos sigan vigentes."),
    unverified("CONTACTOS", "Profesionales mencionados públicamente", "Dr. Kevin Chavarría; Dra. Flor Manzanares.", "Doctoralia / directorios", "https://www.doctoralia.com.mx/perfil/kevin-chavarria", "Referencias públicas; no confirman que continúen activos."),
    pending("EMPRESA", "Nombre comercial definitivo (BalanC o Dr. BalanC)"),
    pending("ACCESOS", "Dominio oficial"),
    pending("SERVICIOS", "Catálogo vigente"),
    pending("CONTACTOS", "Profesionales actualmente activos"),
    pending("SUCURSALES", "Sucursales"),
    pending("CONTACTOS", "Contactos"),
    pending("PRECIOS", "Tarifas", "No registrar precios de directorios como tarifas oficiales sin aprobación.", { isSensitive: true }),
    pending("PROMOCIONES", "Promociones", undefined, { isSensitive: true }),
    ...commonPending(),
    ...healthRules(),
  ],
};
