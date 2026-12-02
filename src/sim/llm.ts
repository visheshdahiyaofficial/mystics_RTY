// Minimal server-side client for an OpenAI-compatible chat API (Groq free tier by default).
// Never import this from client components: it reads the API key from the environment.
import { reasoningParams, resolveGroqModel } from '../core/groqModels';
export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }

export function llmConfigured() {
  return Boolean(process.env.GROQ_API_KEY);
}

export async function chatJson(messages: ChatMessage[], opts: { temperature?: number; maxTokens?: number } = {}): Promise<string> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error('AI unavailable: GROQ_API_KEY is not set');
  const base = process.env.GROQ_BASE_URL ?? 'https://api.groq.com/openai/v1';
  // Game specs need a bigger model than NPC lines (GROQ_MODEL is tuned for short lines).
  const model = await resolveGroqModel(key, process.env.GAMESPEC_MODEL ?? 'llama-3.3-70b-versatile', 'large');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model, messages, temperature: opts.temperature ?? 0.7, max_tokens: opts.maxTokens ?? 3000, ...reasoningParams(model),
      response_format: { type: 'json_object' },
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`model API returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('model returned no content');
  return content;
}
