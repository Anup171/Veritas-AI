import * as React from "react";
import { Eye, EyeOff, FileCode2, RotateCcw } from "lucide-react";
import { Button, Dialog, Input, Label, Select, cn } from "@/components/ui";
import { EffortSelector } from "@/components/EffortSelector";
import type {
  AppConfig,
  CitationStyle,
  ModelProvider,
  ReasoningEffort,
  SearchProvider,
  UserSettings,
} from "@/types/research";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  serverConfig: AppConfig | null;
  userSettings: UserSettings;
  onSave: (next: UserSettings) => void;
  onReset: () => void;
}

function AnthropicIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M13.83 4h-2.9l5.9 16h2.9L13.83 4Zm-6.66 0L1.27 20h2.9l1.2-3.36h6.16L12.73 20h2.9L9.73 4H7.17Zm-.77 9.95 2.05-5.73 2.05 5.73H6.4Z" />
    </svg>
  );
}

function OpenAIIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M21.5 10.6a5.4 5.4 0 0 0-.46-4.44 5.5 5.5 0 0 0-5.93-2.64A5.4 5.4 0 0 0 11 1.7a5.5 5.5 0 0 0-5.24 3.81 5.4 5.4 0 0 0-3.61 2.62 5.5 5.5 0 0 0 .68 6.45 5.4 5.4 0 0 0 .46 4.44 5.5 5.5 0 0 0 5.93 2.64A5.4 5.4 0 0 0 13.33 23.5a5.5 5.5 0 0 0 5.24-3.81 5.4 5.4 0 0 0 3.61-2.62 5.5 5.5 0 0 0-.68-6.47Zm-8.17 11.1a4.06 4.06 0 0 1-2.61-.95l.13-.08 4.33-2.5a.7.7 0 0 0 .35-.61v-6.1l1.83 1.06a.06.06 0 0 1 .04.05v5.05a4.08 4.08 0 0 1-4.07 4.08ZM4.58 18a4.06 4.06 0 0 1-.49-2.73l.13.08 4.33 2.5a.7.7 0 0 0 .71 0l5.29-3.05v2.11a.06.06 0 0 1-.03.05l-4.38 2.53A4.08 4.08 0 0 1 4.58 18Zm-1.14-9.45a4.06 4.06 0 0 1 2.13-1.78v5.16a.7.7 0 0 0 .35.61l5.28 3.05-1.83 1.06a.06.06 0 0 1-.06 0L4.93 14.1a4.08 4.08 0 0 1-1.49-5.55Zm15.05 3.5-5.28-3.05 1.83-1.06a.06.06 0 0 1 .06 0l4.38 2.53a4.08 4.08 0 0 1-.63 7.36v-5.17a.7.7 0 0 0-.36-.61Zm1.82-2.74-.13-.08-4.33-2.5a.7.7 0 0 0-.71 0l-5.29 3.05V7.67a.06.06 0 0 1 .03-.05l4.38-2.53a4.08 4.08 0 0 1 6.05 4.22ZM8.86 12.9l-1.83-1.06a.06.06 0 0 1-.04-.05V6.74a4.08 4.08 0 0 1 6.68-3.13l-.13.08-4.33 2.5a.7.7 0 0 0-.35.61v6.1Zm1-2.14 2.35-1.36 2.35 1.36v2.72l-2.35 1.36-2.35-1.36v-2.72Z" />
    </svg>
  );
}

function GeminiIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path
        d="M12 2C12.7 7.1 16.9 11.3 22 12c-5.1.7-9.3 4.9-10 10-.7-5.1-4.9-9.3-10-10 5.1-.7 9.3-4.9 10-10Z"
        fill="#4285F4"
      />
    </svg>
  );
}

function GroqIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5" fill="#F55036" />
      <path
        d="M12 6.5a5.5 5.5 0 1 0 5.5 5.5h-2.5a3 3 0 1 1-3-3c1 0 1.9.5 2.4 1.2h2.8A5.5 5.5 0 0 0 12 6.5Z"
        fill="#fff"
      />
    </svg>
  );
}

function OllamaIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M8 9V5.5A1.5 1.5 0 0 1 10.7 4.6L12 6.5l1.3-1.9A1.5 1.5 0 0 1 16 5.5V9" />
      <rect x="6" y="9" width="12" height="11" rx="5" />
      <circle cx="9.75" cy="13.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="14.25" cy="13.5" r="1" fill="currentColor" stroke="none" />
      <path d="M10.5 16.5c.9.7 2.1.7 3 0" strokeLinecap="round" />
    </svg>
  );
}

function LlamaCppIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M8 10l2.5 2L8 14m4.5 0H16" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TavilyIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="#38BDF8" strokeWidth="2" />
      <path d="M8 9h8M12 9v7" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

type CloudKeyField =
  | "anthropic_api_key"
  | "openai_api_key"
  | "google_api_key"
  | "groq_api_key"
  | "tavily_api_key";

interface ProviderMeta {
  id: ModelProvider;
  label: string;
  icon: React.ReactNode;
  models: string[];
  defaultFastModel: string;
  keyField?: CloudKeyField;
  envVar?: string;
  keyPlaceholder?: string;
  hasKeyFlag?: keyof AppConfig;
  baseUrlField?: "openai_base_url" | "ollama_base_url" | "llamacpp_base_url";
  baseUrlEnv?: string;
  defaultBaseUrl?: string;
}

