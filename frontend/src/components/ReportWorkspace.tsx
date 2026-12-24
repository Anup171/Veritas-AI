import * as React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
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
import { preprocessMathMarkdown } from "@/lib/markdownMath";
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
            <p className="text-[12.5px] font-medium uppercase tracking-wider text-subtext">
              Sources
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
              {metrics.total_sources}
            </p>
          </Card>
          <Card className="p-3.5">
            <p className="text-[12.5px] font-medium uppercase tracking-wider text-subtext">
              High Credibility
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-[var(--accent-green)]">
              {metrics.high_credibility}
            </p>
          </Card>
          <Card className="p-3.5">
            <p className="text-[12.5px] font-medium uppercase tracking-wider text-subtext">
              Findings
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
              {metrics.findings_count}
            </p>
          </Card>
          <Card className="p-3.5">
            <p className="text-[12.5px] font-medium uppercase tracking-wider text-subtext">
              Sections
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
              {metrics.sections_count}
            </p>
          </Card>
          <Card className="p-3.5">
            <p className="text-[12.5px] font-medium uppercase tracking-wider text-subtext">
              Duration
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tracking-tight tabular-nums">
              {metrics.elapsed_seconds}s
            </p>
          </Card>
          <Card className="p-3.5">
            <p className="text-[12.5px] font-medium uppercase tracking-wider text-subtext">
              Tokens
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tracking-tight tabular-nums">
              {metrics.total_tokens.toLocaleString()}
            </p>
          </Card>
        </div>
      )}

      {/* Workspace Card */}
      <Card className="overflow-hidden border-border">
        {/* Toolbar + Segment Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-variant bg-surface px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1 rounded-md border border-border-variant bg-panel p-1">
            <button
              type="button"
              onClick={() => setTab("report")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13.5px] font-medium transition-colors cursor-pointer",
                tab === "report"
                  ? "bg-background text-text"
                  : "text-subtext hover:text-text"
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
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13.5px] font-medium transition-colors cursor-pointer",
                  tab === "sources"
                    ? "bg-background text-text"
                    : "text-subtext hover:text-text"
                )}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Sources
                <span className="font-mono text-[12.5px] text-subtext tabular-nums">
                  {result.sources.length}
                </span>
              </button>
            )}

            {result.key_findings.length > 0 && (
              <button
                type="button"
                onClick={() => setTab("findings")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13.5px] font-medium transition-colors cursor-pointer",
                  tab === "findings"
                    ? "bg-background text-text"
                    : "text-subtext hover:text-text"
                )}
              >
                <Lightbulb className="h-3.5 w-3.5" />
                Findings
                <span className="font-mono text-[12.5px] text-subtext tabular-nums">
                  {result.key_findings.length}
                </span>
              </button>
            )}

            {result.plan && (
              <button
                type="button"
                onClick={() => setTab("plan")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13.5px] font-medium transition-colors cursor-pointer",
                  tab === "plan"
                    ? "bg-background text-text"
                    : "text-subtext hover:text-text"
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
                <Check className="h-3.5 w-3.5 text-[var(--accent-green)]" />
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
                    <div className="my-6 w-full overflow-x-auto rounded-md border border-border-variant">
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
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
                  <input
                    type="text"
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value)}
                    placeholder="Filter sources by title, domain, or snippet..."
                    className="h-9 w-full rounded-md border border-border bg-background pl-9 pr-3 text-sm text-text outline-none placeholder:text-muted focus:border-text transition-colors"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  {(["all", "high", "medium", "low"] as const).map((lvl) => (
                    <Button
                      key={lvl}
                      type="button"
                      size="sm"
                      variant={credFilter === lvl ? "secondary" : "outline"}
                      onClick={() => setCredFilter(lvl)}
                      className={cn(
                        "capitalize",
                        credFilter === lvl && "border-text"
                      )}
                    >
                      {lvl}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                {filteredSources.length === 0 ? (
                  <p className="py-8 text-center text-sm text-subtext">
                    No sources match your current filter.
                  </p>
                ) : (
                  filteredSources.map((src) => (
                    <div
                      key={`${src.index}-${src.url}`}
                      className="overflow-hidden rounded-md border border-border-variant bg-background p-4 transition-colors hover:bg-surface"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start gap-2 min-w-0">
                            <span className="shrink-0 pt-0.5 font-mono text-[13px] text-subtext tabular-nums">
                              #{src.index}
                            </span>
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-w-0 flex-1 text-base font-medium leading-snug text-text hover:underline break-words"
                            >
                              <span>{src.title}</span>
                              <ExternalLink className="ml-1.5 inline-block h-3.5 w-3.5 align-text-bottom text-subtext" />
                            </a>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-subtext">
                            <span className="inline-flex min-w-0 max-w-full items-center gap-1 font-mono">
                              <Link2 className="h-3.5 w-3.5 shrink-0" />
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
                        <p className="mt-2.5 text-[14.5px] leading-relaxed text-subtext break-words">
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
            <div className="mx-auto max-w-3xl space-y-2.5">
              {result.key_findings.map((finding, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-3.5 rounded-md border border-border-variant bg-background p-4"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border-variant bg-surface font-mono text-[13px] font-semibold text-text tabular-nums mt-0.5">
                    {idx + 1}
                  </span>
                  <p className="min-w-0 flex-1 text-[15.5px] leading-relaxed text-text break-words">
                    {finding}
                  </p>
                </div>
              ))}
            </div>
          )}

          {tab === "plan" && result.plan && (
            <div className="mx-auto max-w-3xl space-y-6">
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wider text-subtext">
                  Research Objectives
                </h3>
                <ul className="mt-3 space-y-2">
                  {result.plan.objectives.map((obj, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-[15px] leading-relaxed text-text"
                    >
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                      <span>{obj}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wider text-subtext">
                  Generated Search Queries
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {result.plan.search_queries.map((sq, idx) => (
                    <div
                      key={idx}
                      className="min-w-0 rounded-md border border-border-variant bg-surface p-3.5"
                    >
                      <p className="font-mono text-[13.5px] font-medium text-text break-words">
                        {sq.query}
                      </p>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-subtext break-words">
                        {sq.purpose}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wider text-subtext">
                  Planned Report Outline
                </h3>
                <ol className="mt-3 space-y-1.5 list-decimal pl-5 text-[15px] leading-relaxed text-text">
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
