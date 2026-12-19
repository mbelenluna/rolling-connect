/**
 * Thin Claude client used for scenario generation and grading.
 * Uses forced tool-calling so responses are always schema-shaped JSON.
 */
const API_URL = 'https://api.anthropic.com/v1/messages';

export function aiConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY?.trim();
}

export function aiModel(): string {
  return process.env.ASSESSMENT_AI_MODEL?.trim() || 'claude-haiku-5-5';
}

export async function claudeJson<T>(opts: {
  system: string;
  user: string;
  toolName: string;
  toolDescription: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
}): Promise<T> {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) throw new Error('ANTHROPIC_API_KEY is not configured');

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(API_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: aiModel(),
          max_tokens: opts.maxTokens ?? 8000,
          system: opts.system,
          tools: [{ name: opts.toolName, description: opts.toolDescription, input_schema: opts.schema }],
          tool_choice: { type: 'tool', name: opts.toolName },
          messages: [{ role: 'user', content: opts.user }],
        }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        if (res.status === 429 || res.status >= 500) throw new Error(`Anthropic ${res.status}: ${text.slice(0, 200)}`);
        throw Object.assign(new Error(`Anthropic ${res.status}: ${text.slice(0, 400)}`), { fatal: true });
      }
      const data = (await res.json()) as { content?: { type: string; input?: unknown }[] };
      const block = data.content?.find((b) => b.type === 'tool_use');
      if (!block?.input) throw new Error('Model returned no structured output');
      return block.input as T;
    } catch (e) {
      lastError = e;
      if ((e as { fatal?: boolean }).fatal) break;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('AI request failed');
}