const PROVIDERS: ProviderMeta[] = [
  {
    id: "anthropic",
    label: "Anthropic",
    icon: <AnthropicIcon className="h-4 w-4 shrink-0 text-[#D97757]" />,
    models: ["claude-sonnet-5-6", "claude-opus-5-6", "claude-haiku-5-5", "claude-haiku-4-5"],
    defaultFastModel: "claude-haiku-5-5",
    keyField: "anthropic_api_key",
    envVar: "ANTHROPIC_API_KEY",
    keyPlaceholder: "sk-ant-...",
    hasKeyFlag: "has_anthropic_api_key",
  },
  {
    id: "openai",
    label: "OpenAI",
    icon: <OpenAIIcon className="h-4 w-4 shrink-0" />,
    models: ["gpt-6.2-sol", "gpt-6.3-astra", "gpt-6-luna", "gpt-5-mini", "gpt-5"],
    defaultFastModel: "gpt-6-luna",
    keyField: "openai_api_key",
    envVar: "OPENAI_API_KEY",
    keyPlaceholder: "sk-...",
    hasKeyFlag: "has_openai_api_key",
    baseUrlField: "openai_base_url",
    baseUrlEnv: "OPENAI_BASE_URL",
    defaultBaseUrl: "https://api.openai.com",
  },
  {
    id: "gemini",
    label: "Gemini",
    icon: <GeminiIcon className="h-4 w-4 shrink-0" />,
    models: ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.1-pro-preview", "gemini-2.5-flash"],
    defaultFastModel: "gemini-3.5-flash-lite",
    keyField: "google_api_key",
    envVar: "GEMINI_API_KEY",
    keyPlaceholder: "AIza...",
    hasKeyFlag: "has_google_api_key",
  },
  {
    id: "groq",
    label: "Groq",
    icon: <GroqIcon className="h-4 w-4 shrink-0" />,
    models: ["openai/gpt-oss-20b", "openai/gpt-oss-120b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
    defaultFastModel: "openai/gpt-oss-20b",
    keyField: "groq_api_key",
    envVar: "GROQ_API_KEY",
    keyPlaceholder: "gsk_...",
    hasKeyFlag: "has_groq_api_key",
  },
  {
    id: "ollama",
    label: "Ollama",
    icon: <OllamaIcon className="h-4 w-4 shrink-0" />,
    models: ["llama3.3", "qwen3", "deepseek-r1", "gemma3"],
    defaultFastModel: "llama3.3",
    baseUrlField: "ollama_base_url",
    baseUrlEnv: "OLLAMA_BASE_URL",
    defaultBaseUrl: "http://localhost:11434",
  },
  {
    id: "llamacpp",
    label: "llama.cpp",
    icon: <LlamaCppIcon className="h-4 w-4 shrink-0" />,
    models: ["local-model"],
    defaultFastModel: "local-model",
    baseUrlField: "llamacpp_base_url",
    baseUrlEnv: "LLAMACPP_BASE_URL",
    defaultBaseUrl: "http://localhost:8080",
  },
];

function ModelSelector({
  id,
  label,
  value,
  presets,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  presets: string[];
  onChange: (next: string) => void;
}) {
  const isPreset = presets.includes(value);
  const [customMode, setCustomMode] = React.useState(!isPreset);

  React.useEffect(() => {
    setCustomMode(!presets.includes(value));
  }, [presets, value]);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select
        id={id}
        value={customMode ? "__custom__" : value}
        onChange={(e) => {
          if (e.target.value === "__custom__") {
            setCustomMode(true);
          } else {
            setCustomMode(false);
            onChange(e.target.value);
          }
        }}
      >
        {presets.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
        <option value="__custom__">Custom model ID...</option>
      </Select>
      {customMode && (
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Enter custom model identifier"
          className="font-mono text-xs"
        />
      )}
    </div>
  );
}

export function SettingsModal({
  open,
  onClose,
  serverConfig,
  userSettings,
  onSave,
  onReset,
}: SettingsModalProps) {
  const [modelProvider, setModelProvider] = React.useState<ModelProvider>("gemini");
  const [modelName, setModelName] = React.useState("gemini-3.5-flash");
  const [summarizationModel, setSummarizationModel] = React.useState("gemini-3.5-flash-lite");
  const [reasoningEffort, setReasoningEffort] = React.useState<ReasoningEffort>("low");
  const [searchProvider, setSearchProvider] = React.useState<SearchProvider>("duckduckgo");
  const [citationStyle, setCitationStyle] = React.useState<CitationStyle>("apa");
  const [baseUrls, setBaseUrls] = React.useState({
    openai_base_url: "https://api.openai.com",
    ollama_base_url: "http://localhost:11434",
    llamacpp_base_url: "http://localhost:8080",
  });
  const [apiKeys, setApiKeys] = React.useState<Record<CloudKeyField, string>>({
    anthropic_api_key: "",
    openai_api_key: "",
    google_api_key: "",
    groq_api_key: "",
    tavily_api_key: "",
  });
  const [visibleKeys, setVisibleKeys] = React.useState<Record<string, boolean>>({});
  const [envPasteOpen, setEnvPasteOpen] = React.useState(false);
  const [envText, setEnvText] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    const prov = userSettings.model_provider ?? serverConfig?.model_provider ?? "gemini";
    setModelProvider(prov);
    setModelName(userSettings.model_name ?? serverConfig?.model_name ?? "gemini-3.5-flash");
    setSummarizationModel(
      userSettings.summarization_model ?? serverConfig?.summarization_model ?? "gemini-3.5-flash-lite"
    );
    setReasoningEffort(userSettings.reasoning_effort ?? serverConfig?.reasoning_effort ?? "low");
    setSearchProvider(userSettings.search_provider ?? serverConfig?.search_provider ?? "duckduckgo");
    setCitationStyle(userSettings.citation_style ?? serverConfig?.citation_style ?? "apa");
    setBaseUrls({
      openai_base_url:
        userSettings.openai_base_url ?? serverConfig?.openai_base_url ?? "https://api.openai.com",
      ollama_base_url:
        userSettings.ollama_base_url ?? serverConfig?.ollama_base_url ?? "http://localhost:11434",
      llamacpp_base_url:
        userSettings.llamacpp_base_url ?? serverConfig?.llamacpp_base_url ?? "http://localhost:8080",
    });
    setApiKeys({
      anthropic_api_key: userSettings.anthropic_api_key ?? "",
      openai_api_key: userSettings.openai_api_key ?? "",
      google_api_key: userSettings.google_api_key ?? "",
      groq_api_key: userSettings.groq_api_key ?? "",
      tavily_api_key: userSettings.tavily_api_key ?? "",
    });
    setVisibleKeys({});
    setEnvPasteOpen(false);
    setEnvText("");
  }, [open, serverConfig, userSettings]);

  const activeProvider = PROVIDERS.find((p) => p.id === modelProvider) ?? PROVIDERS[0];

  const handleProviderChange = (next: ModelProvider) => {
    setModelProvider(next);
    const meta = PROVIDERS.find((p) => p.id === next);
    if (meta) {
      setModelName(meta.models[0]);
      setSummarizationModel(meta.defaultFastModel);
    }
  };

  const applyEnvSnippet = () => {
    const parsed: Record<string, string> = {};
    for (const rawLine of envText.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const k = line.slice(0, eq).replace(/^export\s+/, "").trim().toUpperCase();
      let v = line.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (v) parsed[k] = v;
    }

    if (parsed.MODEL_PROVIDER) {
      const p = parsed.MODEL_PROVIDER.toLowerCase() as ModelProvider;
      if (PROVIDERS.some((item) => item.id === p)) setModelProvider(p);
    }
    if (parsed.MODEL_NAME) setModelName(parsed.MODEL_NAME);
    if (parsed.SUMMARIZATION_MODEL) setSummarizationModel(parsed.SUMMARIZATION_MODEL);
    const effortLower = parsed.REASONING_EFFORT?.toLowerCase();
    if (
      effortLower === "low" ||
      effortLower === "medium" ||
      effortLower === "high" ||
      effortLower === "xhigh"
    ) {
      setReasoningEffort(effortLower);
    }
    if (parsed.SEARCH_PROVIDER === "duckduckgo" || parsed.SEARCH_PROVIDER === "tavily") {
      setSearchProvider(parsed.SEARCH_PROVIDER);
    }
    if (
      parsed.CITATION_STYLE === "apa" ||
      parsed.CITATION_STYLE === "mla" ||
      parsed.CITATION_STYLE === "chicago" ||
      parsed.CITATION_STYLE === "ieee"
    ) {
      setCitationStyle(parsed.CITATION_STYLE);
    }

    setBaseUrls((prev) => ({
      openai_base_url: parsed.OPENAI_BASE_URL || prev.openai_base_url,
      ollama_base_url: parsed.OLLAMA_BASE_URL || prev.ollama_base_url,
      llamacpp_base_url: parsed.LLAMACPP_BASE_URL || prev.llamacpp_base_url,
    }));

    setApiKeys((prev) => ({
      anthropic_api_key: parsed.ANTHROPIC_API_KEY || prev.anthropic_api_key,
      openai_api_key: parsed.OPENAI_API_KEY || prev.openai_api_key,
      google_api_key: parsed.GEMINI_API_KEY || parsed.GOOGLE_API_KEY || prev.google_api_key,
      groq_api_key: parsed.GROQ_API_KEY || prev.groq_api_key,
      tavily_api_key: parsed.TAVILY_API_KEY || prev.tavily_api_key,
    }));

    setEnvPasteOpen(false);
    setEnvText("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      model_provider: modelProvider,
      model_name: modelName.trim() || activeProvider.models[0],
      summarization_model: summarizationModel.trim() || activeProvider.defaultFastModel,
      reasoning_effort: reasoningEffort,
      search_provider: searchProvider,
      citation_style: citationStyle,
      openai_base_url: baseUrls.openai_base_url.trim() || undefined,
      ollama_base_url: baseUrls.ollama_base_url.trim() || undefined,
      llamacpp_base_url: baseUrls.llamacpp_base_url.trim() || undefined,
      anthropic_api_key: apiKeys.anthropic_api_key.trim() || undefined,
      openai_api_key: apiKeys.openai_api_key.trim() || undefined,
      google_api_key: apiKeys.google_api_key.trim() || undefined,
      groq_api_key: apiKeys.groq_api_key.trim() || undefined,
      tavily_api_key: apiKeys.tavily_api_key.trim() || undefined,
    });
    onClose();
  };

  const showReasoning =
    modelProvider === "anthropic" ||
    modelProvider === "groq" ||
    modelProvider === "openai" ||
    modelProvider === "gemini";

  const activeServerKeyConfigured = Boolean(
    activeProvider.hasKeyFlag && serverConfig?.[activeProvider.hasKeyFlag]
  );
  const tavilyServerConfigured = Boolean(serverConfig?.has_tavily_api_key);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      className="max-w-xl"
      title="Settings"
      description="Stored locally in your browser (localStorage) and sent per request—never shared across users."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* AI Company Picker */}
        <div className="space-y-2">
          <Label>AI Provider</Label>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {PROVIDERS.map((prov) => {
              const selected = modelProvider === prov.id;
              return (
                <button
                  key={prov.id}
                  type="button"
                  onClick={() => handleProviderChange(prov.id)}
                  className={cn(
                    "inline-flex h-9 items-center justify-center gap-2 rounded-md border px-3 text-[13px] font-medium transition-colors cursor-pointer",
                    selected
                      ? "border-text bg-surface text-text"
                      : "border-border-variant bg-background text-subtext hover:border-border hover:text-text"
                  )}
                >
                  {prov.icon}
                  <span>{prov.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Relevant Model & Output Controls */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <ModelSelector
            id="model-name"
            label="Primary Model"
            value={modelName}
            presets={activeProvider.models}
            onChange={setModelName}
          />

          <ModelSelector
            id="sum-model"
            label="Summarization Model"
            value={summarizationModel}
            presets={activeProvider.models}
            onChange={setSummarizationModel}
          />

          <div className="space-y-1.5">
            <Label htmlFor="search-provider">Search Engine</Label>
            <Select
              id="search-provider"
              value={searchProvider}
              onChange={(e) => setSearchProvider(e.target.value as SearchProvider)}
            >
              <option value="duckduckgo">DuckDuckGo (No key needed)</option>
              <option value="tavily">Tavily Search (API key)</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="citation-style">Citation Format</Label>
            <Select
              id="citation-style"
              value={citationStyle}
              onChange={(e) => setCitationStyle(e.target.value as CitationStyle)}
            >
              <option value="apa">APA</option>
              <option value="mla">MLA</option>
              <option value="chicago">Chicago</option>
              <option value="ieee">IEEE</option>
            </Select>
          </div>

          {showReasoning && (
            <div className="space-y-1.5">
              <Label htmlFor="reasoning-effort">Reasoning Effort</Label>
              <EffortSelector
                id="reasoning-effort"
                value={reasoningEffort}
                onChange={setReasoningEffort}
                placement="bottom"
                variant="field"
              />
            </div>
          )}

          {activeProvider.baseUrlField && (
            <div className={cn("space-y-1.5", !showReasoning && "sm:col-span-2")}>
              <Label htmlFor="provider-base-url">{activeProvider.baseUrlEnv}</Label>
              <Input
                id="provider-base-url"
                value={baseUrls[activeProvider.baseUrlField]}
                onChange={(e) =>
                  setBaseUrls((prev) => ({
                    ...prev,
                    [activeProvider.baseUrlField!]: e.target.value,
                  }))
                }
                placeholder={activeProvider.defaultBaseUrl}
                className="font-mono text-xs"
              />
            </div>
          )}
        </div>

        {/* Relevant .env Credentials Only */}
        <div className="space-y-3 border-t border-border-variant pt-4">
          <div className="flex items-center justify-between">
            <Label>Your .env Credentials</Label>
            <button
              type="button"
              onClick={() => setEnvPasteOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-subtext hover:bg-surface hover:text-text transition-colors cursor-pointer"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              {envPasteOpen ? "Close" : "Paste .env"}
            </button>
          </div>

          {envPasteOpen && (
            <div className="space-y-2 rounded-lg border border-border-variant bg-background p-3">
              <textarea
                rows={4}
                value={envText}
                onChange={(e) => setEnvText(e.target.value)}
                placeholder={"ANTHROPIC_API_KEY=sk-ant-...\nOPENAI_API_KEY=sk-...\nGEMINI_API_KEY=AIza...\nGROQ_API_KEY=gsk_...\nTAVILY_API_KEY=tvly-..."}
                className="w-full rounded-md border border-border bg-panel p-2.5 font-mono text-xs text-text outline-none placeholder:text-muted focus:border-text"
              />
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!envText.trim()}
                  onClick={applyEnvSnippet}
                >
                  Apply .env
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            {activeProvider.keyField && (
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                <div className="flex w-32 shrink-0 items-center justify-between pr-1">
                  <span className="flex items-center gap-2 text-[13px] font-medium text-text">
                    {activeProvider.icon}
                    <span>{activeProvider.label}</span>
                  </span>
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      apiKeys[activeProvider.keyField] || activeServerKeyConfigured
                        ? "bg-[var(--accent-green)]"
                        : "bg-border"
                    )}
                    title={
                      apiKeys[activeProvider.keyField]
                        ? "Saved in your browser"
                        : activeServerKeyConfigured
                        ? "Server fallback configured"
                        : `${activeProvider.envVar} not set`
                    }
                  />
                </div>
                <div className="relative flex-1">
                  <Input
                    type={visibleKeys[activeProvider.keyField] ? "text" : "password"}
                    value={apiKeys[activeProvider.keyField]}
                    onChange={(e) =>
                      setApiKeys((prev) => ({
                        ...prev,
                        [activeProvider.keyField!]: e.target.value,
                      }))
                    }
                    placeholder={
                      activeServerKeyConfigured
                        ? `${activeProvider.envVar} (server fallback active; enter yours to override)`
                        : `${activeProvider.envVar}=${activeProvider.keyPlaceholder}`
                    }
                    className="pr-9 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setVisibleKeys((prev) => ({
                        ...prev,
                        [activeProvider.keyField!]: !prev[activeProvider.keyField!],
                      }))
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-subtext hover:text-text cursor-pointer"
                    aria-label="Toggle API key visibility"
                  >
                    {visibleKeys[activeProvider.keyField] ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {searchProvider === "tavily" && (
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                <div className="flex w-32 shrink-0 items-center justify-between pr-1">
                  <span className="flex items-center gap-2 text-[13px] font-medium text-text">
                    <TavilyIcon className="h-4 w-4 shrink-0" />
                    <span>Tavily</span>
                  </span>
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      apiKeys.tavily_api_key || tavilyServerConfigured
                        ? "bg-[var(--accent-green)]"
                        : "bg-border"
                    )}
                    title={
                      apiKeys.tavily_api_key
                        ? "Saved in your browser"
                        : tavilyServerConfigured
                        ? "Server fallback configured"
                        : "TAVILY_API_KEY not set"
                    }
                  />
                </div>
                <div className="relative flex-1">
                  <Input
                    type={visibleKeys.tavily_api_key ? "text" : "password"}
                    value={apiKeys.tavily_api_key}
                    onChange={(e) =>
                      setApiKeys((prev) => ({
                        ...prev,
                        tavily_api_key: e.target.value,
                      }))
                    }
                    placeholder={
                      tavilyServerConfigured
                        ? "TAVILY_API_KEY (server fallback active; enter yours to override)"
                        : "TAVILY_API_KEY=tvly-..."
                    }
                    className="pr-9 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setVisibleKeys((prev) => ({
                        ...prev,
                        tavily_api_key: !prev.tavily_api_key,
                      }))
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-subtext hover:text-text cursor-pointer"
                    aria-label="Toggle Tavily key visibility"
                  >
                    {visibleKeys.tavily_api_key ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {!activeProvider.keyField && searchProvider !== "tavily" && (
              <p className="text-xs text-subtext">
                No API keys required for {activeProvider.label} + DuckDuckGo.
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border-variant pt-4">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onReset();
              onClose();
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </Button>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
