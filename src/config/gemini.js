import { GoogleGenAI } from "@google/genai";

export const DEFAULT_MODEL = "gemini-flash-lite-latest";

export const AVAILABLE_MODELS = [
  {
    id: "gemini-flash-lite-latest",
    label: "Gemini Flash-Lite",
    desc: "Fastest & most reliable on free tier (Text, Image & Voice)",
  },
  {
    id: "gemini-flash-latest",
    label: "Gemini Flash",
    desc: "Smarter reasoning & multimodal (Text, Image & Voice)",
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite",
    desc: "Stable pinned fallback model",
  },
];

const FALLBACK_CHAIN = AVAILABLE_MODELS.map((m) => m.id);

export const API_KEY_STORAGE_KEY = "gemini_clone_api_key";

export function getStoredApiKey() {
  try {
    return (localStorage.getItem(API_KEY_STORAGE_KEY) || "").trim();
  } catch {
    return "";
  }
}

export function hasCustomApiKey() {
  return Boolean(getStoredApiKey());
}

function isRetryableModelError(err) {
  const lower = (err?.message || String(err || "")).toLowerCase();
  return (
    lower.includes("503") ||
    lower.includes("unavailable") ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("404") ||
    lower.includes("not found") ||
    (lower.includes("429") && lower.includes("limit: 0"))
  );
}

export function parseGeminiError(error) {
  const raw = error?.message || String(error || "Unknown error");
  const lower = raw.toLowerCase();

  if (lower.includes("missing_server_key") || lower.includes("server api key is not configured")) {
    return {
      code: "MISSING_KEY",
      message:
        "The site's server API key isn't configured yet. Add your own Gemini API key in Settings to start chatting.",
    };
  }
  if (lower.includes("missing_api_key")) {
    return {
      code: "MISSING_KEY",
      message: "No Gemini API key found. Add your key in Settings to start chatting.",
    };
  }
  if (
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("invalid api key") ||
    lower.includes("401") ||
    (lower.includes("403") && lower.includes("key"))
  ) {
    return {
      code: "INVALID_KEY",
      message: "Your Gemini API key appears invalid or revoked. Please check or replace it in Settings.",
    };
  }
  if (
    lower.includes("503") ||
    lower.includes("unavailable") ||
    lower.includes("high demand") ||
    lower.includes("overloaded")
  ) {
    return {
      code: "OVERLOADED",
      message:
        "Google's servers are temporarily busy right now (high demand). Please click Retry in a few seconds.",
    };
  }
  if (
    lower.includes("429") ||
    lower.includes("quota") ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit")
  ) {
    return {
      code: "QUOTA_EXCEEDED",
      message:
        "API limit reached for the current key. Wait a minute, or add your own free Gemini API key in Settings to continue.",
    };
  }
  if (lower.includes("404") || (lower.includes("model") && lower.includes("not found"))) {
    return {
      code: "MODEL_NOT_FOUND",
      message: "The selected model isn't available right now. Please switch models in Settings.",
    };
  }
  if (lower.includes("failed to fetch") || lower.includes("networkerror") || lower.includes("network")) {
    return {
      code: "NETWORK",
      message: "Network error. Please check your internet connection and try again.",
    };
  }
  return {
    code: "UNKNOWN",
    message: raw.length > 240 ? `${raw.slice(0, 240)}...` : raw,
  };
}

function buildAttachmentsList({ image, audio }) {
  const list = [];
  if (image?.data && image?.mimeType) {
    list.push({ mimeType: image.mimeType, data: image.data });
  }
  if (audio?.data && audio?.mimeType) {
    list.push({ mimeType: audio.mimeType, data: audio.data });
  }
  return list;
}

