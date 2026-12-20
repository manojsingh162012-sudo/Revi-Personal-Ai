export async function parseApiJson<T>(
  resp: Response,
  fallbackError = 'Could not reach Revi AI right now. Please try again.',
): Promise<T> {
  const raw = await resp.text();
  if (!raw.trim()) {
    if (!resp.ok) {
      throw new Error(fallbackError);
    }
    return {} as T;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    if (raw.trimStart().startsWith('<')) {
      throw new Error(
        'Revi AI backend returned an unexpected page instead of data. Please ensure the server API and GEMINI_API_KEY are configured.',
      );
    }
    throw new Error(fallbackError);
  }
}
