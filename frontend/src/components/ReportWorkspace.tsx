import * as React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { preprocessMathMarkdown } from "@/lib/markdownMath";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Lightbulb,
  Link2,
  ListChecks,
  Search,
  ShieldCheck,
} from "lucide-react";
import { Badge, Button, Card, cn } from "@/components/ui";
import { downloadReportExport } from "@/lib/api";
import type { ResearchResult, SourceItem } from "@/types/research";

interface ReportWorkspaceProps {
  result: ResearchResult;
}

type ActiveTab = "report" | "sources" | "findings" | "plan";

export function ReportWorkspace({ result }: ReportWorkspaceProps) {
  const [tab, setTab] = React.useState<ActiveTab>("report");
  const [copied, setCopied] = React.useState(false);
  const [sourceFilter, setSourceFilter] = React.useState("");
  const [credFilter, setCredFilter] = React.useState<"all" | "high" | "medium" | "low">("all");
  const [exporting, setExporting] = React.useState<string | null>(null);

  React.useEffect(() => {
    setTab("report");
    setSourceFilter("");
    setCredFilter("all");
  }, [result.topic, result.report]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(result.report);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleExport = async (format: "md" | "html" | "txt") => {
    setExporting(format);
    try {
      await downloadReportExport(result.report, format, result.topic);
    } finally {
      setExporting(null);
    }
  };

  const filteredSources = React.useMemo(() => {
    const q = sourceFilter.trim().toLowerCase();
    return result.sources.filter((src) => {
      if (credFilter !== "all" && src.level !== credFilter) return false;
      if (!q) return true;
      return (
        src.title.toLowerCase().includes(q) ||
        src.url.toLowerCase().includes(q) ||
        src.domain.toLowerCase().includes(q) ||
        src.snippet.toLowerCase().includes(q)
      );
    });
  }, [result.sources, sourceFilter, credFilter]);

  const credBadge = (src: SourceItem) => {
    const label =
      typeof src.score === "number"
        ? `${src.level.toUpperCase()} (${src.score})`
        : src.level.toUpperCase();

    if (src.level === "high") return <Badge variant="success">{label}</Badge>;
    if (src.level === "medium") return <Badge variant="warning">{label}</Badge>;
    if (src.level === "low") return <Badge variant="danger">{label}</Badge>;
    return <Badge variant="outline">{label}</Badge>;
  };

  const { metrics } = result;
  const hasRichDetails =
    result.sources.length > 0 ||
    result.key_findings.length > 0 ||
    Boolean(result.plan);

  return (
    <div className="space-y-4">
      {/* Metrics Strip */}
      {hasRichDetails && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Card className="p-3.5">
            <p className="text-xs text-muted-foreground">Unique Sources</p>
            <p className="mt-1 text-xl font-semibold tracking-tight">
              {metrics.total_sources}
            </p>
          </Card>
          <Card className="p-3.5">
            <p className="text-xs text-muted-foreground">High Credibility</p>
            <p className="mt-1 text-xl font-semibold tracking-tight text-emerald-600 dark:text-emerald-400">
              {metrics.high_credibility}
            </p>
          </Card>
          <Card className="p-3.5">
            <p className="text-xs text-muted-foreground">Key Findings</p>
            <p className="mt-1 text-xl font-semibold tracking-tight">
              {metrics.findings_count}
            </p>
          </Card>
          <Card className="p-3.5">
            <p className="text-xs text-muted-foreground">Sections</p>
            <p className="mt-1 text-xl font-semibold tracking-tight">
              {metrics.sections_count}
            </p>
          </Card>
          <Card className="p-3.5">
            <p className="text-xs text-muted-foreground">Duration</p>
            <p className="mt-1 font-mono text-xl font-semibold tracking-tight">
              {metrics.elapsed_seconds}s
            </p>
          </Card>
          <Card className="p-3.5">
            <p className="text-xs text-muted-foreground">Tokens Used</p>
            <p className="mt-1 font-mono text-xl font-semibold tracking-tight">
              {metrics.total_tokens.toLocaleString()}
            </p>
          </Card>
        </div>
      )}

      {/* Workspace Card */}
      <Card className="overflow-hidden">
        {/* Toolbar + Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-secondary/35 px-4 py-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-secondary p-1 border border-border">
            <button
              type="button"
              onClick={() => setTab("report")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors cursor-pointer",
                tab === "report"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <FileText className="h-3.5 w-3.5" />
              Report
            </button>

            {result.sources.length > 0 && (
              <button
                type="button"
                onClick={() => setTab("sources")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors cursor-pointer",
                  tab === "sources"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Sources
                <span className="rounded bg-secondary px-1.5 py-0 text-xs">
                  {result.sources.length}
                </span>
              </button>
            )}

            {result.key_findings.length > 0 && (
              <button
                type="button"
                onClick={() => setTab("findings")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors cursor-pointer",
                  tab === "findings"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Lightbulb className="h-3.5 w-3.5" />
                Findings
                <span className="rounded bg-secondary px-1.5 py-0 text-xs">
                  {result.key_findings.length}
                </span>
              </button>
            )}

            {result.plan && (
              <button
                type="button"
                onClick={() => setTab("plan")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors cursor-pointer",
                  tab === "plan"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <ListChecks className="h-3.5 w-3.5" />
                Plan
              </button>
            )}
          </div>

          {/* Export Actions */}
          <div className="flex flex-wrap items-center gap-1.5">
            {result.from_cache && <Badge variant="outline">Cached</Badge>}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopy}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? "Copied" : "Copy"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={exporting === "md"}
              onClick={() => handleExport("md")}
            >
              <Download className="h-3.5 w-3.5" />
              .md
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={exporting === "html"}
              onClick={() => handleExport("html")}
            >
              <FileCode2 className="h-3.5 w-3.5" />
              .html
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={exporting === "txt"}
              onClick={() => handleExport("txt")}
            >
              <Download className="h-3.5 w-3.5" />
              .txt
            </Button>
          </div>
        </div>

        {/* Tab Body */}
        <div className="px-5 py-7 sm:px-10 sm:py-10">
          {tab === "report" && (
            <article className="prose-research mx-auto">
              <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkMath]}
                rehypePlugins={[rehypeKatex]}
                components={{
                  a: ({ href, children, ...props }) => (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      {...props}
                    >
                      {children}
                    </a>
                  ),
                  table: ({ children, ...props }) => (
                    <div className="my-6 w-full overflow-x-auto rounded-lg border border-border">
                      <table {...props}>{children}</table>
                    </div>
                  ),
                }}
              >
                {preprocessMathMarkdown(result.report)}
              </ReactMarkdown>
            </article>
          )}

          {tab === "sources" && (
            <div className="mx-auto max-w-4xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <input
                    type="text"
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value)}
                    placeholder="Filter sources by title, domain, or snippet..."
                    className="h-10 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  {(["all", "high", "medium", "low"] as const).map((lvl) => (
                    <Button
                      key={lvl}
                      type="button"
                      size="sm"
                      variant={credFilter === lvl ? "default" : "outline"}
                      onClick={() => setCredFilter(lvl)}
                      className="capitalize"
                    >
                      {lvl}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {filteredSources.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    No sources match your current filter.
                  </p>
                ) : (
                  filteredSources.map((src) => (
                    <div
                      key={`${src.index}-${src.url}`}
                      className="overflow-hidden rounded-lg border border-border bg-secondary/20 p-4 transition-colors hover:bg-secondary/40"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start gap-2 min-w-0">
                            <span className="shrink-0 pt-0.5 font-mono text-[13px] text-muted-foreground">
                              #{src.index}
                            </span>
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-w-0 flex-1 text-[15px] font-medium leading-snug text-foreground hover:underline break-words"
                            >
                              <span>{src.title}</span>
                              <ExternalLink className="ml-1.5 inline-block h-3.5 w-3.5 align-text-bottom text-muted-foreground" />
                            </a>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            <span className="inline-flex min-w-0 max-w-full items-center gap-1 font-mono">
                              <Link2 className="h-3 w-3 shrink-0" />
                              <span className="truncate">{src.domain || src.url}</span>
                            </span>
                            {src.query && (
                              <span className="min-w-0 break-words">
                                Query: <em>{src.query}</em>
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 self-start">{credBadge(src)}</div>
                      </div>
                      {src.snippet && (
                        <p className="mt-2.5 text-[14px] leading-relaxed text-muted-foreground break-words">
                          {src.snippet}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === "findings" && (
            <div className="mx-auto max-w-3xl space-y-3">
              {result.key_findings.map((finding, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-3.5 rounded-lg border border-border bg-secondary/20 p-4"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-secondary font-mono text-xs font-semibold mt-0.5">
                    {idx + 1}
                  </span>
                  <p className="min-w-0 flex-1 text-[15px] leading-relaxed text-foreground/95 break-words">
                    {finding}
                  </p>
                </div>
              ))}
            </div>
          )}

          {tab === "plan" && result.plan && (
            <div className="mx-auto max-w-3xl space-y-6">
              <div>
                <h3 className="text-base font-semibold tracking-tight">
                  Research Objectives
                </h3>
                <ul className="mt-3 space-y-2.5">
                  {result.plan.objectives.map((obj, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-[15px] leading-relaxed text-foreground/90"
                    >
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                      <span>{obj}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-base font-semibold tracking-tight">
                  Generated Search Queries
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {result.plan.search_queries.map((sq, idx) => (
                    <div
                      key={idx}
                      className="min-w-0 rounded-lg border border-border bg-secondary/20 p-3.5"
                    >
                      <p className="font-mono text-[13px] font-medium text-foreground break-words">
                        {sq.query}
                      </p>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground break-words">
                        {sq.purpose}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-base font-semibold tracking-tight">
                  Planned Report Outline
                </h3>
                <ol className="mt-3 space-y-2 list-decimal pl-5 text-[15px] leading-relaxed text-foreground/90">
                  {result.plan.report_outline.map((sec, idx) => (
                    <li key={idx}>{sec}</li>
                  ))}
                </ol>
              </div>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
