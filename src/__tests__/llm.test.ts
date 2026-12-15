import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../_core/env.js", () => ({
  ENV: { forgeApiKey: "test-api-key", forgeApiUrl: "" },
}));

import { invokeLLM, listLLMModels } from "../_core/llm.js";
import { modelForAgent } from "../lib/llmModels.js";

beforeEach(() => {
  vi.clearAllMocks();
  // llmProviders reads process.env (not ENV mock)
  process.env.BUILT_IN_FORGE_API_KEY = "test-api-key";
  process.env.BUILT_IN_FORGE_API_URL = "https://forge.manus.im/v1";
  delete process.env.GROQ_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.CEREBRAS_API_KEY;
  delete process.env.MISTRAL_API_KEY;
  delete process.env.OPENAI_API_KEY;
});

describe("LLM invokeLLM", () => {
  it("should throw when API key is missing", async () => {
    expect(invokeLLM).toBeDefined();
  });

  it("should normalize message content and return result", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "test-id",
        created: Date.now(),
        model: "test-model",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: "Hello" },
            finish_reason: "stop",
          },
        ],
      }),
    });

    const result = await invokeLLM({
      messages: [{ role: "user", content: "hi" }],
    });
    expect(result.choices[0].message.content).toBe("Hello");
  });

  it("blocks direct production provider dispatch before network access", async () => {
    const previousEnvironment = process.env.NODE_ENV;
    const fetchMock = vi.fn();
    global.fetch = fetchMock;
    process.env.NODE_ENV = "production";

    try {
      await expect(
        invokeLLM({ messages: [{ role: "user", content: "paid build" }] }),
      ).rejects.toThrow(/reviewed price|spending ceiling|project-scoped/);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      process.env.NODE_ENV = previousEnvironment;
    }
  });

  it("converts Bolt-compatible required JSON into a native tool call", async () => {
    const tool = {
      type: "function" as const,
      function: {
        name: "project_write_file",
        parameters: { type: "object" },
      },
    };
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "bolt-recovery",
        created: 1,
        model: "test-model",
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content:
                '{"name":"project_write_file","parameters":{"path":"src/App.tsx"}}',
            },
            finish_reason: "stop",
          },
        ],
      }),
    });
    const result = await invokeLLM({
      messages: [{ role: "user", content: "Write the source" }],
      tools: [tool],
      toolChoice: "required",
    });
    expect(result.choices[0].finish_reason).toBe("tool_calls");
    expect(result.choices[0].message.content).toBe("");
    expect(result.choices[0].message.tool_calls?.[0]).toMatchObject({
      type: "function",
      function: {
        name: "project_write_file",
        arguments: '{"path":"src/App.tsx"}',
      },
    });
    expect(vi.mocked(global.fetch)).toHaveBeenCalledTimes(1);
  });

  it("does not fabricate native calls for automatically selected tools", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "unforced",
        model: "test-model",
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content: '{"name":"project_write_file","parameters":{}}',
            },
            finish_reason: "stop",
          },
        ],
      }),
    });
    const result = await invokeLLM({
      messages: [{ role: "user", content: "Explain" }],
      tools: [{ type: "function", function: { name: "project_write_file" } }],
      toolChoice: "auto",
    });
    expect(result.choices[0].message.tool_calls).toBeUndefined();
  });

  it("should handle array content parts", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "test-id",
        created: Date.now(),
        model: "test-model",
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content: [{ type: "text", text: "Hi" }],
            },
            finish_reason: "stop",
          },
        ],
      }),
    });

    const result = await invokeLLM({
      messages: [
        {
          role: "user",
          content: [{ type: "text", text: "hello" }],
        },
      ],
    });
    expect(result.id).toBe("test-id");
  });

  it("should throw on non-ok response", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      statusText: "Too Many Requests",
      headers: { get: () => null },
      text: async () => "rate limited",
      body: null,
    });

    await expect(
      invokeLLM({ messages: [{ role: "user", content: "hi" }] }),
    ).rejects.toThrow(/forge HTTP 429/);
  }, 20_000);

  it("does not repeat permanent failures or retry before a long cooldown", async () => {
    for (const [status, retryAfter] of [
      [401, null],
      [429, "60"],
    ] as const) {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: false,
        status,
        statusText: "Rejected",
        headers: { get: () => retryAfter },
        text: async () => "provider unavailable",
        body: null,
      });
      global.fetch = fetchMock;
      await expect(
        invokeLLM({ messages: [{ role: "user", content: "hi" }] }),
      ).rejects.toThrow();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  });

  it("uses the existing Gemini key for one free-model fallback on quota exhaustion", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    delete process.env.BUILT_IN_FORGE_API_KEY;
    const exhausted = {
      error: {
        details: [
          {
            violations: [
              { quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" },
            ],
          },
        ],
      },
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(exhausted), { status: 429 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "fallback",
            model: "gemini-3.1-flash-lite",
            choices: [{ message: { content: "built" } }],
          }),
          { status: 200 },
        ),
      );
    global.fetch = fetchMock;
    const result = await invokeLLM({
      messages: [{ role: "user", content: "build" }],
    });
    expect(result.id).toBe("fallback");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).model).toBe(
      "gemini-3.1-flash-lite",
    );
    expect(fetchMock.mock.calls[1][1].headers.authorization).toBe(
      "Bearer test-gemini-key",
    );
  });

  it("bounds free-model switching when every Gemini quota is exhausted", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    delete process.env.BUILT_IN_FORGE_API_KEY;
    const exhausted = {
      error: { details: [{ violations: [{ quotaId: "RequestsPerDay" }] }] },
    };
    const fetchMock = vi
      .fn()
      .mockImplementation(
        async () => new Response(JSON.stringify(exhausted), { status: 429 }),
      );
    global.fetch = fetchMock;
    await expect(
      invokeLLM({ messages: [{ role: "user", content: "build" }] }),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const models = fetchMock.mock.calls.map(
      (call) => JSON.parse(call[1].body).model,
    );
    expect(models.slice(1)).toEqual([
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash-lite",
    ]);
    expect(new Set(models).size).toBe(3);
    for (const call of fetchMock.mock.calls) {
      expect(call[1].headers.authorization).toBe("Bearer test-gemini-key");
    }
  });

  it("switches internal model selections while keeping explicit selections binding", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    delete process.env.BUILT_IN_FORGE_API_KEY;
    const exhausted = [
      { error: { details: [{ violations: [{ quotaId: "RequestsPerDay" }] }] } },
    ];
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        async () => new Response(JSON.stringify(exhausted), { status: 429 }),
      )
      .mockImplementationOnce(
        async () =>
          new Response(
            JSON.stringify({
              id: "repair",
              choices: [{ message: { content: "fixed" } }],
            }),
            { status: 200 },
          ),
      );
    global.fetch = fetchMock;
    const result = await invokeLLM({
      messages: [{ role: "user", content: "repair" }],
      model: "gemini-3-flash-preview",
      allowModelFallback: true,
    });
    expect(result.id).toBe("repair");
    expect(
      fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).model),
    ).toEqual(["gemini-3-flash-preview", "gemini-3.1-flash-lite"]);
    fetchMock
      .mockReset()
      .mockImplementation(
        async () => new Response(JSON.stringify(exhausted), { status: 429 }),
      );
    await expect(
      invokeLLM({
        messages: [{ role: "user", content: "repair" }],
        model: "gemini-3-flash-preview",
      }),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockClear();
    await expect(
      invokeLLM({
        messages: [{ role: "user", content: "repair" }],
        model: "gemini-3.1-flash-lite",
        allowModelFallback: true,
      }),
    ).rejects.toThrow();
    expect(
      fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).model),
    ).toEqual(["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]);
  });

  it.each([408, 500, 503])(
    "switches free Gemini models after transient status %i without ignoring caller binding",
    async (status) => {
      process.env.GEMINI_API_KEY = "test-gemini-key";
      delete process.env.BUILT_IN_FORGE_API_KEY;
      const unavailable = () =>
        new Response(
          JSON.stringify([{ error: { message: "Model unavailable" } }]),
          {
            status,
            headers: { "retry-after": "31" },
          },
        );
      const fetchMock = vi
        .fn()
        .mockImplementationOnce(async () => unavailable())
        .mockImplementationOnce(
          async () =>
            new Response(
              JSON.stringify({
                id: "free-repair",
                choices: [{ message: { content: "fixed" } }],
              }),
              { status: 200 },
            ),
        );
      global.fetch = fetchMock;
      const result = await invokeLLM({
        messages: [{ role: "user", content: "repair" }],
        model: "gemini-3-flash-preview",
        allowModelFallback: true,
      });
      expect(result.id).toBe("free-repair");
      expect(
        fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).model),
      ).toEqual(["gemini-3-flash-preview", "gemini-3.1-flash-lite"]);
      expect(fetchMock.mock.calls[1][1].headers.authorization).toBe(
        "Bearer test-gemini-key",
      );
      fetchMock.mockReset().mockImplementation(async () => unavailable());
      await expect(
        invokeLLM({
          messages: [{ role: "user", content: "repair" }],
          model: "gemini-3-flash-preview",
        }),
      ).rejects.toThrow();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      fetchMock.mockClear();
      await expect(
        invokeLLM({
          messages: [{ role: "user", content: "repair" }],
          model: "gemini-3-flash-preview",
          allowModelFallback: true,
        }),
      ).rejects.toThrow();
      expect(
        fetchMock.mock.calls.map((call) => JSON.parse(call[1].body).model),
      ).toEqual([
        "gemini-3-flash-preview",
        "gemini-3.1-flash-lite",
        "gemini-3.5-flash-lite",
      ]);
    },
  );

  it("uses the selected provider default when an agent has no operator model override", async () => {
    vi.stubEnv("LLM_MODEL_CODER", undefined);
    vi.stubEnv("LLM_MODEL_DEFAULT", undefined);
    process.env.GROQ_API_KEY = "fixture-groq";
    const fetchMock = vi.fn(async (_url, init) =>
      Response.json({
        model: JSON.parse(init.body).model,
        choices: [{ message: { content: "done" } }],
      }),
    );
    global.fetch = fetchMock;
    const result = await invokeLLM({
      model: modelForAgent("coder"),
      messages: [],
    });
    expect(result).toMatchObject({
      providerId: "groq",
      model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
    });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("uses a fallback provider's own default only for portable model selections", async () => {
    process.env.GROQ_API_KEY = "primary-key";
    const calls: Array<{ url: string; model: string; authorization: string }> =
      [];
    global.fetch = vi.fn(async (url, init) => {
      calls.push({
        url: String(url),
        model: JSON.parse(init.body).model,
        authorization: init.headers.authorization,
      });
      return calls.length === 1
        ? new Response("primary-key", { status: 401 })
        : Response.json({
            model: calls[1].model,
            choices: [{ message: { content: "ok" } }],
          });
    });
    const input = {
      model: "groq-specific",
      messages: [{ role: "user" as const, content: "Build" }],
    };
    const result = await invokeLLM({ ...input, allowModelFallback: true });
    expect(calls).toEqual([
      {
        url: "https://api.groq.com/openai/v1/chat/completions",
        model: "groq-specific",
        authorization: "Bearer primary-key",
      },
      {
        url: "https://forge.manus.im/v1/chat/completions",
        model: "gpt-4o-mini",
        authorization: "Bearer test-api-key",
      },
    ]);
    expect(result.providerId).toBe("forge");
    calls.length = 0;
    await invokeLLM(input);
    expect(calls[1].model).toBe("groq-specific");
  });

  it("returns a safe quota error when all eligible routes are exhausted", async () => {
    global.fetch = vi.fn(
      async () =>
        new Response("credential and native transcript", {
          status: 429,
          statusText: "private detail",
          headers: { "retry-after": "60" },
        }),
    );
    const error = await invokeLLM({ messages: [] }).catch(
      (failure: unknown) => failure,
    );
    expect(error).toMatchObject({
      quotaExhausted: true,
      message: "LLM invoke failed after all providers: forge HTTP 429",
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("rejects provider redirects without forwarding credentials or exposing error contents", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response("Bearer test-api-key", {
          status: 307,
          headers: { location: "https://example.com/" },
        }),
    );
    global.fetch = fetchMock;
    await expect(invokeLLM({ messages: [] })).rejects.toThrow(
      /^LLM invoke failed: forge HTTP 307$/,
    );
    await expect(listLLMModels()).rejects.toThrow(
      /^List LLM models failed: forge HTTP 307$/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const call of fetchMock.mock.calls as unknown as [
      string,
      RequestInit,
    ][]) {
      expect(call[1].redirect).toBe("manual");
      expect(call[0]).toMatch(/^https:\/\/forge\.manus\.im\//);
    }
  });

  it("should apply tool choice 'required' only when single tool present", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "test-id",
        created: Date.now(),
        model: "test-model",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: "" },
            finish_reason: "stop",
          },
        ],
      }),
    });

    await invokeLLM({
      messages: [{ role: "user", content: "call it" }],
      tools: [
        {
          type: "function",
          function: { name: "do_thing", description: "Does a thing" },
        },
      ],
      toolChoice: "required",
    });

    const body = JSON.parse((global.fetch as any).mock.calls[0][1].body);
    expect(body.tool_choice).toEqual({
      type: "function",
      function: { name: "do_thing" },
    });
  });

  it("should throw for tool choice 'required' with multiple tools", async () => {
    await expect(
      invokeLLM({
        messages: [{ role: "user", content: "call it" }],
        tools: [
          { type: "function", function: { name: "a" } },
          { type: "function", function: { name: "b" } },
        ],
        toolChoice: "required",
      }),
    ).rejects.toThrow("tool_choice 'required' needs a single tool");
  });
});

describe("LLM listLLMModels", () => {
  it("should return models list", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        object: "list",
        data: [
          { id: "gpt-4", object: "model", created: 1, owned_by: "openai" },
        ],
      }),
    });

    const result = await listLLMModels();
    expect(result.data).toHaveLength(1);
    expect(result.data[0].id).toBe("gpt-4");
  });
});
