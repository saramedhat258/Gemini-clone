import { GoogleGenAI } from "@google/genai";

const FALLBACK_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-flash-latest",
  "gemini-3.5-flash-lite",
];

function isRetryableModelError(err) {
  const msg = (err?.message || String(err || "")).toLowerCase();
  return (
    msg.includes("503") ||
    msg.includes("unavailable") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("404") ||
    msg.includes("not found") ||
    (msg.includes("429") && msg.includes("limit: 0"))
  );
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === "object") {
      resolve(req.body);
      return;
    }
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 15 * 1024 * 1024) {
        reject(new Error("Request payload too large"));
      }
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  const serverKey = (
    process.env.GEMINI_API_KEY ||
    process.env.VITE_GEMINI_API ||
    ""
  ).trim();

  if (!serverKey) {
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        code: "MISSING_SERVER_KEY",
        error:
          "Server API key is not configured. Add your own Gemini API key in Settings.",
      })
    );
    return;
  }

  try {
    const body = await readJsonBody(req);
    const {
      prompt = "",
      history = [],
      model = FALLBACK_MODELS[0],
      attachments = [],
    } = body;

    const messageParts = [];
    if (Array.isArray(attachments)) {
      for (const att of attachments) {
        if (att?.data && att?.mimeType) {
          messageParts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.data,
            },
          });
        }
      }
    }

    const cleanPrompt = String(prompt || "").trim();
    if (cleanPrompt) {
      messageParts.push({ text: cleanPrompt });
    } else if (messageParts.length === 0) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Prompt or attachment is required" }));
      return;
    }

    const ai = new GoogleGenAI({ apiKey: serverKey });
    const candidates = [model, ...FALLBACK_MODELS.filter((m) => m !== model)];

    let lastError = null;
    for (let i = 0; i < candidates.length; i++) {
      const candidateModel = candidates[i];
      let hasStreamed = false;
      try {
        const chat = ai.chats.create({
          model: candidateModel,
          config: {
            temperature: 0.8,
            topP: 0.95,
            maxOutputTokens: 8192,
          },
          history: Array.isArray(history) ? history : [],
        });

        const stream = await chat.sendMessageStream({
          message: messageParts,
        });

        for await (const chunk of stream) {
          const text = chunk?.text || "";
          if (text) {
            if (!hasStreamed) {
              res.statusCode = 200;
              res.setHeader("Content-Type", "text/plain; charset=utf-8");
              res.setHeader("Cache-Control", "no-cache, no-transform");
              hasStreamed = true;
            }
            res.write(text);
          }
        }

        if (!hasStreamed) {
          res.statusCode = 200;
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
        }
        res.end();
        return;
      } catch (err) {
        lastError = err;
        if (hasStreamed || !isRetryableModelError(err) || i === candidates.length - 1) {
          throw err;
        }
      }
    }

    if (lastError) throw lastError;
  } catch (err) {
    const msg = err?.message || String(err || "Unknown server error");
    const lower = msg.toLowerCase();
    let status = 500;
    if (lower.includes("429") || lower.includes("quota") || lower.includes("resource_exhausted")) {
      status = 429;
    } else if (lower.includes("503") || lower.includes("unavailable") || lower.includes("high demand")) {
      status = 503;
    } else if (lower.includes("401") || lower.includes("403") || lower.includes("api key")) {
      status = 401;
    } else if (lower.includes("404") || lower.includes("not found")) {
      status = 404;
    }

    if (!res.headersSent) {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: msg }));
    } else {
      res.end();
    }
  }
}
