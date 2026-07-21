import { PROVIDERS } from "./ai.js";
import { DEFAULT_THEME } from "./theme-config.js";

const DRAFT_KEY = "noteweaveDraftV1";
const PREFERENCES_KEY = "noteweavePreferencesV1";
const API_KEYS_KEY = "noteweaveSessionKeysV1";
const PENDING_CAPTURE_KEY = "noteweavePendingPageCaptureV1";
const RETIRED_THEMES = new Set([
  "tufte-dataink",
  "raycast",
  "editorial",
  "paper",
  "midnight"
]);

export const DEFAULT_PREFERENCES = {
  provider: "deepseek",
  models: {
    deepseek: PROVIDERS.deepseek.defaultModel,
    volcano: PROVIDERS.volcano.defaultModel,
    ollama: PROVIDERS.ollama.defaultModel,
    lmstudio: PROVIDERS.lmstudio.defaultModel,
    llamacpp: PROVIDERS.llamacpp.defaultModel,
    local: PROVIDERS.local.defaultModel
  },
  endpoints: {
    ollama: PROVIDERS.ollama.defaultBaseUrl,
    lmstudio: PROVIDERS.lmstudio.defaultBaseUrl,
    llamacpp: PROVIDERS.llamacpp.defaultBaseUrl,
    local: PROVIDERS.local.defaultBaseUrl
  },
  sendImages: false,
  theme: DEFAULT_THEME,
  structure: "auto",
  allowRemoteMedia: false
};

function hasChromeStorage() {
  return Boolean(globalThis.chrome?.storage?.local);
}

function mergeProviderMap(defaults, value) {
  const merged = { ...defaults };
  if (!value || typeof value !== "object") return merged;
  for (const key of Object.keys(defaults)) {
    if (typeof value[key] === "string") merged[key] = value[key];
  }
  return merged;
}

export function mergePreferences(value = {}) {
  const stored = value && typeof value === "object" ? value : {};
  const storedTheme = typeof stored.theme === "string" ? stored.theme : DEFAULT_PREFERENCES.theme;
  return {
    provider: PROVIDERS[stored.provider] ? stored.provider : DEFAULT_PREFERENCES.provider,
    models: mergeProviderMap(DEFAULT_PREFERENCES.models, stored.models),
    endpoints: mergeProviderMap(DEFAULT_PREFERENCES.endpoints, stored.endpoints),
    sendImages: Boolean(stored.sendImages),
    theme: RETIRED_THEMES.has(storedTheme) ? DEFAULT_PREFERENCES.theme : storedTheme,
    structure: typeof stored.structure === "string" ? stored.structure : DEFAULT_PREFERENCES.structure,
    allowRemoteMedia: Boolean(stored.allowRemoteMedia)
  };
}

export async function initializeStorageAccess() {
  if (!hasChromeStorage()) return;
  if (chrome.storage.local.setAccessLevel) {
    await chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).catch(() => undefined);
  }
  if (chrome.storage.session?.setAccessLevel) {
    await chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).catch(() => undefined);
  }
}

export async function loadPreferences() {
  if (hasChromeStorage()) {
    const stored = await chrome.storage.local.get(PREFERENCES_KEY);
    return mergePreferences(stored[PREFERENCES_KEY]);
  }
  try {
    return mergePreferences(JSON.parse(localStorage.getItem(PREFERENCES_KEY) || "null"));
  } catch {
    return mergePreferences();
  }
}

export async function savePreferences(preferences) {
  const merged = mergePreferences(preferences);
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [PREFERENCES_KEY]: merged });
  } else {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(merged));
  }
  return merged;
}

export async function loadDraft() {
  if (hasChromeStorage()) {
    const stored = await chrome.storage.local.get(DRAFT_KEY);
    return stored[DRAFT_KEY] || null;
  }
  try {
    return JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
  } catch {
    return null;
  }
}

export async function saveDraft(draft) {
  const serialized = JSON.stringify(draft);
  if (serialized.length > 8_500_000) throw new Error("草稿包含的本地图片过大，已暂停自动保存；导出仍可正常使用。");
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [DRAFT_KEY]: draft });
  } else {
    localStorage.setItem(DRAFT_KEY, serialized);
  }
}

export async function clearDraft() {
  if (hasChromeStorage()) await chrome.storage.local.remove(DRAFT_KEY);
  else localStorage.removeItem(DRAFT_KEY);
}

export async function consumePendingPageCapture() {
  if (globalThis.chrome?.storage?.session) {
    const stored = await chrome.storage.session.get(PENDING_CAPTURE_KEY);
    await chrome.storage.session.remove(PENDING_CAPTURE_KEY);
    return stored[PENDING_CAPTURE_KEY] || null;
  }
  try {
    const capture = JSON.parse(sessionStorage.getItem(PENDING_CAPTURE_KEY) || "null");
    sessionStorage.removeItem(PENDING_CAPTURE_KEY);
    return capture;
  } catch {
    sessionStorage.removeItem(PENDING_CAPTURE_KEY);
    return null;
  }
}

export async function getSessionApiKey(provider) {
  if (globalThis.chrome?.storage?.session) {
    const stored = await chrome.storage.session.get(API_KEYS_KEY);
    return stored[API_KEYS_KEY]?.[provider] || "";
  }
  try {
    return JSON.parse(sessionStorage.getItem(API_KEYS_KEY) || "{}")[provider] || "";
  } catch {
    return "";
  }
}

export async function setSessionApiKey(provider, apiKey) {
  if (globalThis.chrome?.storage?.session) {
    const stored = await chrome.storage.session.get(API_KEYS_KEY);
    const keys = { ...(stored[API_KEYS_KEY] || {}) };
    if (apiKey) keys[provider] = apiKey;
    else delete keys[provider];
    await chrome.storage.session.set({ [API_KEYS_KEY]: keys });
    return;
  }
  let keys = {};
  try {
    keys = JSON.parse(sessionStorage.getItem(API_KEYS_KEY) || "{}");
  } catch {
    keys = {};
  }
  if (apiKey) keys[provider] = apiKey;
  else delete keys[provider];
  sessionStorage.setItem(API_KEYS_KEY, JSON.stringify(keys));
}
