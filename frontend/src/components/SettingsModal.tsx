import * as React from "react";
import { Check, Eye, EyeOff, FileCode2, KeyRound, Loader2 } from "lucide-react";
import {
  Badge,
  Button,
  Dialog,
  Input,
  Label,
  Select,
  cn,
} from "@/components/ui";
import type {
  AppConfig,
  CitationStyle,
  ConfigUpdatePayload,
  ModelProvider,
  SearchProvider,
} from "@/types/research";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  config: AppConfig | null;
  onSave: (payload: ConfigUpdatePayload) => Promise<void>;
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

function OpenAIIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M21.5 10.6a5.4 5.4 0 0 0-.46-4.44 5.5 5.5 0 0 0-5.93-2.64A5.4 5.4 0 0 0 11 1.7a5.5 5.5 0 0 0-5.24 3.81 5.4 5.4 0 0 0-3.61 2.62 5.5 5.5 0 0 0 .68 6.45 5.4 5.4 0 0 0 .46 4.44 5.5 5.5 0 0 0 5.93 2.64A5.4 5.4 0 0 0 13.33 23.5a5.5 5.5 0 0 0 5.24-3.81 5.4 5.4 0 0 0 3.61-2.62 5.5 5.5 0 0 0-.68-6.47Zm-8.17 11.1a4.06 4.06 0 0 1-2.61-.95l.13-.08 4.33-2.5a.7.7 0 0 0 .35-.61v-6.1l1.83 1.06a.06.06 0 0 1 .04.05v5.05a4.08 4.08 0 0 1-4.07 4.08ZM4.58 18a4.06 4.06 0 0 1-.49-2.73l.13.08 4.33 2.5a.7.7 0 0 0 .71 0l5.29-3.05v2.11a.06.06 0 0 1-.03.05l-4.38 2.53A4.08 4.08 0 0 1 4.58 18Zm-1.14-9.45a4.06 4.06 0 0 1 2.13-1.78v5.16a.7.7 0 0 0 .35.61l5.28 3.05-1.83 1.06a.06.06 0 0 1-.06 0L4.93 14.1a4.08 4.08 0 0 1-1.49-5.55Zm15.05 3.5-5.28-3.05 1.83-1.06a.06.06 0 0 1 .06 0l4.38 2.53a4.08 4.08 0 0 1-.63 7.36v-5.17a.7.7 0 0 0-.36-.61Zm1.82-2.74-.13-.08-4.33-2.5a.7.7 0 0 0-.71 0l-5.29 3.05V7.67a.06.06 0 0 1 .03-.05l4.38-2.53a4.08 4.08 0 0 1 6.05 4.22ZM8.86 12.9l-1.83-1.06a.06.06 0 0 1-.04-.05V6.74a4.08 4.08 0 0 1 6.68-3.13l-.13.08-4.33 2.5a.7.7 0 0 0-.35.61v6.1Zm1-2.14 2.35-1.36 2.35 1.36v2.72l-2.35 1.36-2.35-1.36v-2.72Z" />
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

const PROVIDERS: {
  id: ModelProvider;
  label: string;
  defaultModel: string;
  icon: React.ReactNode;
}[] = [
  { id: "gemini", label: "Gemini", defaultModel: "gemini-2.5-flash", icon: <GeminiIcon className="h-4.5 w-4.5" /> },
  { id: "groq", label: "Groq", defaultModel: "openai/gpt-oss-20b", icon: <GroqIcon className="h-4.5 w-4.5" /> },
  { id: "openai", label: "OpenAI", defaultModel: "gpt-4o-mini", icon: <OpenAIIcon className="h-4.5 w-4.5" /> },
  { id: "ollama", label: "Ollama", defaultModel: "llama3.1", icon: <OllamaIcon className="h-4.5 w-4.5" /> },
  { id: "llamacpp", label: "llama.cpp", defaultModel: "local-model", icon: <LlamaCppIcon className="h-4.5 w-4.5" /> },
];

type KeyField = "google_api_key" | "groq_api_key" | "openai_api_key" | "tavily_api_key";

const ENV_CREDENTIALS: {
  field: KeyField;
  envVar: string;
  label: string;
  placeholder: string;
  hasKeyFlag: keyof AppConfig;
  icon: React.ReactNode;
}[] = [
  {
    field: "google_api_key",
    envVar: "GEMINI_API_KEY",
    label: "Google Gemini",
    placeholder: "AIza...",
    hasKeyFlag: "has_google_api_key",
    icon: <GeminiIcon className="h-4 w-4 shrink-0" />,
  },
  {
    field: "groq_api_key",
    envVar: "GROQ_API_KEY",
    label: "Groq",
    placeholder: "gsk_...",
    hasKeyFlag: "has_groq_api_key",
    icon: <GroqIcon className="h-4 w-4 shrink-0" />,
  },
  {
    field: "openai_api_key",
    envVar: "OPENAI_API_KEY",
    label: "OpenAI",
    placeholder: "sk-...",
    hasKeyFlag: "has_openai_api_key",
    icon: <OpenAIIcon className="h-4 w-4 shrink-0" />,
  },
  {
    field: "tavily_api_key",
    envVar: "TAVILY_API_KEY",
    label: "Tavily Search",
    placeholder: "tvly-...",
    hasKeyFlag: "has_tavily_api_key",
    icon: <TavilyIcon className="h-4 w-4 shrink-0" />,
  },
];

