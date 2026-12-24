import * as React from "react";
import { Check, KeyRound, Loader2 } from "lucide-react";
import {
  Badge,
  Button,
  Dialog,
  Input,
  Label,
  Select,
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

const PROVIDER_KEY_META: Partial<
  Record<
    ModelProvider,
    { label: string; placeholder: string; hasKeyFlag: keyof AppConfig; field: keyof ConfigUpdatePayload }
  >
> = {
  gemini: {
    label: "Gemini API Key",
    placeholder: "AIza...",
    hasKeyFlag: "has_google_api_key",
    field: "google_api_key",
  },
  groq: {
    label: "Groq API Key",
    placeholder: "gsk_...",
    hasKeyFlag: "has_groq_api_key",
    field: "groq_api_key",
  },
  openai: {
    label: "OpenAI API Key",
    placeholder: "sk-...",
    hasKeyFlag: "has_openai_api_key",
    field: "openai_api_key",
  },
};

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
  const [providerApiKey, setProviderApiKey] = React.useState("");
  const [tavilyKey, setTavilyKey] = React.useState("");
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
    setProviderApiKey("");
    setTavilyKey("");
    setError(null);
  }, [config, open]);

  const handleProviderChange = (next: ModelProvider) => {
    setModelProvider(next);
    setProviderApiKey("");
    if (!config) return;
    if (next === "ollama") setBaseUrl(config.ollama_base_url);
    else if (next === "llamacpp") setBaseUrl(config.llamacpp_base_url);
    else if (next === "openai") setBaseUrl(config.openai_base_url);
    else setBaseUrl("");
  };

  const keyMeta = PROVIDER_KEY_META[modelProvider];
  const hasCurrentProviderKey = keyMeta && config ? Boolean(config[keyMeta.hasKeyFlag]) : false;
  const showBaseUrl =
    modelProvider === "ollama" ||
    modelProvider === "llamacpp" ||
    modelProvider === "openai";
  const showKeysSection = Boolean(keyMeta) || searchProvider === "tavily";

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

      if (keyMeta && providerApiKey.trim()) {
        (payload as Record<string, string>)[keyMeta.field] = providerApiKey.trim();
      }
      if (searchProvider === "tavily" && tavilyKey.trim()) {
        payload.tavily_api_key = tavilyKey.trim();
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
      title="Model & Research Settings"
      description="Configure your active model provider, search engine, and citation style."
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="rounded-md border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] px-3.5 py-2.5 text-xs text-[var(--accent-red)]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="model-provider">Model Provider</Label>
            <Select
              id="model-provider"
              value={modelProvider}
              onChange={(e) => handleProviderChange(e.target.value as ModelProvider)}
            >
              <option value="gemini">Google Gemini</option>
              <option value="groq">Groq</option>
              <option value="openai">OpenAI / Compatible</option>
              <option value="ollama">Ollama (Local)</option>
              <option value="llamacpp">llama.cpp (Local)</option>
            </Select>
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
            <div className="space-y-1.5">
              <Label htmlFor="provider-base-url">
                {modelProvider === "ollama"
                  ? "Ollama Base URL"
                  : modelProvider === "llamacpp"
                  ? "llama.cpp Base URL"
                  : "OpenAI Base URL"}
              </Label>
              <Input
                id="provider-base-url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
            </div>
          )}
        </div>

        {showKeysSection && (
          <div className="space-y-3 rounded-md border border-border-variant bg-surface p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-text">
              <KeyRound className="h-3.5 w-3.5 text-subtext" />
              API Credentials (optional runtime override)
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {keyMeta && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="provider-api-key">{keyMeta.label}</Label>
                    {hasCurrentProviderKey && (
                      <Badge variant="success">
                        <Check className="h-3 w-3" /> Configured
                      </Badge>
                    )}
                  </div>
                  <Input
                    id="provider-api-key"
                    type="password"
                    value={providerApiKey}
                    onChange={(e) => setProviderApiKey(e.target.value)}
                    placeholder={
                      hasCurrentProviderKey ? "••••••••••••" : keyMeta.placeholder
                    }
                  />
                </div>
              )}

              {searchProvider === "tavily" && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="tavily-key">Tavily API Key</Label>
                    {config?.has_tavily_api_key && (
                      <Badge variant="success">
                        <Check className="h-3 w-3" /> Configured
                      </Badge>
                    )}
                  </div>
                  <Input
                    id="tavily-key"
                    type="password"
                    value={tavilyKey}
                    onChange={(e) => setTavilyKey(e.target.value)}
                    placeholder={
                      config?.has_tavily_api_key ? "••••••••••••" : "tvly-..."
                    }
                  />
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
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
