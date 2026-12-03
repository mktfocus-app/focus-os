import Anthropic from "@anthropic-ai/sdk";

/** Se lanza cuando no hay credenciales: el sistema NO simula respuestas de IA. */
export class AiNotConfiguredError extends Error {
  constructor() {
    super("Integración de IA pendiente de configuración: define ANTHROPIC_API_KEY en el servidor.");
    this.name = "AiNotConfiguredError";
  }
}

export type LlmBlock = { type: string; [k: string]: unknown };
export type LlmMessage = { role: "user" | "assistant"; content: string | LlmBlock[] };
export type LlmFnTool = { name: string; description: string; input_schema: Record<string, unknown> };
/** Herramienta que ejecuta el propio proveedor (p. ej. búsqueda web). El modelo la usa sin pasar por nuestras herramientas. */
export type LlmServerTool = { type: string; name: string; [k: string]: unknown };
export type LlmTool = LlmFnTool | LlmServerTool;
export type LlmRequest = {
  model: string; system: string; messages: LlmMessage[]; tools?: LlmTool[]; maxTokens: number; signal?: AbortSignal;
};
export type LlmResponse = {
  content: LlmBlock[]; stopReason: string | null; model: string; inputTokens: number; outputTokens: number;
};
/** Frontera con el proveedor. Las pruebas inyectan una implementación guionizada; producción usa el SDK oficial. */
export interface LlmClient {
  complete(req: LlmRequest): Promise<LlmResponse>;
}

export const MODELS = {
  agent: () => process.env.AI_MODEL || "claude-opus-5-5",
  router: () => process.env.AI_ROUTER_MODEL || "claude-haiku-5-5",
};

export function isAiConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

export function createAnthropicClient(): LlmClient {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new AiNotConfiguredError();
  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 120_000 });
  // Si un modelo rechaza por políticas de seguridad, la API reintenta en el modelo de respaldo (opt-out: AI_REFUSAL_FALLBACK=0).
  const fallback = process.env.AI_REFUSAL_FALLBACK !== "0";
  return {
    async complete(req) {
      const params = {
        model: req.model,
        max_tokens: req.maxTokens,
        system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
        messages: req.messages,
        ...(req.tools?.length ? { tools: req.tools, tool_choice: { type: "auto" } } : {}),
      };
      const useFallback = fallback && /opus-5|fable|sonnet-5-5/.test(req.model);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const res: any = useFallback
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ? await client.beta.messages.create({ ...(params as any), betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } as any, { signal: req.signal })
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        : await client.messages.create(params as any, { signal: req.signal });
      return {
        content: res.content as LlmBlock[], stopReason: res.stop_reason ?? null, model: res.model ?? req.model,
        inputTokens: (res.usage?.input_tokens ?? 0) + (res.usage?.cache_read_input_tokens ?? 0) + (res.usage?.cache_creation_input_tokens ?? 0),
        outputTokens: res.usage?.output_tokens ?? 0,
      };
    },
  };
}
