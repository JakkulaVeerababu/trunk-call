import { sarvamPost } from "./http.ts";

export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}
export type Message =
  | { role: "system" | "user"; content: string | ContentPart[] }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface Tool {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface ChatRequest {
  model: "sarvam-105b" | "sarvam-105b-conversations" | "glm5.3-flash" | "gemma4";
  messages: Message[];
  tools?: Tool[];
  toolChoice?: "auto" | "required" | "none";
  temperature?: number;
  maxTokens?: number;
  reasoning?: "none" | "low" | "medium" | "high";
  /** Same value for every turn of one conversation, so the prompt cache is reused. */
  session?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  retries?: number;
}

export interface ChatReply {
  text: string;
  calls: { id: string; name: string; args: Record<string, unknown> }[];
  raw: Extract<Message, { role: "assistant" }>;
}

export async function chat(request: ChatRequest): Promise<ChatReply> {
  const response = await sarvamPost<{ choices: { message: { content: string | null; tool_calls?: ToolCall[] } }[] }>(
    "/v2/chat/completions",
    {
      model: request.model,
      messages: request.messages,
      ...(request.tools
        ? { tools: request.tools, tool_choice: request.toolChoice ?? "auto", parallel_tool_calls: false }
        : {}),
      temperature: request.temperature ?? 0.2,
      max_tokens: request.maxTokens ?? 2048,
      ...(request.reasoning ? { reasoning_effort: request.reasoning } : {}),
    },
    {
      signal: request.signal,
      timeoutMs: request.timeoutMs ?? 45_000,
      retries: request.retries ?? 3,
      headers: request.session ? { "x-session-affinity": request.session } : {},
    },
  );
  request.signal?.throwIfAborted();
  const message = response.choices[0]?.message;
  if (!message) throw new Error("The model returned no choices");
  const calls = (message.tool_calls ?? []).map((call) => ({
    id: call.id,
    name: call.function.name,
    args: parseArgs(call.function.arguments),
  }));
  return {
    text: (message.content ?? "").trim(),
    calls,
    raw: {
      role: "assistant",
      content: message.content,
      ...(message.tool_calls?.length ? { tool_calls: message.tool_calls } : {}),
    },
  };
}

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(raw || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
