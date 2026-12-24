import * as React from "react";
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Globe,
  RotateCcw,
} from "lucide-react";
import { Button, Dialog, Input, Label, cn, useDismissable } from "@/components/ui";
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
      { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6", tag: "Stable" },
    ],
    defaultFastModel: "claude-haiku-5-5",
    keyField: "anthropic_api_key",
    envVar: "ANTHROPIC_API_KEY",
  },
  {
    id: "openai",
    label: "OpenAI",
    icon: <OpenAIIcon className="h-4 w-4 shrink-0" />,
    models: [
      { id: "gpt-6.2-sol", label: "GPT-6.2 Sol", tag: "Balanced" },
      { id: "gpt-6.3-astra", label: "GPT-6.3 Astra", tag: "Flagship" },
      { id: "gpt-6-luna", label: "GPT-6 Luna", tag: "Fast" },
      { id: "gpt-5.4", label: "GPT-5.4", tag: "Stable" },
      { id: "gpt-5.4-mini", label: "GPT-5.4 Mini", tag: "Mini" },
    ],
    defaultFastModel: "gpt-6-luna",
    keyField: "openai_api_key",
    envVar: "OPENAI_API_KEY",
  },
  {
    id: "gemini",
    label: "Gemini",
    icon: <GeminiIcon className="h-4 w-4 shrink-0" />,
    models: [
      { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash", tag: "Balanced" },
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", tag: "Latest" },
      { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro", tag: "Reasoning" },
      { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite", tag: "Lite" },
    ],
    defaultFastModel: "gemini-3.5-flash-lite",
    keyField: "google_api_key",
    envVar: "GEMINI_API_KEY",
  },
  {
    id: "groq",
    label: "Groq",
    icon: <GroqIcon className="h-4 w-4 shrink-0" />,
    models: [
      { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B", tag: "Fast" },
      { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B", tag: "Large" },
      { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B", tag: "Reliable" },
    ],
    defaultFastModel: "openai/gpt-oss-20b",
    keyField: "groq_api_key",
    envVar: "GROQ_API_KEY",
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

export function getSupportedEfforts(
  provider: ModelProvider,
  modelName: string
): ReasoningEffort[] {
  const lower = modelName.trim().toLowerCase();
  if (provider === "anthropic") return [];
  if (provider === "openai") {
    return lower.startsWith("gpt-5") ||
      lower.startsWith("gpt-6") ||
      lower.startsWith("o1") ||
      lower.startsWith("o3") ||
      lower.startsWith("o4")
      ? ["low", "medium", "high", "xhigh"]
      : [];
  }
  if (provider === "groq") {
    if (lower.includes("gpt-oss")) return ["low", "medium", "high"];
    if (lower.includes("qwen3")) return ["low", "medium", "high", "xhigh"];
    return [];
  }
  if (provider === "gemini") {
    return lower.includes("gemini-3") ? ["low", "medium", "high", "xhigh"] : [];
  }
  return [];
}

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
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  const closePicker = React.useCallback(() => setOpen(false), []);
  useDismissable(containerRef, open, closePicker);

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
            {activePreset ? activePreset.label : formatModelLabel(value)}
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
              const selected = preset.id === value;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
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
          </div>
        </div>
      )}
    </div>
  );
}

function CredentialRow({
  icon,
  name,
  envVar,
  value,
  visible,
  onToggleVisible,
  onChange,
}: {
  icon: React.ReactNode;
  name: string;
  envVar: string;
  value: string;
  visible: boolean;
  onToggleVisible: () => void;
  onChange: (next: string) => void;
}) {
  const saved = Boolean(value.trim());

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
            style={{ backgroundColor: saved ? "#5eb64c" : "#737373" }}
          />
          {saved ? "Saved" : "Required"}
        </span>
      </div>
      <div className="relative">
        <Input
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={`Enter ${envVar}`}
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
  const [modelName, setModelName] = React.useState("gemini-3.6-flash");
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

  React.useEffect(() => {
    if (!open) return;
    const rawProv = userSettings.model_provider ?? serverConfig?.model_provider ?? "gemini";
    const prov = PROVIDERS.some((p) => p.id === rawProv) ? rawProv : "gemini";
    const meta = PROVIDERS.find((p) => p.id === prov) ?? PROVIDERS[0];
    setModelProvider(prov);
    const savedPrimary = userSettings.model_name ?? serverConfig?.model_name ?? meta.models[0].id;
    const savedSum =
      userSettings.summarization_model ?? serverConfig?.summarization_model ?? meta.defaultFastModel;
    // Preserve custom user/env model IDs unless they belong to a different provider preset list.
    const belongsToOtherProvider = PROVIDERS.some(
      (p) => p.id !== prov && p.models.some((m) => m.id === savedPrimary)
    );
    const sumBelongsToOtherProvider = PROVIDERS.some(
      (p) => p.id !== prov && p.models.some((m) => m.id === savedSum)
    );
    setModelName(belongsToOtherProvider ? meta.models[0].id : savedPrimary);
    setSummarizationModel(sumBelongsToOtherProvider ? meta.defaultFastModel : savedSum);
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
  }, [open, serverConfig, userSettings]);

  const activeProvider = PROVIDERS.find((p) => p.id === modelProvider) ?? PROVIDERS[0];
  const supportedEfforts = getSupportedEfforts(modelProvider, modelName);

  const handleProviderChange = (next: ModelProvider) => {
    setModelProvider(next);
    const meta = PROVIDERS.find((p) => p.id === next);
    if (meta) {
      const nextModel = meta.models[0].id;
      setModelName(nextModel);
      setSummarizationModel(meta.defaultFastModel);
      const nextEfforts = getSupportedEfforts(next, nextModel);
      if (nextEfforts.length > 0 && !nextEfforts.includes(reasoningEffort)) {
        setReasoningEffort(nextEfforts[nextEfforts.length - 1]);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedEffort =
      supportedEfforts.length === 0
        ? undefined
        : supportedEfforts.includes(reasoningEffort)
        ? reasoningEffort
        : supportedEfforts[0];
    onSave({
      ...userSettings,
      model_provider: modelProvider,
      model_name: modelName.trim() || activeProvider.models[0].id,
      summarization_model: summarizationModel.trim() || activeProvider.defaultFastModel,
      reasoning_effort: resolvedEffort,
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

  return (
    <Dialog
      open={open}
      onClose={onClose}
      className="max-w-xl"
      title="Settings"
      description="API keys and preferences are saved locally in your browser."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Segmented Cloud Provider Bar */}
        <div className="space-y-1.5">
          <Label>AI Provider</Label>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-border-variant bg-background p-1 sm:grid-cols-4">
            {PROVIDERS.map((prov) => {
              const selected = modelProvider === prov.id;
              const ready = Boolean(apiKeys[prov.keyField].trim());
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
              supportedEfforts={supportedEfforts}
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
          <Label>API Keys</Label>

          <div className="space-y-2">
            <CredentialRow
              icon={activeProvider.icon}
              name={activeProvider.label}
              envVar={activeProvider.envVar}
              value={apiKeys[activeProvider.keyField]}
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
                value={apiKeys.tavily_api_key}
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
