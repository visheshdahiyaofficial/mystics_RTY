import { reasoningParams, resolveGroqModel } from './groqModels';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmProvider {
  name: string;
  /** Model actually used (resolved on first call for Groq). */
  model?: string;
  complete(messages: ChatMessage[], opts?: { temperature?: number; json?: boolean }): Promise<string>;
}

/** OpenAI-compatible chat endpoint (Groq, Ollama, …). */
class OpenAICompatible implements LlmProvider {
  constructor(
    public name: string,
    private baseUrl: string,
    public model: string,
    private apiKey?: string,
    private timeoutMs = 8000,
    private resolve?: () => Promise<string>,
  ) {}

  private resolved = false;
  async ensureModel() {
    if (this.resolve && !this.resolved) {
      this.model = await this.resolve();
      this.resolved = true;
    }
    return this.model;
  }

  async complete(messages: ChatMessage[], opts: { temperature?: number; json?: boolean } = {}) {
    await this.ensureModel();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          temperature: opts.temperature ?? 0.8,
          max_tokens: 600,
          ...reasoningParams(this.model),
          ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
        }),
      });
      if (!res.ok) throw new Error(`${this.name} ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      return data.choices?.[0]?.message?.content ?? '';
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Free, deterministic, offline. Returns a line from the reaction templates the
 * prompt includes. Used in tests, the simulator and when no key is set.
 */
export class MockProvider implements LlmProvider {
  name = 'mock';
  async complete(messages: ChatMessage[]) {
    const user = messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n');
    const examples = [...user.matchAll(/^- EXAMPLE: (.+)$/gm)].map((m) => m[1]);
    let h = 0;
    for (const c of user) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const line = examples.length ? examples[h % examples.length] : '...';
    return JSON.stringify({ line });
  }
}

export function getLlm(): LlmProvider {
  const provider = (process.env.LLM_PROVIDER ?? 'auto').toLowerCase();
  if (provider === 'mock') return new MockProvider();
  if (provider === 'ollama') {
    return new OpenAICompatible(
      'ollama',
      `${process.env.OLLAMA_URL ?? 'http://localhost:11434'}/v1`,
      process.env.OLLAMA_MODEL ?? 'llama3.2',
      undefined,
      20000,
    );
  }
  const key = process.env.GROQ_API_KEY;
  if (key && (provider === 'groq' || provider === 'auto')) {
    const preferred = process.env.GROQ_MODEL || undefined;
    return new OpenAICompatible(
      'groq',
      'https://api.groq.com/openai/v1',
      preferred ?? 'auto',
      key,
      8000,
      () => resolveGroqModel(key, preferred, 'small'),
    );
  }
  return new MockProvider();
}
