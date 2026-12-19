import {
  pipeline,
  TextStreamer,
  InterruptableStoppingCriteria,
  env,
} from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";

env.allowLocalModels = false;
env.useBrowserCache = true;
// More WASM threads when cross-origin isolation allows (ignored otherwise).
try {
  env.backends.onnx.wasm.numThreads = Math.min(8, navigator.hardwareConcurrency || 4);
} catch { /* keep default thread count */ }

let generator = null;
let loadedKey = null;
const stoppingCriteria = new InterruptableStoppingCriteria();

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "abort") {
    stoppingCriteria.interrupt();
    return;
  }

  if (msg.type === "load") {
    const { id, modelId, device = "wasm", dtype = "q4" } = msg;
    const targetKey = `${modelId}::${device}::${dtype}`;
    try {
      if (generator && loadedKey === targetKey) {
        self.postMessage({ type: "loaded", id, modelId, device, cached: true });
        return;
      }
      generator = null;
      loadedKey = null;

      generator = await pipeline("text-generation", modelId, {
        device,
        dtype,
        progress_callback: (info) => {
          self.postMessage({
            type: "progress",
            id,
            status: info.status || "loading",
            file: info.file || "",
            progress: typeof info.progress === "number" ? info.progress : null,
            loaded: info.loaded || 0,
            total: info.total || 0,
          });
        },
      });
      loadedKey = targetKey;
      self.postMessage({ type: "loaded", id, modelId, device, cached: false });
    } catch (err) {
      self.postMessage({
        type: "error",
        id,
        error: err?.message || String(err),
      });
    }
    return;
  }

  if (msg.type === "generate") {
    const {
      id,
      messages,
      maxNewTokens = 768,
      temperature = 0.3,
      stopStrings = ["</tool_call>", "<tool_result>"],
    } = msg;

    if (!generator) {
      self.postMessage({
        type: "error",
        id,
        error: "Transformers.js model is not loaded yet.",
      });
      return;
    }

    stoppingCriteria.reset();
    let accumulated = "";
    let stoppedOnTag = null;
    const t0 = performance.now();
    let tokenCount = 0;

    try {
      const streamer = new TextStreamer(generator.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (textChunk) => {
          if (stoppedOnTag) return;
          tokenCount += 1;
          accumulated += textChunk;

          for (const stopStr of stopStrings) {
            const idx = accumulated.indexOf(stopStr);
            if (idx !== -1) {
              stoppedOnTag = stopStr;
              const keepEnd = stopStr === "</tool_call>" ? idx + stopStr.length : idx;
              const trimmed = accumulated.slice(0, keepEnd);
              accumulated = trimmed;
              self.postMessage({
                type: "replace",
                id,
                text: accumulated,
              });
              stoppingCriteria.interrupt();
              return;
            }
          }

          self.postMessage({
            type: "token",
            id,
            delta: textChunk,
          });
        },
      });

      const doSample = temperature > 0.05;
      await generator(messages, {
        max_new_tokens: maxNewTokens,
        temperature: doSample ? temperature : undefined,
        do_sample: doSample,
        top_p: doSample ? 0.9 : undefined,
        streamer,
        stopping_criteria: [stoppingCriteria],
      });

      const elapsedSec = Math.max((performance.now() - t0) / 1000, 0.001);
      self.postMessage({
        type: "done",
        id,
        text: accumulated,
        stats: {
          tokens: tokenCount,
          tokPerSec: +(tokenCount / elapsedSec).toFixed(1),
          elapsedMs: Math.round(elapsedSec * 1000),
        },
      });
    } catch (err) {
      self.postMessage({
        type: "error",
        id,
        error: err?.message || String(err),
      });
    }
  }
};
