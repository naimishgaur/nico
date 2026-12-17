// Vervox subscription plans → model access.
//
// Values match the unified picker (`<backend>::<modelId>`). `cloud::*`
// presets stay open on every plan: users bring their own provider API key,
// so there is nothing for Vervox to gate there.
//
// Demo billing: the active plan id is stored in localStorage only
// (PLAN_KEY). No real charges happen in this build — swapping `savePlan`
// for a Stripe entitlement check is the documented upgrade path.
export const PLAN_KEY = "vervox_plan_v1";

/** Testing switch: when on (default), every plan's models are unlocked. */
export const TEST_UNLOCK_KEY = "vervox_test_unlock_v1";
export function isTestUnlocked() {
  try { return localStorage.getItem(TEST_UNLOCK_KEY) !== "0"; } catch { return true; }
}
export function setTestUnlocked(on) {
  try { localStorage.setItem(TEST_UNLOCK_KEY, on ? "1" : "0"); } catch {}
}

const W = (id) => `webllm::${id}`;
const T = (id) => `transformers::${id}`;

export const PLANS = [
  {
    id: "free",
    name: "Starter",
    price: 0,
    tagline: "Try Vervox in your browser",
    features: ["1 small CPU model", "All 4 agents tools", "Bring-your-own API keys"],
    models: [T("onnx-community/SmolLM2-135M-Instruct-ONNX")],
  },
  {
    id: "basic",
    name: "Basic",
    price: 10,
    tagline: "1 solid small model on WebGPU",
    features: ["SmolLM2 360M + TinyLlama 1.1B + Llama 3.2 1B (WebGPU)", "Qwen2.5 1.5B ONNX for CPU/WASM", "Bring-your-own API keys"],
    models: [
      W("SmolLM2-360M-Instruct-q4f16_1-MLC"),
      W("TinyLlama-1.1B-Chat-v1.0-q4f16_1-MLC"),
      W("Llama-3.2-1B-Instruct-q4f16_1-MLC"),
      T("onnx-community/Qwen2.5-1.5B-Instruct"),
    ],
  },
  {
    id: "plus",
    name: "Plus",
    price: 20,
    tagline: "1 strong everyday model",
    features: ["Qwen3 0.6B + SmolLM2 1.7B (WebGPU)", "Best quality-per-MB", "Bring-your-own API keys"],
    models: [
      W("Qwen3-0.6B-q4f16_1-MLC"),
      W("SmolLM2-1.7B-Instruct-q4f16_1-MLC"),
    ],
  },
  {
    id: "pro",
    name: "Pro",
    price: 30,
    tagline: "Everyday models plus bigger picks",
    features: ["Adds Qwen2.5 3B (WebGPU) + 1.7B ONNX models", "Switch per task", "Bring-your-own API keys"],
    models: [
      W("SmolLM2-360M-Instruct-q4f16_1-MLC"),
      W("TinyLlama-1.1B-Chat-v1.0-q4f16_1-MLC"),
      W("Llama-3.2-1B-Instruct-q4f16_1-MLC"),
      W("SmolLM2-1.7B-Instruct-q4f16_1-MLC"),
      W("Qwen3-0.6B-q4f16_1-MLC"),
      W("Qwen2.5-3B-Instruct-q4f16_1-MLC"),
      T("onnx-community/Qwen2.5-1.5B-Instruct"),
      T("HuggingFaceTB/SmolLM2-1.7B-Instruct"),
      T("onnx-community/Qwen3-1.7B-ONNX"),
    ],
  },
  {
    id: "max",
    name: "Max",
    price: 40,
    tagline: "The full WebGPU lineup, incl. Google Gemma",
    features: ["All 15 WebGPU models", "Up to 8B params (Hermes 3 / Mistral 7B)", "Gemma 3 1B + Gemma 2 2B included"],
    models: [
      W("Qwen3-0.6B-q4f16_1-MLC"),
      W("Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC"),
      W("Qwen3-1.7B-q4f16_1-MLC"),
      W("Hermes-3-Llama-3.2-3B-q4f16_1-MLC"),
      W("SmolLM2-360M-Instruct-q4f16_1-MLC"),
      W("gemma3-1b-it-q4f16_1-MLC"),
      W("gemma-2-2b-it-q4f16_1-MLC"),
      W("TinyLlama-1.1B-Chat-v1.0-q4f16_1-MLC"),
      W("Llama-3.2-1B-Instruct-q4f16_1-MLC"),
      W("SmolLM2-1.7B-Instruct-q4f16_1-MLC"),
      W("Qwen2.5-3B-Instruct-q4f16_1-MLC"),
      W("Qwen3-4B-q4f16_1-MLC"),
      W("Phi-3.5-mini-instruct-q4f16_1-MLC"),
      W("Mistral-7B-Instruct-v0.3-q4f16_1-MLC"),
      W("Hermes-3-Llama-3.1-8B-q4f16_1-MLC"),
    ],
  },
];

export function getPlan(id) {
  return PLANS.find((p) => p.id === id) || PLANS[0];
}

export function loadPlanId() {
  if (isTestUnlocked()) return "max";
  try {
    const id = localStorage.getItem(PLAN_KEY);
    return PLANS.some((p) => p.id === id) ? id : "free";
  } catch {
    return "free";
  }
}

/** Cloud/API presets are never gated (user's own provider key). */
export function isModelAllowed(planId, pickerValue) {
  if (String(pickerValue).startsWith("cloud::")) return true;
  if (isTestUnlocked()) return true;
  return getPlan(planId).models.includes(pickerValue);
}

/** Cheapest plan that unlocks a picker value — for 🔒 labels. */
export function minPlanForModel(pickerValue) {
  if (isTestUnlocked()) return null;
  if (String(pickerValue).startsWith("cloud::")) return null;
  return PLANS.find((p) => p.models.includes(pickerValue)) || null;
}
