/**
 * Server-only Gemini client. Tries each model once, in order, and moves on when a model
 * is over quota, unavailable, or returns unusable JSON. It never retries the same model.
 */
const DEFAULT_MODELS = ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite"];

export function geminiModels(): string[] {
  const raw = process.env.GEMINI_MODELS?.split(",").map((m) => m.trim()).filter(Boolean);
  return raw && raw.length > 0 ? raw : DEFAULT_MODELS;
}

export class AiError extends Error {}

type Part = { inline_data: { mime_type: string; data: string } } | { text: string };

export async function generateJsonWithFallback(parts: Part[], responseSchema: object): Promise<{ model: string; json: unknown }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiError("AI scanning is not configured on the server.");

  for (const model of geminiModels()) {
    let res: Response;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: "application/json", responseSchema, temperature: 0 },
        }),
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      continue;
    }

    if (res.status === 429 || res.status === 404 || res.status === 503 || res.status >= 500) continue;
    if (!res.ok) throw new AiError("The AI service rejected this request. Try a clearer image or a smaller file.");

    const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    try {
      return { model, json: JSON.parse(text) };
    } catch {
      continue;
    }
  }

  throw new AiError("The AI models are busy or over their free quota right now. Try again later, or add blocks manually.");
}
