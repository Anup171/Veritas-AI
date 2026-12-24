import * as React from "react";
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  FileCode2,
  Globe,
  RotateCcw,
} from "lucide-react";
import { Button, Dialog, Input, Label, cn } from "@/components/ui";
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

function TavilyIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="#38BDF8" strokeWidth="2" />
      <path d="M8 9h8M12 9v7" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

interface ModelPreset {
  id: string;
  label: string;
  tag: string;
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
  models: ModelPreset[];
  defaultFastModel: string;
  keyField: Exclude<CloudKeyField, "tavily_api_key">;
  envVar: string;
  keyPlaceholder: string;
  hasKeyFlag: keyof AppConfig;
}

const PROVIDERS: ProviderMeta[] = [
  {
    id: "anthropic",
    label: "Anthropic",
    icon: <AnthropicIcon className="h-4 w-4 shrink-0 text-[#D97757]" />,
    models: [
      { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", tag: "Balanced" },
      { id: "claude-opus-5-6", label: "Claude Opus 5.6", tag: "Flagship" },
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", tag: "Fast" },
    ],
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
    models: [
      { id: "gpt-6.2-sol", label: "GPT-6.2 Sol", tag: "Balanced" },
      { id: "gpt-6.3-astra", label: "GPT-6.3 Astra", tag: "Flagship" },
      { id: "gpt-6-luna", label: "GPT-6 Luna", tag: "Fast" },
    ],
    defaultFastModel: "gpt-6-luna",
    keyField: "openai_api_key",
    envVar: "OPENAI_API_KEY",
    keyPlaceholder: "sk-...",
    hasKeyFlag: "has_openai_api_key",
  },
  {
    id: "gemini",
    label: "Gemini",
    icon: <GeminiIcon className="h-4 w-4 shrink-0" />,
    models: [
      { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash", tag: "Balanced" },
      { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash", tag: "Next" },
      { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro", tag: "Reasoning" },
      { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite", tag: "Lite" },
    ],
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
    models: [
      { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B", tag: "Fast" },
      { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B", tag: "Large" },
    ],
    defaultFastModel: "openai/gpt-oss-20b",
    keyField: "groq_api_key",
    envVar: "GROQ_API_KEY",
    keyPlaceholder: "gsk_...",
    hasKeyFlag: "has_groq_api_key",
  },
];

const CITATION_FORMATS: Array<{ id: CitationStyle; label: string }> = [
  { id: "apa", label: "APA" },
  { id: "mla", label: "MLA" },
  { id: "chicago", label: "Chicago" },
  { id: "ieee", label: "IEEE" },
];

const MODEL_LABELS = new Map<string, string>(
  PROVIDERS.flatMap((p) => p.models.map((m) => [m.id, m.label] as const))
);

export function formatModelLabel(modelId: string): string {
  const known = MODEL_LABELS.get(modelId);
  if (known) return known;
  return modelId.includes("/") ? modelId.split("/").slice(1).join("/") : modelId;
}

function ModelPicker({
  id,
  label,
  providerIcon,
  value,
  presets,
  onChange,
}: {
  id: string;
  label: string;
  providerIcon: React.ReactNode;
  value: string;
  presets: ModelPreset[];
  onChange: (next: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [customMode, setCustomMode] = React.useState(() => !presets.some((m) => m.id === value));
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setCustomMode(!presets.some((m) => m.id === value));
  }, [presets, value]);

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const activePreset = presets.find((m) => m.id === value);

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex h-9.5 w-full items-center justify-between gap-2 rounded-md border bg-background px-3 text-sm text-text transition-colors cursor-pointer outline-none",
          open ? "border-text" : "border-border hover:border-subtext/60"
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          {providerIcon}
          <span className="truncate font-medium">
            {activePreset ? activePreset.label : customMode ? "Custom Model" : formatModelLabel(value)}
          </span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-subtext opacity-70" />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={label}
          className="absolute left-0 top-full z-50 mt-1.5 w-full min-w-[210px] rounded-xl border border-border bg-panel p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
        >
          <div className="px-2.5 py-1 text-[12.5px] font-medium text-subtext">
            {label}
          </div>
          <div className="space-y-0.5">
            {presets.map((preset) => {
              const selected = !customMode && preset.id === value;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    setCustomMode(false);
                    onChange(preset.id);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[13.5px] transition-colors cursor-pointer",
                    selected
                      ? "bg-surface text-text font-medium"
                      : "text-text/90 hover:bg-surface/70 hover:text-text"
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate">{preset.label}</span>
                    <span className="rounded bg-background/80 px-1.5 py-0.5 text-[11.5px] text-subtext border border-border-variant">
                      {preset.tag}
                    </span>
                  </span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-text" />}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setCustomMode(true);
                setOpen(false);
              }}
              className={cn(
                "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] transition-colors cursor-pointer",
                customMode
                  ? "bg-surface text-text font-medium"
                  : "text-subtext hover:bg-surface/70 hover:text-text"
              )}
            >
              <span>Custom model ID...</span>
              {customMode && <Check className="h-3.5 w-3.5 shrink-0 text-text" />}
            </button>
          </div>
        </div>
      )}

      {customMode && (
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Enter exact API model ID"
          className="font-mono text-xs"
        />
      )}
    </div>
  );
}

function CredentialRow({
  icon,
  name,
  envVar,
  placeholder,
  value,
  serverConfigured,
  visible,
  onToggleVisible,
  onChange,
}: {
  icon: React.ReactNode;
  name: string;
  envVar: string;
  placeholder: string;
  value: string;
  serverConfigured: boolean;
  visible: boolean;
  onToggleVisible: () => void;
  onChange: (next: string) => void;
}) {
  const statusLabel = value
    ? "Saved"
    : serverConfigured
    ? "Server active"
    : "Not set";
  const statusColor = value || serverConfigured ? "#5eb64c" : "#737373";

  return (
    <div className="rounded-lg border border-border-variant bg-background p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {icon}
          <span className="text-[13.5px] font-medium text-text">{name}</span>
          <span className="font-mono text-[12px] text-muted">{envVar}</span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border-variant bg-panel px-2 py-0.5 text-[12px] font-medium text-subtext">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: statusColor }}
          />
          {statusLabel}
        </span>
      </div>
      <div className="relative">
        <Input
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={
            serverConfigured
              ? `${placeholder} (optional override)`
              : `Paste ${envVar} (${placeholder})`
          }
          className="h-9 border-border-variant bg-panel pr-9 font-mono text-[13px]"
        />
        <button
          type="button"
          onClick={onToggleVisible}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-subtext hover:text-text cursor-pointer"
          aria-label={`Toggle ${name} key visibility`}
        >
          {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
      </div>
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
    const rawProv = userSettings.model_provider ?? serverConfig?.model_provider ?? "gemini";
    const prov = PROVIDERS.some((p) => p.id === rawProv) ? rawProv : "gemini";
    const meta = PROVIDERS.find((p) => p.id === prov) ?? PROVIDERS[0];
    setModelProvider(prov);
    setModelName(userSettings.model_name ?? serverConfig?.model_name ?? meta.models[0].id);
    setSummarizationModel(
      userSettings.summarization_model ?? serverConfig?.summarization_model ?? meta.defaultFastModel
    );
    setReasoningEffort(userSettings.reasoning_effort ?? serverConfig?.reasoning_effort ?? "low");
    setSearchProvider(userSettings.search_provider ?? serverConfig?.search_provider ?? "duckduckgo");
    setCitationStyle(userSettings.citation_style ?? serverConfig?.citation_style ?? "apa");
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
      setModelName(meta.models[0].id);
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
      model_name: modelName.trim() || activeProvider.models[0].id,
      summarization_model: summarizationModel.trim() || activeProvider.defaultFastModel,
      reasoning_effort: reasoningEffort,
      search_provider: searchProvider,
      citation_style: citationStyle,
      anthropic_api_key: apiKeys.anthropic_api_key.trim() || undefined,
      openai_api_key: apiKeys.openai_api_key.trim() || undefined,
      google_api_key: apiKeys.google_api_key.trim() || undefined,
      groq_api_key: apiKeys.groq_api_key.trim() || undefined,
      tavily_api_key: apiKeys.tavily_api_key.trim() || undefined,
    });
    onClose();
  };

  const activeServerKeyConfigured = Boolean(serverConfig?.[activeProvider.hasKeyFlag]);
  const tavilyServerConfigured = Boolean(serverConfig?.has_tavily_api_key);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      className="max-w-xl"
      title="Settings"
      description="Saved in your browser (localStorage) and sent per request."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Segmented Cloud Provider Bar */}
        <div className="space-y-1.5">
          <Label>AI Provider</Label>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-border-variant bg-background p-1 sm:grid-cols-4">
            {PROVIDERS.map((prov) => {
              const selected = modelProvider === prov.id;
              const ready = Boolean(apiKeys[prov.keyField] || serverConfig?.[prov.hasKeyFlag]);
              return (
                <button
                  key={prov.id}
                  type="button"
                  onClick={() => handleProviderChange(prov.id)}
                  className={cn(
                    "relative inline-flex h-8.5 items-center justify-center gap-2 rounded-lg px-2.5 text-[13px] font-medium transition-colors cursor-pointer",
                    selected
                      ? "bg-surface text-text shadow-xs"
                      : "text-subtext hover:text-text"
                  )}
                >
                  {prov.icon}
                  <span>{prov.label}</span>
                  {ready && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#5eb64c]"
                      title={`${prov.label} key ready`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Model Popovers */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <ModelPicker
            id="model-name"
            label="Primary Model"
            providerIcon={activeProvider.icon}
            value={modelName}
            presets={activeProvider.models}
            onChange={setModelName}
          />

          <ModelPicker
            id="sum-model"
            label="Summarizer"
            providerIcon={activeProvider.icon}
            value={summarizationModel}
            presets={activeProvider.models}
            onChange={setSummarizationModel}
          />
        </div>

        {/* Search & Effort Row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Search Engine</Label>
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-border-variant bg-background p-0.5">
              <button
                type="button"
                onClick={() => setSearchProvider("duckduckgo")}
                className={cn(
                  "inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-[13px] font-medium transition-colors cursor-pointer",
                  searchProvider === "duckduckgo"
                    ? "bg-surface text-text"
                    : "text-subtext hover:text-text"
                )}
              >
                <Globe className="h-3.5 w-3.5 text-[#f59e0b]" />
                <span>DuckDuckGo</span>
              </button>
              <button
                type="button"
                onClick={() => setSearchProvider("tavily")}
                className={cn(
                  "inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-[13px] font-medium transition-colors cursor-pointer",
                  searchProvider === "tavily"
                    ? "bg-surface text-text"
                    : "text-subtext hover:text-text"
                )}
              >
                <TavilyIcon className="h-3.5 w-3.5" />
                <span>Tavily</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reasoning-effort">Reasoning Effort</Label>
            <EffortSelector
              id="reasoning-effort"
              value={reasoningEffort}
              onChange={setReasoningEffort}
              placement="top"
              variant="field"
            />
          </div>
        </div>

        {/* Segmented Citation Style */}
        <div className="space-y-1.5">
          <Label>Citation Format</Label>
          <div className="grid grid-cols-4 gap-1 rounded-lg border border-border-variant bg-background p-0.5">
            {CITATION_FORMATS.map((fmt) => {
              const selected = citationStyle === fmt.id;
              return (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => setCitationStyle(fmt.id)}
                  className={cn(
                    "h-8 rounded-md text-[13px] font-medium transition-colors cursor-pointer",
                    selected
                      ? "bg-surface text-text"
                      : "text-subtext hover:text-text"
                  )}
                >
                  {fmt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Credentials */}
        <div className="space-y-2.5 border-t border-border-variant pt-3.5">
          <div className="flex items-center justify-between">
            <Label>API Keys (.env)</Label>
            <button
              type="button"
              onClick={() => setEnvPasteOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border-variant bg-background px-2.5 py-1 text-[12.5px] font-medium text-subtext hover:border-border hover:text-text transition-colors cursor-pointer"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              {envPasteOpen ? "Close" : "Paste .env"}
            </button>
          </div>

          {envPasteOpen && (
            <div className="space-y-2 rounded-lg border border-border-variant bg-background p-2.5">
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

          <div className="space-y-2">
            <CredentialRow
              icon={activeProvider.icon}
              name={activeProvider.label}
              envVar={activeProvider.envVar}
              placeholder={activeProvider.keyPlaceholder}
              value={apiKeys[activeProvider.keyField]}
              serverConfigured={activeServerKeyConfigured}
              visible={Boolean(visibleKeys[activeProvider.keyField])}
              onToggleVisible={() =>
                setVisibleKeys((prev) => ({
                  ...prev,
                  [activeProvider.keyField]: !prev[activeProvider.keyField],
                }))
              }
              onChange={(val) =>
                setApiKeys((prev) => ({
                  ...prev,
                  [activeProvider.keyField]: val,
                }))
              }
            />

            {searchProvider === "tavily" && (
              <CredentialRow
                icon={<TavilyIcon className="h-4 w-4 shrink-0" />}
                name="Tavily"
                envVar="TAVILY_API_KEY"
                placeholder="tvly-..."
                value={apiKeys.tavily_api_key}
                serverConfigured={tavilyServerConfigured}
                visible={Boolean(visibleKeys.tavily_api_key)}
                onToggleVisible={() =>
                  setVisibleKeys((prev) => ({
                    ...prev,
                    tavily_api_key: !prev.tavily_api_key,
                  }))
                }
                onChange={(val) =>
                  setApiKeys((prev) => ({
                    ...prev,
                    tavily_api_key: val,
                  }))
                }
              />
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border-variant pt-3.5">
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