function formatHistoryForSdk(history) {
  if (!Array.isArray(history)) return [];
  const valid = [];

  for (const msg of history) {
    if (!msg || msg.isError || msg.isLoading) continue;
    const role = msg.role === "user" ? "user" : "model";
    const parts = [];

    for (const att of buildAttachmentsList({ image: msg.image, audio: msg.audio })) {
      parts.push({ inlineData: att });
    }
    if (msg.content && msg.content.trim()) {
      parts.push({ text: msg.content });
    }

    if (parts.length > 0) {
      if (valid.length === 0 && role !== "user") continue;
      if (valid.length > 0 && valid[valid.length - 1].role === role) {
        valid[valid.length - 1].parts.push(...parts);
      } else {
        valid.push({ role, parts });
      }
    }
  }

  while (valid.length > 0 && valid[valid.length - 1].role !== "model") {
    valid.pop();
  }

  return valid;
}

async function streamViaProxy({ prompt, history, model, attachments, onChunk, signal }) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt,
      history: formatHistoryForSdk(history),
      model,
      attachments,
    }),
    signal,
  });

  if (!response.ok) {
    let errText = "";
    try {
      const json = await response.json();
      errText = json.code || json.error || `HTTP ${response.status}`;
    } catch {
      errText = `HTTP ${response.status}`;
    }
    throw new Error(errText);
  }

  if (!response.body) {
    const text = await response.text();
    if (onChunk && text) onChunk(text, text);
    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let fullText = "";

  while (true) {
    if (signal?.aborted) break;
    const { value, done } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    if (chunk) {
      fullText += chunk;
      if (onChunk) onChunk(chunk, fullText);
    }
  }

  const tail = decoder.decode();
  if (tail) {
    fullText += tail;
    if (onChunk) onChunk(tail, fullText);
  }

  return fullText;
}

async function streamDirectWithKey({
  apiKey,
  prompt,
  history,
  model,
  attachments,
  onChunk,
  signal,
}) {
  const ai = new GoogleGenAI({ apiKey });
  const candidates = [model, ...FALLBACK_CHAIN.filter((m) => m !== model)];

  const messageParts = attachments.map((att) => ({ inlineData: att }));
  if (prompt) {
    messageParts.push({ text: prompt });
  }

  for (let i = 0; i < candidates.length; i++) {
    const candidateModel = candidates[i];
    let fullText = "";
    try {
      const chat = ai.chats.create({
        model: candidateModel,
        config: {
          temperature: 0.8,
          topP: 0.95,
          maxOutputTokens: 8192,
        },
        history: formatHistoryForSdk(history),
      });

      const stream = await chat.sendMessageStream({
        message: messageParts,
      });

      for await (const chunk of stream) {
        if (signal?.aborted) break;
        const text = chunk?.text || "";
        if (text) {
          fullText += text;
          if (onChunk) onChunk(text, fullText);
        }
      }

      return fullText;
    } catch (err) {
      if (fullText || !isRetryableModelError(err) || i === candidates.length - 1) {
        throw err;
      }
    }
  }

  return "";
}

export async function streamGeminiResponse({
  prompt,
  history = [],
  model = DEFAULT_MODEL,
  image = null,
  audio = null,
  apiKey,
  onChunk,
  signal,
}) {
  const customKey = (apiKey || getStoredApiKey()).trim();
  const attachments = buildAttachmentsList({ image, audio });
  const cleanPrompt =
    (prompt || "").trim() ||
    (audio
      ? "Listen to this audio and respond naturally in the same language."
      : image
        ? "Describe this image."
        : "");

  if (customKey) {
    return streamDirectWithKey({
      apiKey: customKey,
      prompt: cleanPrompt,
      history,
      model,
      attachments,
      onChunk,
      signal,
    });
  }

  return streamViaProxy({
    prompt: cleanPrompt,
    history,
    model,
    attachments,
    onChunk,
    signal,
  });
}

export async function transcribeAudioWithGemini(audio, model = DEFAULT_MODEL, apiKey) {
  if (!audio?.data || !audio?.mimeType) {
    throw new Error("No audio to transcribe");
  }
  return streamGeminiResponse({
    prompt:
      "Transcribe this audio verbatim into text. Preserve the exact language(s) spoken (including Egyptian Arabic or mixed Arabic/English) without translating or adding commentary. Output only the transcription.",
    history: [],
    model,
    audio,
    apiKey,
  });
}

export default streamGeminiResponse;
