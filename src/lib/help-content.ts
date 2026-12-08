/** Manual breve dentro de la página. Una entrada por sección del menú; `key` coincide con NAV. Solo español (idioma de trabajo del equipo). */
export type HelpEntry = { key: string; title: string; what: string; how: string[] };

export const HELP: HelpEntry[] = [
  { key: "dashboard", title: "Dashboard", what: "Foto rápida de todos los clientes y de lo que toca atender hoy.",
    how: ["Arriba, «Qué toca hoy» muestra aprobaciones pendientes, tareas atrasadas, avisos y próximas publicaciones; cada línea te lleva a resolverlo.", "Usa los filtros para ver un cliente, un responsable o un rango de fechas.", "Toca la tarjeta de un cliente para abrir su expediente."] },
  { key: "command", title: "Centro de Comando IA", what: "Pídele trabajo a los agentes de IA (investigación, creativo, community…) en lenguaje normal.",
    how: ["Elige el cliente y escribe qué necesitas, por ejemplo «propón 5 ideas de reels para marzo».", "Lo que el agente propone queda PENDIENTE: nada se publica ni se confirma solo.", "Si pides buscar en internet, la búsqueda tiene costo; el agente la usa solo cuando se lo pides."] },
  { key: "clients", title: "Clientes", what: "Expediente de cada cliente: datos, base de conocimiento, proyectos, tareas y actividad.",
    how: ["Abre un cliente y ve a «Datos pendientes de validación» para aprobar o corregir lo que propuso la IA.", "Solo los datos confirmados se usan como verdad en los textos que escriben los agentes.", "Precios, promociones y presupuestos nunca se confirman solos: los aprueba un administrador."] },
  { key: "services", title: "Servicios contratados", what: "Qué servicios y cuántos al mes tiene cada cliente con FOCUS.",
    how: ["Agrega el servicio y la cantidad al mes (por ejemplo, 12 publicaciones).", "Los Reportes comparan lo contratado contra lo entregado."] },
  { key: "projects", title: "Proyectos", what: "Agrupan el trabajo de un cliente (una campaña, un lanzamiento, el mes).", how: ["Crea el proyecto, ponle responsable y fechas.", "Las tareas y los contenidos se ligan a un proyecto."] },
  { key: "departments", title: "Departamentos", what: "Vista por área (creativo, community, estrategia…) con su memoria de aprendizajes.", how: ["Consulta qué ha aprendido cada área.", "Corrige o borra una nota de memoria si ya no aplica."] },
  { key: "agents", title: "Agentes IA", what: "Lista de los agentes, qué hacen y sus límites de uso.", how: ["Revisa las ejecuciones recientes y su resultado.", "Si un agente falla, el mensaje dice la causa."] },
  { key: "tasks", title: "Tareas", what: "Pendientes del equipo con responsable y fecha límite.", how: ["Crea la tarea, asígnala y pon fecha.", "Las atrasadas aparecen en rojo y en «Qué toca hoy»."] },
  { key: "content", title: "Producción de Contenidos", what: "Cada pieza (video, diseño, copy) y en qué etapa va.", how: ["Mueve la pieza de etapa conforme avanza.", "Cuando esté lista, pide su aprobación en Aprobaciones."] },
  { key: "calendar", title: "Calendario Editorial", what: "Qué se publica, dónde y cuándo.", how: ["Crea una entrada (idea o pieza) con fecha y red.", "Solo se puede PROGRAMAR una pieza con aprobación vigente.", "FOCUS OS todavía no publica solo: «Publicado» se marca a mano cuando alguien publica."] },
  { key: "approvals", title: "Aprobaciones", what: "Revisión y visto bueno de piezas antes de publicarlas.", how: ["Abre la solicitud, revisa el contenido y aprueba o rechaza con comentario.", "Si la pieza cambia después de aprobarse, la aprobación se invalida y hay que pedirla otra vez."] },
  { key: "reports", title: "Reportes", what: "Resumen mensual por cliente: contratado vs entregado, datos validados y actividad.", how: ["Elige cliente y mes.", "Descarga o imprime el reporte."] },
  { key: "library", title: "Biblioteca Digital", what: "Archivos y materiales de los clientes en un solo lugar.", how: ["Sube el archivo y asígnalo a un cliente.", "No subas contraseñas ni documentos fiscales."] },
  { key: "integrations", title: "Integraciones", what: "Cuentas de redes sociales de cada cliente.", how: ["Cada cliente puede tener una o muchas redes y cuentas.", "Lo que propone la IA queda pendiente hasta que lo confirmas."] },
  { key: "automations", title: "Automatizaciones", what: "Reglas del tipo «cuando pase X, avísame o crea Y».", how: ["Crea una regla, elige el evento y la acción.", "Hay un tope de 50 ejecuciones por hora para evitar excesos."] },
  { key: "users", title: "Usuarios y Permisos", what: "Quién entra a FOCUS OS y qué puede hacer. Solo para el equipo FOCUS: los clientes no tienen acceso.", how: ["Crea el usuario y elige su rol.", "Pide activar la verificación en dos pasos a quien tenga permisos de administrador."] },
  { key: "import", title: "Importar datos", what: "Sube datos de clientes desde una hoja de cálculo.", how: ["Descarga la hoja, llénala (solo la columna «Valor») y súbela en CSV.", "Antes de aplicar verás un resumen de lo que va a cambiar.", "Lo sensible queda pendiente de aprobación."] },
  { key: "settings", title: "Configuración", what: "Tu cuenta y tu seguridad.", how: ["Activa la verificación en dos pasos y guarda tus códigos de recuperación.", "Cambia tu contraseña aquí."] },
];
