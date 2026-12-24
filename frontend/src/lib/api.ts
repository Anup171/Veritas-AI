import type {
  AppConfig,
  ConfigUpdatePayload,
  HistoryItem,
  ProgressEvent,
  ResearchResult,
  ResearchRunParams,
} from "@/types/research";

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.detail === "string") return data.detail;
    if (typeof data?.message === "string") return data.message;
  } catch {
    // Ignore JSON parse failure
  }
  return `Request failed with status ${response.status}`;
}

export async function fetchConfig(): Promise<AppConfig> {
  const res = await fetch(apiUrl("/api/config"));
  if (!res.ok) throw new Error(await parseErrorMessage(res));
  return res.json();
}

export async function updateConfig(payload: ConfigUpdatePayload): Promise<AppConfig> {
  const res = await fetch(apiUrl("/api/config"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res));
  return res.json();
}

export async function fetchHistory(limit = 30): Promise<HistoryItem[]> {
  const res = await fetch(apiUrl(`/api/history?limit=${limit}`));
  if (!res.ok) throw new Error(await parseErrorMessage(res));
  const data = await res.json();
  return data.items ?? [];
}

export async function clearHistory(): Promise<void> {
  const res = await fetch(apiUrl("/api/history"), { method: "DELETE" });
  if (!res.ok) throw new Error(await parseErrorMessage(res));
}

export async function fetchHistoryReport(filename: string): Promise<{
  filename: string;
  html_filename: string | null;
  txt_filename: string | null;
  content: string;
}> {
  const res = await fetch(apiUrl(`/api/history/report?file=${encodeURIComponent(filename)}`));
  if (!res.ok) throw new Error(await parseErrorMessage(res));
  return res.json();
}

export async function downloadReportExport(
  content: string,
  format: "md" | "html" | "txt",
  title: string
): Promise<void> {
  const res = await fetch(apiUrl("/api/export"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content, format, title }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res));

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  const safeName = title.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 40) || "veritas_report";
  anchor.href = url;
  anchor.download = `${safeName}.${format}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export interface StreamCallbacks {
  onInit?: (topic: string) => void;
  onProgress: (event: ProgressEvent) => void;
  onComplete: (result: ResearchResult) => void;
  onError: (message: string) => void;
}

export async function startResearchStream(
  params: ResearchRunParams,
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(apiUrl("/api/research/stream"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal,
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error("Streaming response body is unavailable.");
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let receivedTerminalEvent = false;

  const processFrame = (frame: string) => {
    const dataLines = frame
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim());

    if (dataLines.length === 0) return;

    const rawJson = dataLines.join("\n");
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawJson);
    } catch {
      return;
    }

    if (payload.type === "init") {
      callbacks.onInit?.(String(payload.topic ?? params.topic));
    } else if (payload.type === "progress") {
      callbacks.onProgress({
        stage: (payload.stage as ProgressEvent["stage"]) ?? "initializing",
        message: String(payload.message ?? ""),
        details: payload.details ? String(payload.details) : null,
        progress_pct:
          typeof payload.progress_pct === "number" ? payload.progress_pct : null,
        timestamp: String(payload.timestamp ?? new Date().toISOString()),
      });
    } else if (payload.type === "complete") {
      receivedTerminalEvent = true;
      callbacks.onComplete(payload as unknown as ResearchResult);
    } else if (payload.type === "error") {
      receivedTerminalEvent = true;
      callbacks.onError(String(payload.message ?? "Research failed."));
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";

    for (const frame of frames) {
      processFrame(frame);
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    processFrame(buffer);
  }

  if (!receivedTerminalEvent && !signal?.aborted) {
    callbacks.onError(
      "Connection to the research server ended before completion. If the backend was redeploying or waking up, please retry."
    );
  }
}
