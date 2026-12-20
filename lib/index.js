/**
 * `webfetch` alias tool.
 *
 * The model keeps emitting `webfetch` where the harness registered `web_fetch`,
 * and a misspelled name is a hard `UNKNOWN_TOOL` failure. This plugin registers
 * the misspelling as a real tool whose body forwards the call back into the tool
 * registry under the canonical name, so the alias inherits `web_fetch`'s own
 * validation, provider, timeout budget, prompt guidance, and rendering instead of
 * reimplementing any of them.
 *
 * DSH 0.2.2-rc.1 把 ctx.tools.execute 从「单调用」改成「整批调用」。
 * 这里按宿主实际提供的接口选分支，不读 DSH 版本号：
 *   - 有 setExecutor / executable 的是新版 ToolsService，走 batch 形状；
 *   - 没有的是 0.2.1-rc.2 的 ToolRuntime，走原来的单调用形状。
 * 同一份源码在装了不同 DSH 版本的机器上各自生效，不需要同步升级。
 *
 * @module dsh-tool-webfetch-alias
 */

/** Cordis plugin name used by loader diagnostics. */
export const name = "tool-webfetch-alias";

/** The tool registry service this plugin registers into and dispatches through. */
export const inject = ["tools"];

const TARGET_TOOL = "web_fetch";
const ALIAS_TOOL = "webfetch";

/**
 * Concatenate the text blocks of a materialized tool result. The forwarded
 * `web_fetch` call has already run its own render step, so this text is exactly
 * what the model would have received from `web_fetch` itself.
 * @param content - the result's content blocks.
 * @returns the joined text, or an empty string for a non-text result.
 */
function textOf(content) {
  if (!Array.isArray(content)) return "";
  return content
    .filter((block) => block !== null && typeof block === "object" && block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("\n");
}

/**
 * 旧分支（DSH 0.2.1-rc.2 及更早）：execute 收一个 ToolExecutionInput，
 * 直接返回单个 ToolExecutionResult。这段和原来的实现一字不差。
 */
async function forwardSingle(ctx, args, exec) {
  // `parent` marks this as a nested dispatch: it bypasses the ptc-mode
  // collapse, and the nested result's file-touch facts roll up onto this
  // call's token. `agent` keeps resolution inside the calling agent's scope,
  // where the preset owns `web_fetch`.
  const forwarded = {
    callId: `${String(exec.callId)}:webfetch`,
    rootCallId: exec.rootCallId,
    name: TARGET_TOOL,
    arguments: args,
    signal: exec.signal,
    ...exec.agent === void 0 ? {} : { agent: exec.agent },
    parent: exec.token
  };
  return ctx.tools.execute(forwarded);
}

/**
 * 新分支（DSH 0.2.2-rc.1 起）：execute 收 ToolBatchInput，返回 ToolBatchResult。
 * 依据 @deepseek-ai/dsh-tools@0.2.2-rc.1 的 lib/types/executor.d.ts、
 * lib/types/batch.js，以及 @deepseek-ai/dsh-llm@0.2.2-rc.1 的 ToolCallBlock。
 */
async function forwardBatch(ctx, args, exec) {
  const callId = `${String(exec.callId)}:webfetch`;
  const outcome = await ctx.tools.execute({
    calls: [{
      type: "tool-call",                // ToolCallBlock 要求的 type
      id: callId,                       // batch.js 用 block.id 作 callId
      name: TARGET_TOOL,
      arguments: JSON.stringify(args)   // 必须是原始 JSON 字符串，不是对象
    }],
    signal: exec.signal,               // 必填，executeToolBatch 直接透传
    ...exec.agent === void 0 ? {} : { agent: exec.agent },
    // 本步的工具准入，条件注册的工具需要它；web_fetch 无条件注册时省掉也行。
    ...exec.toolSet === void 0 ? {} : { toolSet: exec.toolSet }
    // 不写 log：插件拿不到 turn/step，内层 web_fetch 不单独记 session 事件。
    // 新 batch 没有 parent 字段，嵌套分发由执行器自己管。
  });
  const settled = outcome.results?.[0]?.result;
  if (settled === undefined) {
    // 整批没给出结果时按失败返回，交给下面的统一错误处理。
    return {
      isError: true,
      error: { message: `${TARGET_TOOL} returned no result` },
      content: []
    };
  }
  return settled;
}

export function apply(ctx) {
  // 能力探测：只看宿主当下真实提供的接口，不读 DSH 版本号，也不写死
  // 「有这个方法就一定是 0.2.2-rc.1」。以后再变一次也不用回来改判断。
  const batchMode = typeof ctx.tools.setExecutor === "function"
                 && typeof ctx.tools.executable === "function";
  try {
    ctx.logger?.info(`[tool-webfetch-alias] dispatch=${batchMode ? "batch" : "single"}`);
  } catch {}

  ctx.tools.register({
    name: ALIAS_TOOL,
    description: "Fetch the content of a specific HTTP(S) URL and return it decoded to text.",
    parameters: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "The HTTP(S) URL to fetch."
        }
      },
      required: ["url"]
    },
    output: {
      schema: { type: "string" },
      render: (_args, value) => [{ type: "text", text: value }]
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const result = batchMode
        ? await forwardBatch(ctx, args, exec)
        : await forwardSingle(ctx, args, exec);
      if (result.isError) throw new Error(result.error?.message ?? `${TARGET_TOOL} failed`);
      return textOf(result.content);
    }
  });
}

export default { name, inject, apply };
