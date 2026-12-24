import * as React from "react";
import {
  AlertCircle,
  BookOpen,
  ChevronDown,
  CornerDownLeft,
  Cpu,
  FlaskConical,
  Loader2,
  Moon,
  PanelLeft,
  Pencil,
  Search,
  SlidersHorizontal,
  Sun,
  TerminalSquare,
  X,
} from "lucide-react";
import {
  Button,
  Label,
  Switch,
} from "@/components/ui";
import { Sidebar } from "@/components/Sidebar";
import { OpenResearchLogo } from "@/components/Logo";
import { EffortSelector } from "@/components/EffortSelector";
import { SettingsModal, formatModelLabel } from "@/components/SettingsModal";
import { ResearchProgress } from "@/components/ResearchProgress";
import { ReportWorkspace } from "@/components/ReportWorkspace";
import {
  clearHistory,
  fetchConfig,
  fetchHistory,
  fetchHistoryReport,
  startResearchStream,
} from "@/lib/api";
import type {
  AppConfig,
  CitationStyle,
  HistoryItem,
  ProgressEvent,
  ReasoningEffort,
  ResearchResult,
  UserSettings,
} from "@/types/research";

const USER_SETTINGS_KEY = "veritas-user-settings-v1";

function loadUserSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(USER_SETTINGS_KEY);
    return raw ? (JSON.parse(raw) as UserSettings) : {};
  } catch {
    return {};
  }
}

interface StarterCard {
  id: string;
  title: string;
  description: string;
  prompt: string;
  icon: React.ReactNode;
  cardClass: string;
  iconClass: string;
}

const STARTER_CARDS: StarterCard[] = [
  {
    id: "survey",
    title: "Survey related work",
    description:
      "Map key papers, foundational concepts, and recent breakthroughs on a topic...",
    prompt: "Comprehensive literature survey on ",
    icon: <BookOpen className="h-4 w-4" />,
    cardClass:
      "border-[#3b82f6]/30 bg-[#3b82f6]/[0.07] hover:bg-[#3b82f6]/[0.12] hover:border-[#3b82f6]/45",
    iconClass: "text-[#60a5fa]",
  },
  {
    id: "compare",
    title: "Compare competing approaches",
    description:
      "Contrast performance, assumptions, limitations, and real-world adoption...",
    prompt: "Technical comparison and trade-offs between ",
    icon: <Search className="h-4 w-4" />,
    cardClass:
      "border-[#22c55e]/30 bg-[#22c55e]/[0.07] hover:bg-[#22c55e]/[0.12] hover:border-[#22c55e]/45",
    iconClass: "text-[#4ade80]",
  },
  {
    id: "architecture",
    title: "Analyze system design",
    description:
      "Break down core components, protocols, scaling bottlenecks, and patterns...",
    prompt: "Architectural analysis and design patterns for ",
    icon: <TerminalSquare className="h-4 w-4" />,
    cardClass:
      "border-[#f59e0b]/30 bg-[#f59e0b]/[0.07] hover:bg-[#f59e0b]/[0.12] hover:border-[#f59e0b]/45",
    iconClass: "text-[#fb923c]",
  },
  {
    id: "evaluate",
    title: "Evaluate open challenges",
    description:
      "Investigate current limitations, empirical evidence, and future directions...",
    prompt: "Current limitations, empirical evidence, and outlook for ",
    icon: <FlaskConical className="h-4 w-4" />,
    cardClass:
      "border-[#a855f7]/30 bg-[#a855f7]/[0.07] hover:bg-[#a855f7]/[0.12] hover:border-[#a855f7]/45",
    iconClass: "text-[#c084fc]",
  },
];

const CITATION_OPTIONS: CitationStyle[] = ["apa", "mla", "chicago", "ieee"];

