import { test } from "node:test";
import assert from "node:assert/strict";
import {
  _resetCallIdCounterForTests,
  fromGeminiResponse,
  toGeminiContents,
  toGeminiTools,
} from "../src/providers/google/convert";
import { ModelMessage, ToolDefinition } from "../src/providers/ModelProvider";

test("toGeminiContents converts simple string messages, mapping assistant->model", () => {
  const messages: ModelMessage[] = [
    { role: "user", content: "hello" },
    { role: "assistant", content: "hi there" },
  ];
  const result = toGeminiContents(messages);
  assert.deepEqual(result, [
    { role: "user", parts: [{ text: "hello" }] },
    { role: "model", parts: [{ text: "hi there" }] },
  ]);
});

test("toGeminiContents converts a tool_use block into a functionCall part", () => {
  const messages: ModelMessage[] = [
    {
      role: "assistant",
      content: [{ type: "tool_use", id: "call_1", name: "read_file", input: { path: "a.txt" } }],
    },
  ];
  const result = toGeminiContents(messages);
  assert.deepEqual(result, [
    { role: "model", parts: [{ functionCall: { name: "read_file", args: { path: "a.txt" } } }] },
  ]);
});

test("toGeminiContents resolves tool_result name via earlier tool_use id, success case", () => {
  const messages: ModelMessage[] = [
    {
      role: "assistant",
      content: [{ type: "tool_use", id: "call_1", name: "read_file", input: { path: "a.txt" } }],
    },
    {
      role: "user",
      content: [{ type: "tool_result", tool_use_id: "call_1", content: "file contents" }],
    },
  ];
  const result = toGeminiContents(messages);
  assert.deepEqual(result[1], {
    role: "user",
    parts: [{ functionResponse: { name: "read_file", response: { output: "file contents" } } }],
  });
});

test("toGeminiContents resolves tool_result name via earlier tool_use id, error case", () => {
  const messages: ModelMessage[] = [
    {
      role: "assistant",
      content: [{ type: "tool_use", id: "call_1", name: "run_terminal", input: { command: "false" } }],
    },
    {
      role: "user",
      content: [{ type: "tool_result", tool_use_id: "call_1", content: "exit code 1", is_error: true }],
    },
  ];
  const result = toGeminiContents(messages);
  assert.deepEqual(result[1], {
    role: "user",
    parts: [{ functionResponse: { name: "run_terminal", response: { error: "exit code 1" } } }],
  });
});

test("toGeminiContents falls back to 'unknown_function' when no matching tool_use id exists", () => {
  const messages: ModelMessage[] = [
    {
      role: "user",
      content: [{ type: "tool_result", tool_use_id: "missing", content: "orphaned result" }],
    },
  ];
  const result = toGeminiContents(messages);
  assert.deepEqual(result, [
    {
      role: "user",
      parts: [{ functionResponse: { name: "unknown_function", response: { output: "orphaned result" } } }],
    },
  ]);
});

test("toGeminiTools wraps tool definitions in a single functionDeclarations block", () => {
  const tools: ToolDefinition[] = [
    { name: "read_file", description: "Read a file", input_schema: { type: "object", properties: {} } },
    { name: "write_file", description: "Write a file", input_schema: { type: "object", properties: {} } },
  ];
  const result = toGeminiTools(tools);
  assert.deepEqual(result, [
    {
      functionDeclarations: [
        { name: "read_file", description: "Read a file", parameters: { type: "object", properties: {} } },
        { name: "write_file", description: "Write a file", parameters: { type: "object", properties: {} } },
      ],
    },
  ]);
});

test("toGeminiTools returns undefined for no tools", () => {
  assert.equal(toGeminiTools(undefined), undefined);
  assert.equal(toGeminiTools([]), undefined);
});

