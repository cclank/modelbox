// From the repository root, start a local mock in one terminal:
// MODELBOX_PORT=18787 MODELBOX_MODE=mock MODELBOX_CAPTURE=false npm start
// Then run: node examples/context-probe.mjs
// Synthetic requests only. No API key, file access or model call.
import assert from "node:assert/strict";

const port = Number(process.env.MODELBOX_PORT || 18787);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535, "Invalid MODELBOX_PORT");
const origin = "http://127.0.0.1:" + port;
async function request(route, body) {
  const response = await fetch(origin + route, {
    method: body ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: { "content-type": "application/json" },
    body,
  });
  if (!response.ok) throw new Error(route + " returned " + response.status);
  assert.match(response.headers.get("content-type") || "", /application\/json/,
    "Expected the local ModelBox server. Check the port.");
  return response.json();
}

const state = await request("/admin/state");
assert.equal(state.mode, "mock", "Start ModelBox in mock mode first.");
const hi = { role: "user", content: "hi" };
const instruction = { role: "system", content: "Read only the demo note." };
const tool = {
  type: "function",
  function: {
    name: "read_note",
    description: "Read a demo note.",
    parameters: { type: "object", properties: {} },
  },
};

async function measure(label, messages, tools = []) {
  const body = JSON.stringify({ model: "debug-model", messages, tools });
  const data = await request("/v1/chat/completions", body);
  const result = data.choices[0].message.content;
  const prefix = "DEBUG_CONTEXT_SUMMARY ";
  assert.ok(result.startsWith(prefix), "Expected a ModelBox mock summary.");
  const { promptChars, toolsCount } = JSON.parse(result.slice(prefix.length));
  // ModelBox counts the serialized messages here, excluding the separate tools array.
  assert.equal(promptChars, JSON.stringify(messages).length);
  assert.equal(toolsCount, tools.length);
  const bodyBytes = Buffer.byteLength(body, "utf8");
  console.log(label, { promptChars, toolsCount, bodyBytes });
  return { promptChars, bodyBytes };
}

const a = await measure("A hi", [hi]);
const b = await measure("B + system", [instruction, hi]);
const c = await measure("C + tool", [instruction, hi], [tool]);
assert.ok(b.promptChars > a.promptChars);
assert.equal(c.promptChars, b.promptChars);
assert.ok(c.bodyBytes > b.bodyBytes);