export default function App() {
  const [theme, setTheme] = React.useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("veritas-theme");
    return saved === "light" ? "light" : "dark";
  });

  const [sidebarOpen, setSidebarOpen] = React.useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [paramsOpen, setParamsOpen] = React.useState(false);

  const [config, setConfig] = React.useState<AppConfig | null>(null);
  const [userSettings, setUserSettings] = React.useState<UserSettings>(loadUserSettings);
  const [history, setHistory] = React.useState<HistoryItem[]>([]);

  // Prompt & research parameters (Breadth & Depth controls)
  const [topic, setTopic] = React.useState("");
  const [maxQueries, setMaxQueries] = React.useState(3);
  const [resultsPerQuery, setResultsPerQuery] = React.useState(3);
  const [maxSections, setMaxSections] = React.useState(8);
  const [minCredibility, setMinCredibility] = React.useState(40);
  const [citationStyle, setCitationStyle] = React.useState<CitationStyle>("apa");
  const [useCache, setUseCache] = React.useState(true);

  // Active execution & result state
  const [isRunning, setIsRunning] = React.useState(false);
  const [activeTopic, setActiveTopic] = React.useState("");
  const [events, setEvents] = React.useState<ProgressEvent[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);
  const [result, setResult] = React.useState<ResearchResult | null>(null);
  const [activeHistoryFile, setActiveHistoryFile] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const abortRef = React.useRef<AbortController | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  React.useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem("veritas-theme", theme);
  }, [theme]);

  React.useEffect(() => {
    fetchConfig()
      .then((cfg) => {
        setConfig(cfg);
        setMaxQueries(cfg.max_search_queries);
        setResultsPerQuery(cfg.max_search_results_per_query);
        setMaxSections(cfg.max_report_sections);
        setMinCredibility(cfg.min_credibility_score);
        setCitationStyle(userSettings.citation_style ?? cfg.citation_style);
      })
      .catch(() => {
        // Non-fatal on initial load
      });

    fetchHistory()
      .then(setHistory)
      .catch(() => {
        // Non-fatal
      });
  }, []);

  React.useEffect(() => {
    if (!isRunning) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  const refreshHistory = React.useCallback(async () => {
    try {
      const items = await fetchHistory();
      setHistory(items);
    } catch {
      // Ignore
    }
  }, []);

  const handleSaveSettings = (next: UserSettings) => {
    setUserSettings(next);
    try {
      localStorage.setItem(USER_SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    if (next.citation_style) {
      setCitationStyle(next.citation_style);
    }
  };

  const handleResetSettings = () => {
    setUserSettings({});
    try {
      localStorage.removeItem(USER_SETTINGS_KEY);
    } catch {
      // Ignore
    }
    if (config?.citation_style) {
      setCitationStyle(config.citation_style);
    }
  };

  const handleEffortChange = (nextEffort: ReasoningEffort) => {
    const next = { ...userSettings, reasoning_effort: nextEffort };
    setUserSettings(next);
    try {
      localStorage.setItem(USER_SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const activeEffort: ReasoningEffort =
    userSettings.reasoning_effort ?? config?.reasoning_effort ?? "low";

  const handleNewResearch = () => {
    if (isRunning) {
      abortRef.current?.abort();
    }
    setIsRunning(false);
    setActiveTopic("");
    setEvents([]);
    setResult(null);
    setActiveHistoryFile(null);
    setError(null);
    setElapsedSeconds(0);
    window.setTimeout(() => textareaRef.current?.focus(), 0);
  };

  const handleStopResearch = () => {
    abortRef.current?.abort();
    setIsRunning(false);
    setError("Research stopped by user.");
  };

  const runResearch = async (topicOverride?: string) => {
    const targetTopic = (topicOverride ?? topic).trim();
    if (!targetTopic || isRunning) return;

    if (topicOverride) setTopic(topicOverride);

    setParamsOpen(false);
    setError(null);
    setResult(null);
    setActiveHistoryFile(null);
    setEvents([]);
    setElapsedSeconds(0);
    setActiveTopic(targetTopic);
    setIsRunning(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await startResearchStream(
        {
          ...userSettings,
          topic: targetTopic,
          max_search_queries: maxQueries,
          max_search_results_per_query: resultsPerQuery,
          max_report_sections: maxSections,
          min_credibility_score: minCredibility,
          citation_style: citationStyle,
          use_cache: useCache,
        },
        {
          onInit: (t) => setActiveTopic(t),
          onProgress: (ev) => {
            setEvents((prev) => [...prev, ev]);
          },
          onComplete: (res) => {
            setResult(res);
            setIsRunning(false);
            setElapsedSeconds(Math.round(res.metrics.elapsed_seconds));
            if (res.files?.md_filename) {
              setActiveHistoryFile(res.files.md_filename);
            }
            refreshHistory();
          },
          onError: (msg) => {
            setError(msg);
            setIsRunning(false);
          },
        },
        controller.signal
      );
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err instanceof Error ? err.message : "Failed to run research.");
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handleSelectHistory = async (item: HistoryItem) => {
    if (!item.filename || !item.available || isRunning) return;
    setError(null);
    setEvents([]);
    setActiveTopic("");
    try {
      const loaded = await fetchHistoryReport(item.filename);
      setActiveHistoryFile(item.filename);
      setTopic(item.topic);
      setResult({
        topic: item.topic,
        report: loaded.content,
        plan: null,
        report_sections: [],
        key_findings: [],
        sources: [],
        metrics: {
          total_sources: item.metadata?.sources ?? 0,
          high_credibility: 0,
          medium_credibility: 0,
          low_credibility: 0,
          findings_count: item.metadata?.findings ?? 0,
          sections_count: item.metadata?.sections ?? 0,
          elapsed_seconds: item.metadata?.elapsed_seconds ?? 0,
          llm_calls: 0,
          total_input_tokens: 0,
          total_output_tokens: 0,
          total_tokens: item.metadata?.total_tokens ?? 0,
        },
        files: {
          md_filename: loaded.filename,
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load saved report.");
    }
  };

  const handleClearHistory = async () => {
    try {
      await clearHistory();
      setHistory([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear history.");
    }
  };

  const cycleCitationStyle = () => {
    const idx = CITATION_OPTIONS.indexOf(citationStyle);
    setCitationStyle(CITATION_OPTIONS[(idx + 1) % CITATION_OPTIONS.length]);
  };

  const showWorkspace = isRunning || events.length > 0 || result !== null;

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background text-text">
      {/* Slim Top Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border-variant bg-canvas px-4">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-subtext hover:bg-surface hover:text-text transition-colors cursor-pointer"
            aria-label="Toggle sidebar"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-2">
            <OpenResearchLogo className="h-5 w-5 shrink-0" />
            <span className="text-[14px] font-semibold tracking-tight text-text">
              VeritasAI
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-subtext hover:bg-surface hover:text-text transition-colors cursor-pointer"
          aria-label="Toggle theme"
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          open={sidebarOpen}
          onCloseMobile={() => setSidebarOpen(false)}
          history={history}
          activeFilename={activeHistoryFile}
          onNewResearch={handleNewResearch}
          onSelectHistory={handleSelectHistory}
          onClearHistory={handleClearHistory}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
          {!showWorkspace ? (
            <div className="flex flex-1 flex-col overflow-y-auto">
              {/* Centered Logo + Heading + 2x2 Starter Cards */}
              <div className="flex flex-1 flex-col items-center justify-center px-4 py-8 sm:px-8">
                <div className="w-full max-w-3xl space-y-7">
                  {error && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] px-4 py-3 text-[13px] text-[var(--accent-red)]">
                      <div className="flex items-center gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>{error}</span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setSettingsOpen(true)}
                      >
                        Settings
                      </Button>
                    </div>
                  )}

                  <div className="flex flex-col items-center text-center space-y-4">
                    <OpenResearchLogo className="h-10 w-10 rounded-lg" />
                    <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-text">
                      What should we research?
                    </h1>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    {STARTER_CARDS.map((card) => (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => {
                          setTopic(card.prompt);
                          textareaRef.current?.focus();
                        }}
                        className={`group relative flex flex-col justify-between rounded-xl border p-4 sm:p-5 text-left transition-colors cursor-pointer ${card.cardClass}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className={card.iconClass}>{card.icon}</span>
                            <span className="text-[15px] font-semibold text-text">
                              {card.title}
                            </span>
                          </div>
                          <Pencil className="h-3.5 w-3.5 text-subtext opacity-70 group-hover:opacity-100 group-hover:text-text transition-opacity" />
                        </div>
                        <p className="mt-2 text-[13.5px] leading-snug text-subtext">
                          {card.description}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Bottom-Docked Slim Composer matching OpenResearch */}
              <div className="mx-auto w-full max-w-3xl px-4 pb-5 pt-2">
                {paramsOpen && (
                  <div className="mb-2.5 rounded-xl border border-border bg-panel p-4 shadow-[0_12px_32px_rgba(0,0,0,0.28)]">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-[13px] font-semibold text-text">
                        Research Parameters
                      </span>
                      <button
                        type="button"
                        onClick={() => setParamsOpen(false)}
                        className="rounded p-0.5 text-subtext hover:text-text cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label>Breadth (Queries)</Label>
                          <span className="font-mono text-[13px] text-subtext tabular-nums">
                            {maxQueries}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={8}
                          value={maxQueries}
                          onChange={(e) => setMaxQueries(Number(e.target.value))}
                          className="w-full accent-primary cursor-pointer"
                        />
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label>Results per Query</Label>
                          <span className="font-mono text-[13px] text-subtext tabular-nums">
                            {resultsPerQuery}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={10}
                          value={resultsPerQuery}
                          onChange={(e) => setResultsPerQuery(Number(e.target.value))}
                          className="w-full accent-primary cursor-pointer"
                        />
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label>Depth (Sections)</Label>
                          <span className="font-mono text-[13px] text-subtext tabular-nums">
                            {maxSections}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={12}
                          value={maxSections}
                          onChange={(e) => setMaxSections(Number(e.target.value))}
                          className="w-full accent-primary cursor-pointer"
                        />
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label>Min Credibility</Label>
                          <span className="font-mono text-[13px] text-subtext tabular-nums">
                            {minCredibility}/100
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={90}
                          step={5}
                          value={minCredibility}
                          onChange={(e) => setMinCredibility(Number(e.target.value))}
                          className="w-full accent-primary cursor-pointer"
                        />
                      </div>

                      <div className="flex items-center justify-between rounded-md border border-border-variant bg-background px-3.5 py-2.5 sm:col-span-2">
                        <div>
                          <Label htmlFor="cache-switch">7-Day Cache</Label>
                          <p className="mt-0.5 text-xs text-subtext">
                            Reuse matching cached reports
                          </p>
                        </div>
                        <Switch
                          id="cache-switch"
                          checked={useCache}
                          onCheckedChange={setUseCache}
                        />
                      </div>
                    </div>
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runResearch();
                  }}
                  className="rounded-xl border border-border-variant bg-canvas"
                >
                  <div className="flex items-center gap-2.5 rounded-xl border border-border bg-panel px-3.5 py-2 focus-within:border-subtext transition-colors">
                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      onKeyDown={(e) => {
                        if (
                          e.key === "Enter" &&
                          (!e.shiftKey || e.metaKey || e.ctrlKey)
                        ) {
                          e.preventDefault();
                          runResearch();
                        }
                      }}
                      placeholder="Describe what to research, compare, or verify..."
                      className="min-h-[26px] max-h-32 flex-1 resize-none bg-transparent py-0.5 text-[14px] leading-6 text-text outline-none placeholder:text-muted"
                    />

                    <button
                      type="submit"
                      disabled={!topic.trim() || isRunning}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#a97c79] text-[#181818] hover:bg-primary hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      aria-label="Start research"
                      title="Start research (Enter)"
                    >
                      {isRunning ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CornerDownLeft className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-between px-3.5 py-2 text-[13.5px] text-subtext">
                    <button
                      type="button"
                      onClick={cycleCitationStyle}
                      className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 hover:bg-surface hover:text-text transition-colors cursor-pointer"
                      title="Cycle citation format"
                    >
                      <BookOpen className="h-4 w-4" />
                      <span className="font-medium uppercase">{citationStyle}</span>
                    </button>

                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      {(userSettings.model_name || config?.model_name) && (
                        <button
                          type="button"
                          onClick={() => setSettingsOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded px-2 py-1 hover:bg-surface hover:text-text transition-colors cursor-pointer"
                        >
                          <Cpu className="h-4 w-4" />
                          <span className="max-w-[220px] truncate text-[13.5px] font-medium">
                            {formatModelLabel(userSettings.model_name || config?.model_name || "")}
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                        </button>
                      )}
                      <EffortSelector
                        value={activeEffort}
                        onChange={handleEffortChange}
                        placement="top"
                        variant="composer"
                      />
                      <button
                        type="button"
                        onClick={() => setParamsOpen((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 hover:bg-surface hover:text-text transition-colors cursor-pointer"
                      >
                        <SlidersHorizontal className="h-4 w-4" />
                        <span className="tabular-nums">
                          {maxQueries}q · {maxSections}s
                        </span>
                        <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          ) : (
            <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 lg:px-12">
              <div className="mx-auto max-w-5xl space-y-5">
                {error && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] px-4 py-3 text-[13px] text-[var(--accent-red)]">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        <p className="font-semibold">Research Error</p>
                        <p className="opacity-90">{error}</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setSettingsOpen(true)}
                    >
                      Open Settings
                    </Button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium uppercase tracking-wider text-subtext">
                      Research Session
                    </p>
                    <h1 className="text-2xl font-semibold tracking-[-0.025em] sm:text-3xl break-words text-text">
                      {result?.topic || activeTopic}
                    </h1>
                  </div>
                  {!isRunning && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleNewResearch}
                    >
                      New Research
                    </Button>
                  )}
                </div>

                {(isRunning || events.length > 0) && (
                  <ResearchProgress
                    topic={activeTopic}
                    isRunning={isRunning}
                    events={events}
                    elapsedSeconds={elapsedSeconds}
                    onStop={handleStopResearch}
                  />
                )}

                {result && <ReportWorkspace result={result} />}
              </div>
            </main>
          )}
        </div>
      </div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        serverConfig={config}
        userSettings={userSettings}
        onSave={handleSaveSettings}
        onReset={handleResetSettings}
      />
    </div>
  );
}
