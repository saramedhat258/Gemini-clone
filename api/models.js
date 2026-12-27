export default async function handler(req, res) {
  if (req.method !== "GET") {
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
    res.end(JSON.stringify({ error: "Server API key is not configured." }));
    return;
  }

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(serverKey)}`
    );
    const data = await response.json();
    if (!response.ok) {
      res.statusCode = response.status;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: data?.error?.message || "Failed to fetch models" }));
      return;
    }

    const models = (data.models || [])
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent") &&
          m.name?.includes("gemini")
      )
      .map((m) => ({
        id: m.name.replace(/^models\//, ""),
        label: m.displayName || m.name.replace(/^models\//, ""),
        desc: m.description ? m.description.slice(0, 70) : "Available on your key",
      }));

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ models }));
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: err?.message || "Failed to fetch models" }));
  }
}