test("fromGeminiResponse parses a plain text response", () => {
  const response = fromGeminiResponse({
    candidates: [{ content: { role: "model", parts: [{ text: "hello back" }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
  });
  assert.deepEqual(response.content, [{ type: "text", text: "hello back" }]);
  assert.equal(response.stopReason, "STOP");
  assert.deepEqual(response.usage, { inputTokens: 10, outputTokens: 5 });
});

test("fromGeminiResponse parses a functionCall part into a tool_use block with a synthetic id, forcing stopReason tool_use", () => {
  _resetCallIdCounterForTests();
  const response = fromGeminiResponse({
    candidates: [
      {
        content: { role: "model", parts: [{ functionCall: { name: "read_file", args: { path: "a.txt" } } }] },
        finishReason: "STOP",
      },
    ],
  });
  assert.equal(response.content.length, 1);
  const block = response.content[0];
  assert.equal(block.type, "tool_use");
  if (block.type === "tool_use") {
    assert.equal(block.name, "read_file");
    assert.deepEqual(block.input, { path: "a.txt" });
    assert.ok(block.id.startsWith("gemini_call_"));
  }
  assert.equal(response.stopReason, "tool_use");
});

test("fromGeminiResponse assigns distinct synthetic ids across multiple function calls", () => {
  _resetCallIdCounterForTests();
  const response = fromGeminiResponse({
    candidates: [
      {
        content: {
          parts: [
            { functionCall: { name: "read_file", args: { path: "a.txt" } } },
            { functionCall: { name: "read_file", args: { path: "b.txt" } } },
          ],
        },
      },
    ],
  });
  const ids = response.content.map((b) => (b.type === "tool_use" ? b.id : null));
  assert.equal(new Set(ids).size, 2);
});

test("fromGeminiResponse handles an empty/missing candidate gracefully", () => {
  const response = fromGeminiResponse({});
  assert.deepEqual(response.content, []);
  assert.equal(response.stopReason, "unknown");
  assert.equal(response.usage, undefined);
});

test("fromGeminiResponse keeps thoughtSignature on a functionCall part (camelCase)", () => {
  const response = fromGeminiResponse({
    candidates: [
      {
        content: {
          parts: [{ functionCall: { name: "read_file", args: { path: "a.txt" } }, thoughtSignature: "SIG_A" }],
        },
      },
    ],
  });
  const block = response.content[0];
  assert.equal(block.type, "tool_use");
  if (block.type === "tool_use") assert.equal(block.thoughtSignature, "SIG_A");
});

test("fromGeminiResponse also accepts the snake_case spelling thought_signature", () => {
  const response = fromGeminiResponse({
    candidates: [{ content: { parts: [{ text: "done", thought_signature: "SIG_T" }] } }],
  });
  const block = response.content[0];
  assert.equal(block.type, "text");
  if (block.type === "text") assert.equal(block.thoughtSignature, "SIG_T");
});

test("fromGeminiResponse does not add a thoughtSignature key when the API sent none", () => {
  const response = fromGeminiResponse({
    candidates: [{ content: { parts: [{ text: "plain" }] } }],
  });
  assert.deepEqual(response.content, [{ type: "text", text: "plain" }]);
});

test("toGeminiContents writes thoughtSignature back unchanged on the same functionCall part", () => {
  const messages: ModelMessage[] = [
    {
      role: "assistant",
      content: [
        { type: "tool_use", id: "c1", name: "read_file", input: { path: "a.txt" }, thoughtSignature: "SIG_A" },
        { type: "tool_use", id: "c2", name: "read_file", input: { path: "b.txt" } },
      ],
    },
  ];
  const [msg] = toGeminiContents(messages);
  // Only the first parallel call carries a signature; the second must not get one invented.
  assert.deepEqual(msg.parts, [
    { functionCall: { name: "read_file", args: { path: "a.txt" } }, thoughtSignature: "SIG_A" },
    { functionCall: { name: "read_file", args: { path: "b.txt" } } },
  ]);
});

test("full round trip: signature from a Gemini response survives into the next request's history", () => {
  _resetCallIdCounterForTests();
  const modelTurn = fromGeminiResponse({
    candidates: [
      {
        content: {
          parts: [{ functionCall: { name: "read_file", args: { path: "hello.txt" } }, thoughtSignature: "SIG_ROUND" }],
        },
      },
    ],
  });
  const toolUse = modelTurn.content[0];
  assert.equal(toolUse.type, "tool_use");
  const id = toolUse.type === "tool_use" ? toolUse.id : "";

  const history: ModelMessage[] = [
    { role: "user", content: "Read hello.txt" },
    { role: "assistant", content: modelTurn.content },
    { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: "hi" }] },
  ];
  const contents = toGeminiContents(history);
  assert.equal(contents[1].role, "model");
  assert.equal(contents[1].parts[0].thoughtSignature, "SIG_ROUND");
  assert.deepEqual(contents[2].parts[0].functionResponse, { name: "read_file", response: { output: "hi" } });
});
