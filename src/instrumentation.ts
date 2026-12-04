/** Se ejecuta una vez al arrancar el servidor. Apaga el reloj de automatizaciones con AUTOMATIONS_SCHEDULER=0. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.AUTOMATIONS_SCHEDULER === "0" || process.env.NODE_ENV !== "production") return;
  const { startScheduler } = await import("./server/automations/scheduler");
  startScheduler();
}
