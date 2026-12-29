// Test-only simulated AI upstream. Non-billable: it calls no model provider.
// Deploy it as its own isolated Worker and point PENCRAFT_UPSTREAM_URL at
// <origin>/v1/chat/completions with a dummy UPSTREAM_API_KEY to exercise
// reservation/settlement accounting. Evidence from it must be labeled simulated.
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== "POST" || url.pathname !== "/v1/chat/completions") {
      return Response.json({ error: { message: "Unknown simulated endpoint" } }, { status: 404 });
    }
    if (!/^Bearer .+/.test(request.headers.get("Authorization") ?? "")) {
      return Response.json({ error: { message: "Missing bearer token" } }, { status: 401 });
    }
    const body = await request.json().catch(() => null);
    if (!body || !Array.isArray(body.messages)) {
      return Response.json({ error: { message: "Expected messages" } }, { status: 400 });
    }
    const inputTokens = Math.ceil(JSON.stringify(body.messages).length / 4);
    const outputTokens = Math.min(body.max_tokens ?? 16, 16);
    return Response.json({
      id: "simulated-" + crypto.randomUUID(),
      object: "chat.completion",
      model: body.model ?? "simulated",
      choices: [{ index: 0, message: { role: "assistant", content: "Simulated correction." }, finish_reason: "stop" }],
      usage: {
        prompt_tokens: inputTokens,
        completion_tokens: outputTokens,
        total_tokens: inputTokens + outputTokens,
      },
    });
  },
};
