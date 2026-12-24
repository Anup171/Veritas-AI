export type ModelProvider = "anthropic" | "openai" | "gemini" | "groq";
export type SearchProvider = "duckduckgo" | "tavily";
export type CitationStyle = "apa" | "mla" | "chicago" | "ieee";
export type ReasoningEffort = "low" | "medium" | "high" | "xhigh";

export interface AppConfig {
  model_provider: ModelProvider;
  model_name: string;
  summarization_model: string;
  reasoning_effort?: ReasoningEffort | null;
  temperature?: number | null;
  max_tokens?: number | null;
  openai_base_url?: string;
  search_provider: SearchProvider;
  max_search_queries: number;
  max_search_results_per_query: number;
  min_credibility_score: number;
  max_report_sections: number;
  min_section_words?: number;
  citation_style: CitationStyle;
}

export interface UserSettings {
  model_provider?: ModelProvider;
  model_name?: string;
  summarization_model?: string;
  reasoning_effort?: ReasoningEffort;
  temperature?: number;
  max_tokens?: number;
  openai_base_url?: string;
  search_provider?: SearchProvider;
  min_section_words?: number;
  citation_style?: CitationStyle;
  llm_request_timeout?: number;
  llm_max_retries?: number;
  research_timeout?: number;
  anthropic_api_key?: string;
  google_api_key?: string;
  openai_api_key?: string;
  groq_api_key?: string;
  tavily_api_key?: string;
}

export type ResearchStage =
  | "initializing"
  | "planning"
  | "searching"
  | "extracting"
  | "synthesizing"
  | "writing"
  | "complete"
  | "error";

export interface ProgressEvent {
  stage: ResearchStage;
  message: string;
  details?: string | null;
  progress_pct?: number | null;
  timestamp: string;
}

export interface SourceItem {
  index: number;
  title: string;
  url: string;
  query: string;
  snippet: string;
  score?: number | null;
  level: "high" | "medium" | "low" | "unknown";
  domain: string;
}

export interface PlanQuery {
  query: string;
  purpose: string;
  completed?: boolean;
}

export interface ResearchPlan {
  topic: string;
  objectives: string[];
  search_queries: PlanQuery[];
  report_outline: string[];
}

export interface ReportSection {
  title: string;
  content: string;
  sources: string[];
}

export interface ResearchMetrics {
  total_sources: number;
  high_credibility: number;
  medium_credibility: number;
  low_credibility: number;
  findings_count: number;
  sections_count: number;
  elapsed_seconds: number;
  llm_calls: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_tokens: number;
}

export interface ResearchResult {
  topic: string;
  from_cache?: boolean;
  report: string;
  plan?: ResearchPlan | null;
  report_sections: ReportSection[];
  key_findings: string[];
  sources: SourceItem[];
  metrics: ResearchMetrics;
}

export interface HistoryItem {
  id: string;
  topic: string;
  timestamp: string;
  result: ResearchResult;
}

export interface ResearchRunParams extends UserSettings {
  topic: string;
  max_search_queries: number;
  max_search_results_per_query: number;
  max_report_sections: number;
  min_credibility_score: number;
  citation_style: CitationStyle;
  use_cache: boolean;
}
