import * as React from "react";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Compass,
  Loader2,
  Moon,
  PanelLeft,
  Settings,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import {
  Button,
  Card,
  Label,
  Switch,
  Textarea,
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

const EXAMPLE_TOPICS = [
  "Future of quantum computing and error correction in 2025",
  "Multi-agent AI architectures and autonomous workflow orchestration",
  "Emerging grid-scale battery storage technologies",
  "Zero-trust security patterns for modern microservices",
];

export default function App() {
  const [theme, setTheme] = React.useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("veritas-theme");
    return saved === "dark" ? "dark" : "light";
  });

  const [sidebarOpen, setSidebarOpen] = React.useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [showAdvanced, setShowAdvanced] = React.useState(true);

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

  const showWorkspace = isRunning || events.length > 0 || result !== null;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-text">
      <Sidebar
        open={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        history={history}
        activeFilename={activeHistoryFile}
        onNewResearch={handleNewResearch}
        onSelectHistory={handleSelectHistory}
        onClearHistory={handleClearHistory}
        config={config}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Navbar matching openresearch.sh */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-border-variant bg-background px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle sidebar"
            >
              <PanelLeft className="h-4 w-4" />
            </Button>
            <div className="flex items-center gap-2">
              {!sidebarOpen && <OpenResearchLogo className="h-5 w-5 shrink-0" />}
              <span className="text-base font-bold tracking-tight text-text">
                Deep Research
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {config && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="hidden md:inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-subtext hover:bg-surface hover:text-text transition-colors cursor-pointer"
              >
                <Compass className="h-3.5 w-3.5" />
                <span className="font-mono">
                  {config.model_provider} / {config.model_name}
                </span>
              </button>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Settings</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              aria-label="Toggle theme"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>
          </div>
        </header>

        {/* Main Scrollable Area */}
        <main className="flex-1 overflow-y-auto bg-dots px-4 py-8 sm:px-8 lg:px-12">
          <div className="mx-auto max-w-5xl space-y-6">
            {/* Error Banner */}
            {error && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] px-4 py-3 text-sm text-[var(--accent-red)]">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">Research Error</p>
                    <p className="text-xs opacity-90">{error}</p>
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

            {/* Prompt & Configuration Card */}
            {!showWorkspace ? (
              <div className="mx-auto max-w-3xl pt-6 sm:pt-12 space-y-8">
                <div className="space-y-4">
                  <h1 className="font-semibold tracking-[-0.04em] text-balance text-4xl sm:text-5xl leading-[1.06] text-text">
                    Deep research with verifiable sources.
                  </h1>
                  <p className="max-w-2xl text-base/relaxed text-subtext">
                    Plans targeted search queries, scores source credibility,
                    synthesizes findings, and writes a citation-backed report.
                  </p>
                </div>

                <Card className="border-border bg-background p-5 space-y-4">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      runResearch();
                    }}
                    className="space-y-4"
                  >
                    <Textarea
                      rows={3}
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                          e.preventDefault();
                          runResearch();
                        }
                      }}
                      placeholder="Enter a research topic, technical question, or comparison..."
                      className="resize-none"
                    />

                    {/* Controls Toggle + Submit Row */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setShowAdvanced((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-subtext hover:text-text transition-colors cursor-pointer"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        {showAdvanced ? "Hide" : "Show"} parameters
                      </button>

                      <Button
                        type="submit"
                        disabled={!topic.trim() || isRunning}
                      >
                        {isRunning ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <ArrowRight className="h-4 w-4" />
                        )}
                        Start Research
                        <span className="hidden sm:inline-flex items-center gap-0.5 ml-1">
                          <kbd className="grid h-[1.4em] min-w-[1.4em] place-items-center border border-current/40 px-[0.3em] font-mono text-[0.7em]">
                            ⌃
                          </kbd>
                          <kbd className="grid h-[1.4em] min-w-[1.4em] place-items-center border border-current/40 px-[0.3em] font-mono text-[0.7em]">
                            ↵
                          </kbd>
                        </span>
                      </Button>
                    </div>

                    {/* Breadth & Depth Parameters */}
                    {showAdvanced && (
                      <div className="grid grid-cols-1 gap-4 border-t border-border-variant pt-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-2">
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

                        <div className="space-y-2">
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
                            onChange={(e) =>
                              setResultsPerQuery(Number(e.target.value))
                            }
                            className="w-full accent-primary cursor-pointer"
                          />
                        </div>

                        <div className="space-y-2">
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

                        <div className="space-y-2">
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
                            onChange={(e) =>
                              setMinCredibility(Number(e.target.value))
                            }
                            className="w-full accent-primary cursor-pointer"
                          />
                        </div>

                        <div className="flex items-center justify-between rounded-md border border-border-variant bg-surface px-3.5 py-2.5 sm:col-span-2">
                          <div>
                            <Label htmlFor="cache-switch">7-Day Cache</Label>
                            <p className="mt-0.5 text-xs text-subtext">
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
                    )}
                  </form>
                </Card>

                {/* Example Topic Tiles matching openresearch.sh */}
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtext">
                    Examples
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {EXAMPLE_TOPICS.map((example) => (
                      <button
                        key={example}
                        type="button"
                        onClick={() => runResearch(example)}
                        className="group flex items-start justify-between gap-3 rounded-[10px] border border-border bg-background p-3.5 text-left text-sm font-medium text-text transition-colors hover:border-border-variant hover:bg-surface cursor-pointer"
                      >
                        <span className="leading-snug">{example}</span>
                        <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-subtext group-hover:text-text transition-colors" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              /* Active / Result Workspace */
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtext">
                      Research Workspace
                    </p>
                    <h1 className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl break-words text-text">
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
            )}
          </div>
        </main>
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
