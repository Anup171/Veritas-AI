import * as React from "react";
import {
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  Cpu,
  Database,
  FileText,
  FlaskConical,
  Globe,
  Loader2,
  Moon,
  PanelLeft,
  Pencil,
  Search,
  Settings,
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
import { SettingsModal } from "@/components/SettingsModal";
import { ResearchProgress } from "@/components/ResearchProgress";
import { ReportWorkspace } from "@/components/ReportWorkspace";
import {
  clearHistory,
  fetchConfig,
  fetchHistory,
  fetchHistoryReport,
  startResearchStream,
  updateConfig,
} from "@/lib/api";
import type {
  AppConfig,
  CitationStyle,
  ConfigUpdatePayload,
  HistoryItem,
  ProgressEvent,
  ResearchResult,
} from "@/types/research";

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
    id: "quantum",
    title: "Survey quantum error correction",
    description:
      "Compare surface codes, LDPC codes, and fault-tolerant milestones in 2025...",
    prompt: "Future of quantum computing and error correction in 2025",
    icon: <BookOpen className="h-4 w-4" />,
    cardClass:
      "border-[#3b82f6]/30 bg-[#3b82f6]/[0.07] hover:bg-[#3b82f6]/[0.12] hover:border-[#3b82f6]/45",
    iconClass: "text-[#60a5fa]",
  },
  {
    id: "agents",
    title: "Analyze multi-agent orchestration",
    description:
      "Examine planner-executor loops, tool protocols, memory, and reliability...",
    prompt: "Multi-agent AI architectures and autonomous workflow orchestration",
    icon: <Search className="h-4 w-4" />,
    cardClass:
      "border-[#22c55e]/30 bg-[#22c55e]/[0.07] hover:bg-[#22c55e]/[0.12] hover:border-[#22c55e]/45",
    iconClass: "text-[#4ade80]",
  },
  {
    id: "storage",
    title: "Evaluate grid-scale storage",
    description:
      "Compare LFP, sodium-ion, and flow batteries for renewable grid integration...",
    prompt: "Emerging grid-scale battery storage technologies",
    icon: <TerminalSquare className="h-4 w-4" />,
    cardClass:
      "border-[#f59e0b]/30 bg-[#f59e0b]/[0.07] hover:bg-[#f59e0b]/[0.12] hover:border-[#f59e0b]/45",
    iconClass: "text-[#fb923c]",
  },
  {
    id: "zerotrust",
    title: "Explore zero-trust patterns",
    description:
      "Assess mTLS, workload identity, and policy enforcement in microservices...",
    prompt: "Zero-trust security patterns for modern microservices",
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
        setCitationStyle(cfg.citation_style);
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

  const handleSaveConfig = async (payload: ConfigUpdatePayload) => {
    const updated = await updateConfig(payload);
    setConfig(updated);
    setCitationStyle(updated.citation_style);
  };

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
          html_filename: loaded.html_filename ?? undefined,
          txt_filename: loaded.txt_filename ?? undefined,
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
      {/* Slim Top Title Bar matching OpenResearch desktop window */}
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-border-variant bg-canvas px-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-subtext hover:bg-surface hover:text-text transition-colors cursor-pointer"
            aria-label="Toggle sidebar"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-2">
            <OpenResearchLogo className="h-4.5 w-4.5 shrink-0" />
            <span className="text-[13px] font-semibold tracking-tight text-text">
              VeritasAI
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs text-subtext hover:bg-surface hover:text-text transition-colors cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Settings</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-subtext hover:bg-surface hover:text-text transition-colors cursor-pointer"
            aria-label="Toggle theme"
          >
            {theme === "dark" ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </header>

      {/* Main 3-Region Body */}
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
          config={config}
        />

        {/* Center Canvas + Floating Right Workspace Panel */}
        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
          {!showWorkspace ? (
            /* Empty / Home Dashboard matching OpenResearch screenshot */
            <div className="relative flex flex-1 flex-col overflow-y-auto">
              {/* Floating Right Workspace Card (top-right, matching OpenResearch) */}
              <aside className="hidden xl:block absolute top-4 right-4 z-10 w-56 rounded-xl border border-border bg-panel p-3 text-xs">
                <p className="px-1.5 pb-2 text-[11px] font-medium text-subtext">
                  Workspace
                </p>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-text hover:bg-surface transition-colors cursor-pointer"
                  >
                    <Globe className="h-3.5 w-3.5 text-subtext" />
                    <span className="truncate">
                      {config?.search_provider === "tavily" ? "Tavily Search" : "DuckDuckGo"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={cycleCitationStyle}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-text hover:bg-surface transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <BookOpen className="h-3.5 w-3.5 text-subtext" />
                      <span>Citations</span>
                    </span>
                    <span className="font-mono text-[11px] uppercase text-subtext">
                      {citationStyle}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setParamsOpen((v) => !v)}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-text hover:bg-surface transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-subtext" />
                      <span>Parameters</span>
                    </span>
                    <span className="font-mono text-[11px] text-subtext tabular-nums">
                      {maxQueries}q · {maxSections}s
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left text-text hover:bg-surface transition-colors cursor-pointer"
                  >
                    <Cpu className="mt-0.5 h-3.5 w-3.5 shrink-0 text-subtext" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">
                        {config ? config.model_provider : "Default model"}
                      </p>
                      <p className="truncate font-mono text-[11px] text-subtext">
                        {config ? config.model_name : "Configure"}
                      </p>
                    </div>
                  </button>
                </div>

                <div className="my-2.5 border-t border-border-variant" />

                <p className="px-1.5 pb-1.5 text-[11px] font-medium text-subtext">
                  Session Store
                </p>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => setUseCache((v) => !v)}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-text hover:bg-surface transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Database className="h-3.5 w-3.5 text-subtext" />
                      <span>7-Day Cache</span>
                    </span>
                    <span className="text-[11px] text-subtext">
                      {useCache ? "On" : "Off"}
                    </span>
                  </button>
                  <div className="flex items-center justify-between rounded-md px-2 py-1.5 text-text">
                    <span className="flex items-center gap-2.5">
                      <FileText className="h-3.5 w-3.5 text-subtext" />
                      <span>Reports</span>
                    </span>
                    <span className="font-mono text-[11px] text-subtext tabular-nums">
                      {history.length}
                    </span>
                  </div>
                </div>
              </aside>

              {/* Centered Logo + Heading + 2x2 Colored Prompt Cards */}
              <div className="flex flex-1 flex-col items-center justify-center px-4 py-8 sm:px-8">
                <div className="w-full max-w-[660px] space-y-6">
                  {error && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] px-3.5 py-2.5 text-xs text-[var(--accent-red)]">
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
                    <OpenResearchLogo className="h-9 w-9 rounded-lg" />
                    <h1 className="text-3xl sm:text-[34px] font-semibold tracking-[-0.025em] text-text">
                      What should we research?
                    </h1>
                  </div>

                  {/* 2x2 Tinted Starter Cards matching OpenResearch */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {STARTER_CARDS.map((card) => (
                      <div
                        key={card.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => runResearch(card.prompt)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            runResearch(card.prompt);
                          }
                        }}
                        className={`group relative flex flex-col justify-between rounded-xl border p-4 text-left transition-colors cursor-pointer ${card.cardClass}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className={card.iconClass}>{card.icon}</span>
                            <span className="text-[13.5px] font-semibold text-text">
                              {card.title}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setTopic(card.prompt);
                              textareaRef.current?.focus();
                            }}
                            className="rounded p-0.5 text-subtext opacity-70 hover:opacity-100 hover:text-text transition-opacity cursor-pointer"
                            aria-label={`Edit "${card.title}" in prompt`}
                            title="Load into prompt to edit"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="mt-2 line-clamp-1 text-xs text-subtext">
                          {card.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Bottom-Docked Composer Bar matching OpenResearch */}
              <div className="mx-auto w-full max-w-[740px] px-4 pb-5 pt-2">
                {/* Parameters Popover Drawer (toggled by pill above composer) */}
                {paramsOpen && (
                  <div className="mb-2.5 rounded-xl border border-border bg-panel p-4 shadow-[0_12px_32px_rgba(0,0,0,0.28)]">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-xs font-semibold text-text">
                        Research Parameters
                      </span>
                      <button
                        type="button"
                        onClick={() => setParamsOpen(false)}
                        className="rounded p-0.5 text-subtext hover:text-text cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label>Breadth (Queries)</Label>
                          <span className="font-mono text-xs text-subtext tabular-nums">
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

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label>Results per Query</Label>
                          <span className="font-mono text-xs text-subtext tabular-nums">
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

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label>Depth (Sections)</Label>
                          <span className="font-mono text-xs text-subtext tabular-nums">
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

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label>Min Credibility</Label>
                          <span className="font-mono text-xs text-subtext tabular-nums">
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

                      <div className="flex items-center justify-between rounded-md border border-border-variant bg-background px-3 py-2 sm:col-span-2">
                        <div>
                          <Label htmlFor="cache-switch">7-Day Cache</Label>
                          <p className="mt-0.5 text-[11px] text-subtext">
                            Reuse matching reports ({citationStyle.toUpperCase()})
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

                {/* Pill above composer matching "📁 Sample ⌄" */}
                <div className="mb-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setParamsOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-panel px-2.5 py-1 text-xs font-medium text-text hover:bg-surface transition-colors cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-subtext" />
                    <span>
                      {maxQueries} queries · {maxSections} sections
                    </span>
                    {paramsOpen ? (
                      <ChevronUp className="h-3 w-3 text-subtext" />
                    ) : (
                      <ChevronDown className="h-3 w-3 text-subtext" />
                    )}
                  </button>
                </div>

                {/* Main Composer Box */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runResearch();
                  }}
                  className="rounded-xl border border-border bg-panel px-3.5 pt-2.5 pb-2 focus-within:border-subtext transition-colors"
                >
                  <div className="flex items-end gap-2.5">
                    <textarea
                      ref={textareaRef}
                      rows={2}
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
                      className="min-h-[44px] max-h-36 flex-1 resize-none bg-transparent py-1 text-[13.5px] leading-relaxed text-text outline-none placeholder:text-muted"
                    />

                    <button
                      type="submit"
                      disabled={!topic.trim() || isRunning}
                      className="mb-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#a97c79] text-[#181818] hover:bg-primary hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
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

                  {/* Bottom Toolbar inside Composer */}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border-variant pt-2 text-xs text-subtext">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={cycleCitationStyle}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-surface hover:text-text transition-colors cursor-pointer"
                        title="Cycle citation format"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span className="uppercase">{citationStyle}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setUseCache((v) => !v)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-surface hover:text-text transition-colors cursor-pointer"
                      >
                        <span>Cache: {useCache ? "On" : "Off"}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {config && (
                        <button
                          type="button"
                          onClick={() => setSettingsOpen(true)}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-surface hover:text-text transition-colors cursor-pointer"
                        >
                          <Cpu className="h-3.5 w-3.5" />
                          <span className="max-w-[180px] truncate font-mono text-[11px]">
                            {config.model_name}
                          </span>
                          <ChevronDown className="h-3 w-3 opacity-70" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setParamsOpen((v) => !v)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-surface hover:text-text transition-colors cursor-pointer"
                      >
                        <span>{maxSections} sections</span>
                        <ChevronDown className="h-3 w-3 opacity-70" />
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          ) : (
            /* Active / Result Workspace */
            <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 lg:px-12">
              <div className="mx-auto max-w-5xl space-y-5">
                {error && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] px-4 py-3 text-xs text-[var(--accent-red)]">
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
                    <p className="text-[11px] font-medium uppercase tracking-wider text-subtext">
                      Research Session
                    </p>
                    <h1 className="text-xl font-semibold tracking-[-0.025em] sm:text-2xl break-words text-text">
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
        config={config}
        onSave={handleSaveConfig}
      />
    </div>
  );
}