export function SettingsModal({
  open,
  onClose,
  config,
  onSave,
}: SettingsModalProps) {
  const [modelProvider, setModelProvider] = React.useState<ModelProvider>("gemini");
  const [modelName, setModelName] = React.useState("");
  const [summarizationModel, setSummarizationModel] = React.useState("");
  const [searchProvider, setSearchProvider] = React.useState<SearchProvider>("duckduckgo");
  const [citationStyle, setCitationStyle] = React.useState<CitationStyle>("apa");
  const [baseUrl, setBaseUrl] = React.useState("");
  const [apiKeys, setApiKeys] = React.useState<Record<KeyField, string>>({
    google_api_key: "",
    groq_api_key: "",
    openai_api_key: "",
    tavily_api_key: "",
  });
  const [visibleKeys, setVisibleKeys] = React.useState<Record<KeyField, boolean>>({
    google_api_key: false,
    groq_api_key: false,
    openai_api_key: false,
    tavily_api_key: false,
  });
  const [envPasteOpen, setEnvPasteOpen] = React.useState(false);
  const [envText, setEnvText] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!config || !open) return;
    setModelProvider(config.model_provider);
    setModelName(config.model_name);
    setSummarizationModel(config.summarization_model);
    setSearchProvider(config.search_provider);
    setCitationStyle(config.citation_style);
    if (config.model_provider === "ollama") setBaseUrl(config.ollama_base_url);
    else if (config.model_provider === "llamacpp") setBaseUrl(config.llamacpp_base_url);
    else if (config.model_provider === "openai") setBaseUrl(config.openai_base_url);
    else setBaseUrl("");
    setApiKeys({
      google_api_key: "",
      groq_api_key: "",
      openai_api_key: "",
      tavily_api_key: "",
    });
    setVisibleKeys({
      google_api_key: false,
      groq_api_key: false,
      openai_api_key: false,
      tavily_api_key: false,
    });
    setEnvPasteOpen(false);
    setEnvText("");
    setError(null);
  }, [config, open]);

  const handleProviderChange = (next: ModelProvider) => {
    setModelProvider(next);
    if (config) {
      if (next === "ollama") setBaseUrl(config.ollama_base_url);
      else if (next === "llamacpp") setBaseUrl(config.llamacpp_base_url);
      else if (next === "openai") setBaseUrl(config.openai_base_url);
      else setBaseUrl("");
    }
    const meta = PROVIDERS.find((p) => p.id === next);
    if (meta && config && next !== config.model_provider) {
      setModelName(meta.defaultModel);
      setSummarizationModel(meta.defaultModel);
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
      if (PROVIDERS.some((item) => item.id === p)) {
        setModelProvider(p);
      }
    }
    if (parsed.MODEL_NAME) setModelName(parsed.MODEL_NAME);
    if (parsed.SUMMARIZATION_MODEL) setSummarizationModel(parsed.SUMMARIZATION_MODEL);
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
    if (parsed.OLLAMA_BASE_URL) setBaseUrl(parsed.OLLAMA_BASE_URL);
    if (parsed.LLAMACPP_BASE_URL) setBaseUrl(parsed.LLAMACPP_BASE_URL);
    if (parsed.OPENAI_BASE_URL) setBaseUrl(parsed.OPENAI_BASE_URL);

    setApiKeys((prev) => ({
      google_api_key: parsed.GEMINI_API_KEY || parsed.GOOGLE_API_KEY || prev.google_api_key,
      groq_api_key: parsed.GROQ_API_KEY || prev.groq_api_key,
      openai_api_key: parsed.OPENAI_API_KEY || prev.openai_api_key,
      tavily_api_key: parsed.TAVILY_API_KEY || prev.tavily_api_key,
    }));

    setEnvPasteOpen(false);
    setEnvText("");
  };

  const showBaseUrl =
    modelProvider === "ollama" ||
    modelProvider === "llamacpp" ||
    modelProvider === "openai";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload: ConfigUpdatePayload = {
        model_provider: modelProvider,
        model_name: modelName.trim() || undefined,
        summarization_model: summarizationModel.trim() || undefined,
        search_provider: searchProvider,
        citation_style: citationStyle,
      };

      if (modelProvider === "ollama" && baseUrl.trim()) {
        payload.ollama_base_url = baseUrl.trim();
      } else if (modelProvider === "llamacpp" && baseUrl.trim()) {
        payload.llamacpp_base_url = baseUrl.trim();
      } else if (modelProvider === "openai" && baseUrl.trim()) {
        payload.openai_base_url = baseUrl.trim();
      }

      for (const cred of ENV_CREDENTIALS) {
        const val = apiKeys[cred.field].trim();
        if (val) {
          payload[cred.field] = val;
        }
      }

      await onSave(payload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      className="max-w-2xl"
      title="Model & Environment Settings"
      description="Select your AI provider and fill in your own .env API keys and endpoints."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="rounded-md border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] px-3.5 py-2.5 text-[13px] text-[var(--accent-red)]">
            {error}
          </div>
        )}

        {/* Provider Cards with Company Symbols */}
        <div className="space-y-2">
          <Label>Model Provider</Label>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {PROVIDERS.map((prov) => {
              const selected = modelProvider === prov.id;
              return (
                <button
                  key={prov.id}
                  type="button"
                  onClick={() => handleProviderChange(prov.id)}
                  className={cn(
                    "flex flex-col items-center justify-center gap-2 rounded-lg border px-3 py-3 text-center transition-colors cursor-pointer",
                    selected
                      ? "border-text bg-surface text-text"
                      : "border-border-variant bg-background text-subtext hover:border-border hover:bg-surface/60 hover:text-text"
                  )}
                >
                  {prov.icon}
                  <span className="text-[13px] font-medium">{prov.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Balanced 2x2 Model & Research Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="model-name">Primary Model</Label>
            <Input
              id="model-name"
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              placeholder="e.g. openai/gpt-oss-20b"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sum-model">Summarization Model</Label>
            <Input
              id="sum-model"
              value={summarizationModel}
              onChange={(e) => setSummarizationModel(e.target.value)}
              placeholder="e.g. openai/gpt-oss-20b"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="search-provider">Search Provider</Label>
            <Select
              id="search-provider"
              value={searchProvider}
              onChange={(e) => setSearchProvider(e.target.value as SearchProvider)}
            >
              <option value="duckduckgo">DuckDuckGo (Free)</option>
              <option value="tavily">Tavily Search</option>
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

          {showBaseUrl && (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="provider-base-url">
                {modelProvider === "ollama"
                  ? "Ollama Base URL (OLLAMA_BASE_URL)"
                  : modelProvider === "llamacpp"
                  ? "llama.cpp Base URL (LLAMACPP_BASE_URL)"
                  : "OpenAI Base URL (OPENAI_BASE_URL)"}
              </Label>
              <Input
                id="provider-base-url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
            </div>
          )}
        </div>

        {/* .env Credentials Box with AI Company Symbols */}
        <div className="space-y-3.5 rounded-lg border border-border bg-background p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-text">
              <KeyRound className="h-4 w-4 text-subtext" />
              <span>Environment Credentials (.env)</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEnvPasteOpen((v) => !v)}
            >
              <FileCode2 className="h-3.5 w-3.5" />
              {envPasteOpen ? "Hide .env import" : "Paste .env"}
            </Button>
          </div>

          {envPasteOpen && (
            <div className="space-y-2 rounded-md border border-border-variant bg-panel p-3">
              <textarea
                rows={4}
                value={envText}
                onChange={(e) => setEnvText(e.target.value)}
                placeholder={"GROQ_API_KEY=gsk_...\nGEMINI_API_KEY=AIza...\nOPENAI_API_KEY=sk-...\nTAVILY_API_KEY=tvly-..."}
                className="w-full rounded-md border border-border bg-background p-2.5 font-mono text-xs text-text outline-none placeholder:text-muted focus:border-text"
              />
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!envText.trim()}
                  onClick={applyEnvSnippet}
                >
                  Apply .env Values
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {ENV_CREDENTIALS.map((cred) => {
              const isConfigured = config ? Boolean(config[cred.hasKeyFlag]) : false;
              const isVisible = visibleKeys[cred.field];
              return (
                <div key={cred.field} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={cred.field} className="flex items-center gap-2">
                      {cred.icon}
                      <span>{cred.label}</span>
                    </Label>
                    {isConfigured && (
                      <Badge variant="success">
                        <Check className="h-3 w-3" /> Set
                      </Badge>
                    )}
                  </div>
                  <div className="relative">
                    <Input
                      id={cred.field}
                      type={isVisible ? "text" : "password"}
                      value={apiKeys[cred.field]}
                      onChange={(e) =>
                        setApiKeys((prev) => ({
                          ...prev,
                          [cred.field]: e.target.value,
                        }))
                      }
                      placeholder={
                        isConfigured ? `${cred.envVar} configured` : `${cred.envVar} (${cred.placeholder})`
                      }
                      className="pr-9 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setVisibleKeys((prev) => ({
                          ...prev,
                          [cred.field]: !prev[cred.field],
                        }))
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-subtext hover:text-text cursor-pointer"
                      aria-label={isVisible ? `Hide ${cred.label} key` : `Show ${cred.label} key`}
                    >
                      {isVisible ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-border-variant pt-4">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Configuration
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
