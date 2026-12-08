import { useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  ImageUp,
  Loader2,
  Play,
  Sparkles,
} from 'lucide-react';
import { CORE_BRIEF_DIMENSIONS, type BriefDimensionKey } from '../engine/types';
import { requestJsonWithRetry } from '../utils/apiClient';
import { prepareImageFileForOcr } from '../utils/imagePrepare';
import { copyToClipboard } from '../utils/storage';

type EndpointKey = 'analyze' | 'reconcile' | 'ocr' | 'health';
type SnippetLang = 'curl' | 'js' | 'python' | 'json';

interface ApiCallLog {
  id: string;
  timestamp: string;
  endpoint: string;
  mode: string;
  status: number;
  latencyMs: number;
  engine?: string;
  summary: string;
}

/**
 * Generates a crisp sample client-message screenshot on an offscreen canvas so users
 * can test POST /api/extract-image-text in one click without needing a file on disk.
 */
function generateSampleScreenshotDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  ctx.fillText('Hi! Need a 5-page portfolio website with a', 48, 120);
  ctx.fillText('contact form by August 15, 2026.', 48, 175);
  ctx.fillText('Make it clean and modern, we have all photos ready.', 48, 240);

  return canvas.toDataURL('image/png');
}

export function ApiPlaygroundView() {
  const ocrFileInputRef = useRef<HTMLInputElement | null>(null);

  const [endpoint, setEndpoint] = useState<EndpointKey>('analyze');
  const [snippetLang, setSnippetLang] = useState<SnippetLang>('curl');
  const [mode, setMode] = useState<'offline_ml' | 'hybrid'>('hybrid');
  const [domainLens, setDomainLens] = useState('Auto');
  const [rawRequest, setRawRequest] = useState(
    'Build a modern website quickly with a clean homepage and contact form.',
  );
  const [replyText, setReplyText] = useState(
    'We need 5 pages (Home, About, Services, Pricing, Contact). We will write all copy and launch by July 15, 2026.',
  );
  const [openDimensions, setOpenDimensions] = useState<BriefDimensionKey[]>([
    'pages_scope',
    'content_owner',
    'target_deadline',
  ]);
  const [ocrPreviewUrl, setOcrPreviewUrl] = useState<string | null>(null);
  const [ocrEnhancedUrl, setOcrEnhancedUrl] = useState<string | null>(null);
  const [ocrUploadError, setOcrUploadError] = useState<string | null>(null);

  const [isRunning, setIsRunning] = useState(false);
  const [isRunningAll, setIsRunningAll] = useState(false);
  const [lastEndpointLabel, setLastEndpointLabel] = useState<string | null>(null);
  const [lastEngine, setLastEngine] = useState<string | null>(null);
  const [lastStatus, setLastStatus] = useState<number | null>(null);
  const [lastLatency, setLastLatency] = useState<number | null>(null);
  const [responseJson, setResponseJson] = useState<string | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [copiedResponse, setCopiedResponse] = useState(false);
  const [showHistory, setShowHistory] = useState(true);
  const [callLogs, setCallLogs] = useState<ApiCallLog[]>([]);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-app.run.app';
  const method = endpoint === 'health' ? 'GET' : 'POST';
  const path =
    endpoint === 'analyze'
      ? '/api/analyze'
      : endpoint === 'reconcile'
        ? '/api/reconcile-reply'
        : endpoint === 'ocr'
          ? '/api/extract-image-text'
          : '/api/health';

  const snippetPayloadObject =
    endpoint === 'analyze'
      ? { rawRequest, domainLens, mode }
      : endpoint === 'reconcile'
        ? {
            originalRequest: rawRequest,
            replyText,
            openDimensions:
              openDimensions.length > 0 ? openDimensions : (['pages_scope'] as BriefDimensionKey[]),
            mode,
          }
        : endpoint === 'ocr'
          ? {
              imageDataUrl: 'data:image/png;base64,<BASE64_SCREENSHOT_DATA>',
            }
          : null;

  const snippet = (() => {
    if (snippetLang === 'json') {
      return snippetPayloadObject
        ? JSON.stringify(snippetPayloadObject, null, 2)
        : '// GET /api/health requires no JSON request body';
    }
    if (snippetLang === 'curl') {
      return snippetPayloadObject
        ? `curl -X POST "${origin}${path}" \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify(snippetPayloadObject).replace(/'/g, "'\\''")}'`
        : `curl "${origin}${path}"`;
    }
    if (snippetLang === 'python') {
      return snippetPayloadObject
        ? `import requests\n\nres = requests.post(\n    "${origin}${path}",\n    json=${JSON.stringify(snippetPayloadObject, null, 4)},\n    timeout=30,\n)\nprint(res.json())`
        : `import requests\n\nres = requests.get("${origin}${path}", timeout=15)\nprint(res.json())`;
    }
    return snippetPayloadObject
      ? `const res = await fetch("${origin}${path}", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify(${JSON.stringify(snippetPayloadObject, null, 2)}),\n});\nconst data = await res.json();`
      : `const res = await fetch("${origin}${path}");\nconst data = await res.json();`;
  })();

  const toggleOpenDimension = (dim: BriefDimensionKey) => {
    setOpenDimensions((prev) =>
      prev.includes(dim)
        ? prev.length > 1
          ? prev.filter((d) => d !== dim)
          : prev
        : [...prev, dim],
    );
  };

  const handleSelectOcrFile = async (file: File) => {
    setOcrUploadError(null);
    try {
      const prepared = await prepareImageFileForOcr(file);
      setOcrPreviewUrl(prepared.previewDataUrl);
      setOcrEnhancedUrl(prepared.ocrDataUrl);
    } catch (err) {
      setOcrUploadError(err instanceof Error ? err.message : 'Could not load that image.');
    }
  };

  const handleLoadSampleScreenshot = () => {
    setOcrUploadError(null);
    const sample = generateSampleScreenshotDataUrl();
    setOcrPreviewUrl(sample);
    setOcrEnhancedUrl(sample);
  };

  const executeSingleCall = async (target: EndpointKey) => {
    const reqMethod: 'GET' | 'POST' = target === 'health' ? 'GET' : 'POST';
    const reqPath =
      target === 'analyze'
        ? '/api/analyze'
        : target === 'reconcile'
          ? '/api/reconcile-reply'
          : target === 'ocr'
            ? '/api/extract-image-text'
            : '/api/health';

    let body: unknown = undefined;
    if (target === 'analyze') {
      body = { rawRequest, domainLens, mode };
    } else if (target === 'reconcile') {
      body = {
        originalRequest: rawRequest,
        replyText,
        openDimensions:
          openDimensions.length > 0 ? openDimensions : (['pages_scope'] as BriefDimensionKey[]),
        mode,
      };
    } else if (target === 'ocr') {
      const img = ocrPreviewUrl || generateSampleScreenshotDataUrl();
      const enhanced = ocrPreviewUrl ? (ocrEnhancedUrl ?? img) : img;
      if (!ocrPreviewUrl && img) {
        setOcrPreviewUrl(img);
        setOcrEnhancedUrl(img);
      }
      body = {
        imageDataUrl: img,
        ocrImageDataUrl: enhanced,
      };
    }

    const start = performance.now();
    try {
      const { res, data, isJson } = await requestJsonWithRetry<Record<string, any>>(reqPath, {
        method: reqMethod,
        payload: body,
        maxAttempts: 2,
        timeoutMs: target === 'ocr' ? 45_000 : 25_000,
      });

      const elapsed = Math.round(performance.now() - start);
      const engineHeader = res.headers.get('X-BriefReady-Engine') ?? undefined;
      const safeData = isJson
        ? data
        : { error: `Unexpected non-JSON response (HTTP ${res.status})` };

      setLastEndpointLabel(`${reqMethod} ${reqPath}`);
      setLastEngine(engineHeader ?? null);
      setLastStatus(res.status);
      setLastLatency(elapsed);
      setResponseJson(JSON.stringify(safeData, null, 2));

      const summary =
        target === 'analyze' && res.ok
          ? `${safeData?.readiness?.confirmedCount ?? 0}/6 clear · ${safeData?.grounding?.engineUsed ?? 'verified'} · ${safeData?.grounding?.groundingAccuracyPct ?? 100}% grounded`
          : target === 'reconcile' && res.ok
            ? `${safeData?.resolutions?.length ?? 0} fields resolved`
            : target === 'ocr' && res.ok
              ? `Extracted ${(safeData?.text ?? '').length} chars (${safeData?.modelUsed ?? 'ocr'})`
              : target === 'health' && res.ok
                ? `Provider: ${safeData?.activeProvider ?? safeData?.provider ?? 'online'}${safeData?.groqModel ? ` (${safeData.groqModel})` : ''}`
                : safeData?.error || `HTTP ${res.status}`;

      setCallLogs((prev) => [
        {
          id: `call-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          timestamp: new Date().toLocaleTimeString(),
          endpoint: `${reqMethod} ${reqPath}`,
          mode:
            target === 'health'
              ? 'Health'
              : target === 'ocr'
                ? 'OCR + AI'
                : mode === 'hybrid'
                  ? 'AI + Verifier'
                  : 'Instant',
          status: res.status,
          latencyMs: elapsed,
          engine: engineHeader,
          summary,
        },
        ...prev.slice(0, 11),
      ]);
      return res.ok;
    } catch {
      const elapsed = Math.round(performance.now() - start);
      setLastEndpointLabel(`${reqMethod} ${reqPath}`);
      setLastEngine(null);
      setLastStatus(500);
      setLastLatency(elapsed);
      setResponseJson(
        JSON.stringify(
          { error: 'Could not reach server endpoint. Check your connection and retry.' },
          null,
          2,
        ),
      );
      setCallLogs((prev) => [
        {
          id: `call-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          timestamp: new Date().toLocaleTimeString(),
          endpoint: `${reqMethod} ${reqPath}`,
          mode: target === 'health' ? 'Health' : 'Error',
          status: 500,
          latencyMs: elapsed,
          summary: 'Network error calling endpoint',
        },
        ...prev.slice(0, 11),
      ]);
      return false;
    }
  };

  const handleRunRequest = async () => {
    setIsRunning(true);
    try {
      await executeSingleCall(endpoint);
    } finally {
      setIsRunning(false);
    }
  };

  const handleVerifyAllEndpoints = async () => {
    setIsRunningAll(true);
    setShowHistory(true);
    try {
      await executeSingleCall('health');
      await executeSingleCall('analyze');
      await executeSingleCall('reconcile');
      await executeSingleCall('ocr');
    } finally {
      setIsRunningAll(false);
    }
  };

  const handleCopySnippet = async () => {
    const ok = await copyToClipboard(snippet);
    if (ok) {
      setCopiedSnippet(true);
      window.setTimeout(() => setCopiedSnippet(false), 1800);
    }
  };

  const handleCopyResponse = async () => {
    if (!responseJson) return;
    const ok = await copyToClipboard(responseJson);
    if (ok) {
      setCopiedResponse(true);
      window.setTimeout(() => setCopiedResponse(false), 1800);
    }
  };

  const endpoints: Array<{ key: EndpointKey; method: string; path: string; note: string }> = [
    {
      key: 'analyze',
      method: 'POST',
      path: '/api/analyze',
      note: 'Audit a raw brief and verify verbatim quotes',
    },
    {
      key: 'reconcile',
      method: 'POST',
      path: '/api/reconcile-reply',
      note: 'Match a client reply to open scope gaps',
    },
    {
      key: 'ocr',
      method: 'POST',
      path: '/api/extract-image-text',
      note: 'Read client text from a screenshot or photo',
    },
    {
      key: 'health',
      method: 'GET',
      path: '/api/health',
      note: 'Check live server & Groq AI status',
    },
  ];

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6 md:py-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-[var(--ink-primary)] sm:text-3xl">
            Connect API Workbench
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Call BriefReady from intake forms, Zapier, Python, or Slack bots (CORS-enabled) and
            verify live JSON responses directly below.
          </p>
        </div>

        <button
          type="button"
          disabled={isRunning || isRunningAll}
          onClick={handleVerifyAllEndpoints}
          data-testid="api-verify-all-btn"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-surface-hover)] disabled:opacity-45 whitespace-nowrap"
        >
          {isRunningAll ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-ok)]" aria-hidden="true" />
          )}
          {isRunningAll ? 'Testing all 4 endpoints…' : 'Test all 4 endpoints'}
        </button>
      </div>

      {/* Hairline-Divided Endpoint Selector Strip */}
      <div
        className="mt-6 grid grid-cols-1 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0"
        role="tablist"
        aria-label="Select endpoint"
      >
        {endpoints.map((ep) => {
          const active = endpoint === ep.key;
          return (
            <button
              key={ep.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setEndpoint(ep.key)}
              className={`relative px-4 py-3.5 text-left transition-colors ${
                active
                  ? 'bg-[var(--accent-soft)]'
                  : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[2px] bg-[var(--accent)]"
                />
              )}
              <div className="flex items-center gap-2 font-mono text-xs">
                <span
                  className={`font-bold ${
                    ep.method === 'GET' ? 'text-[var(--status-ok)]' : 'text-[var(--accent)]'
                  }`}
                >
                  {ep.method}
                </span>
                <span className="truncate font-semibold text-[var(--ink-primary)]">{ep.path}</span>
              </div>
              <p className="mt-1 text-[11.5px] text-[var(--ink-secondary)]">{ep.note}</p>
            </button>
          );
        })}
      </div>

      {/* 2-Pane Split Workbench */}
      <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Request Composer + Code Snippet */}
        <div className="space-y-5 lg:col-span-5">
          <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <h2 className="font-display text-base font-bold text-[var(--ink-primary)]">
              Request payload
            </h2>

            {endpoint === 'health' ? (
              <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                No request body required. Click &ldquo;Send GET /api/health&rdquo; to inspect active
                server health, Groq AI availability, and active model ID.
              </p>
            ) : endpoint === 'ocr' ? (
              <div className="mt-4 space-y-3">
                <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                  Upload any client message screenshot or generate a sample image to test live
                  screenshot-to-text extraction via{' '}
                  <code className="font-mono text-[11px] text-[var(--ink-primary)]">
                    POST /api/extract-image-text
                  </code>
                  .
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => ocrFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-inset)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    <ImageUp className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                    Choose screenshot
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadSampleScreenshot}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--ink-primary)]"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                    Generate sample screenshot
                  </button>
                  <input
                    ref={ocrFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleSelectOcrFile(f);
                    }}
                  />
                </div>

                {ocrUploadError && (
                  <p className="text-xs font-medium text-[var(--status-risk)]">{ocrUploadError}</p>
                )}

                {ocrPreviewUrl && (
                  <div className="overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-2">
                    <img
                      src={ocrPreviewUrl}
                      alt="API screenshot test preview"
                      className="max-h-36 w-full rounded object-contain"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="api-mode"
                      className="block text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Mode
                    </label>
                    <select
                      id="api-mode"
                      value={mode}
                      onChange={(e) => setMode(e.target.value as 'offline_ml' | 'hybrid')}
                      className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-2.5 py-2 text-xs font-medium text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
                    >
                      <option value="hybrid">AI + Verifier (hybrid)</option>
                      <option value="offline_ml">Instant (offline_ml)</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="api-lens"
                      className="block text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      Project lens
                    </label>
                    <select
                      id="api-lens"
                      value={domainLens}
                      disabled={endpoint === 'reconcile'}
                      onChange={(e) => setDomainLens(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-2.5 py-2 text-xs font-medium text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-45"
                    >
                      <option value="Auto">Auto</option>
                      <option value="Website">Website</option>
                      <option value="Web/Mobile App">Web/Mobile App</option>
                      <option value="Design">Design</option>
                      <option value="General">General</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="api-raw-request"
                    className="block text-[11px] font-medium text-[var(--ink-secondary)]"
                  >
                    {endpoint === 'analyze' ? 'rawRequest' : 'originalRequest'}
                  </label>
                  <textarea
                    id="api-raw-request"
                    value={rawRequest}
                    onChange={(e) => setRawRequest(e.target.value)}
                    rows={3}
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3 py-2 text-xs text-[var(--ink-primary)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none"
                  />
                </div>

                {endpoint === 'reconcile' && (
                  <>
                    <div>
                      <label
                        htmlFor="api-reply-text"
                        className="block text-[11px] font-medium text-[var(--ink-secondary)]"
                      >
                        replyText
                      </label>
                      <textarea
                        id="api-reply-text"
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        rows={2}
                        className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3 py-2 text-xs text-[var(--ink-primary)] focus:border-[var(--accent)] focus:bg-[var(--bg-surface)] focus:outline-none"
                      />
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-[var(--ink-secondary)]">
                        openDimensions ({openDimensions.length})
                      </span>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {CORE_BRIEF_DIMENSIONS.map((dim) => {
                          const checked = openDimensions.includes(dim.key);
                          return (
                            <button
                              key={dim.key}
                              type="button"
                              onClick={() => toggleOpenDimension(dim.key)}
                              aria-pressed={checked}
                              className={`rounded-md border px-2 py-1 font-mono text-[10.5px] transition-colors ${
                                checked
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent-soft-ink)]'
                                  : 'border-[var(--border-hairline)] bg-[var(--bg-inset)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                              }`}
                            >
                              {dim.key}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={
                isRunning ||
                isRunningAll ||
                ((endpoint === 'analyze' || endpoint === 'reconcile') &&
                  rawRequest.trim().length < 3) ||
                (endpoint === 'reconcile' && replyText.trim().length < 2)
              }
              onClick={handleRunRequest}
              data-testid="api-run-btn"
              className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-45"
            >
              {isRunning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isRunning ? 'Calling server…' : `Send ${method} ${path}`}
            </button>
          </section>

          {/* Code Snippet Terminal */}
          <section className="overflow-hidden rounded-xl border border-[var(--border-code)] bg-[var(--bg-code)] text-[var(--ink-code)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-code)] px-4 py-2.5">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'curl' as const, label: 'cURL' },
                    { id: 'js' as const, label: 'fetch (JS)' },
                    { id: 'python' as const, label: 'Python' },
                    { id: 'json' as const, label: 'JSON' },
                  ]
                ).map((lang) => (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => setSnippetLang(lang.id)}
                    className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                      snippetLang === lang.id
                        ? 'bg-[var(--bg-code-hover)] text-[var(--ink-code)]'
                        : 'text-[var(--ink-code-muted)] hover:text-[var(--ink-code)]'
                    }`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleCopySnippet}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--ink-code-muted)] hover:bg-[var(--bg-code-hover)] hover:text-[var(--ink-code)]"
              >
                {copiedSnippet ? (
                  <>
                    <Check className="h-3 w-3 text-sky-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto whitespace-pre-wrap break-words p-4 font-mono text-[11px] leading-relaxed text-[var(--ink-code)] opacity-90 pane-scroll">
              {snippet}
            </pre>
          </section>
        </div>

        {/* Right: Live JSON Response Console + Collapsible History */}
        <div className="space-y-4 lg:col-span-7">
          <section className="overflow-hidden rounded-xl border border-[var(--border-code)] bg-[var(--bg-code)] text-[var(--ink-code)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-code)] px-5 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-display text-sm font-bold">Live response</span>
                {lastEndpointLabel && (
                  <span className="font-mono text-[11px] text-[var(--ink-code-muted)]">
                    {lastEndpointLabel}
                  </span>
                )}
                {lastStatus !== null && lastLatency !== null && (
                  <span className="font-mono text-xs tabular-nums">
                    <span className={lastStatus < 300 ? 'text-emerald-400' : 'text-rose-400'}>
                      HTTP {lastStatus}
                    </span>
                    <span className="ml-2 text-[var(--ink-code-muted)]">{lastLatency} ms</span>
                  </span>
                )}
                {lastEngine && (
                  <span className="rounded bg-[var(--bg-code-hover)] px-2 py-0.5 font-mono text-[10.5px] text-sky-300">
                    {lastEngine}
                  </span>
                )}
              </div>

              {responseJson && (
                <button
                  type="button"
                  onClick={handleCopyResponse}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--ink-code-muted)] hover:bg-[var(--bg-code-hover)] hover:text-[var(--ink-code)]"
                >
                  {copiedResponse ? (
                    <>
                      <Check className="h-3 w-3 text-sky-400" />
                      Copied JSON
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy JSON
                    </>
                  )}
                </button>
              )}
            </div>

            {responseJson ? (
              <pre
                data-testid="api-response-output"
                className="max-h-[460px] overflow-auto whitespace-pre-wrap break-words p-5 font-mono text-[11.5px] leading-relaxed text-[var(--ink-code)] opacity-90 pane-scroll"
              >
                {responseJson}
              </pre>
            ) : (
              <div className="flex min-h-[340px] flex-col items-center justify-center px-6 py-12 text-center">
                <p className="font-mono text-xs text-[var(--ink-code-muted)]">
                  Ready to call{' '}
                  <span className="font-semibold text-sky-400">
                    {method} {path}
                  </span>
                </p>
                <p className="mt-1.5 max-w-sm text-xs text-[var(--ink-code-muted)] opacity-80">
                  Send a request on the left — or click &ldquo;Test all 4 endpoints&rdquo; above —
                  to inspect the exact verified JSON contract returned by your server.
                </p>
              </div>
            )}
          </section>

          {/* Collapsible Session History */}
          {callLogs.length > 0 && (
            <section className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                aria-expanded={showHistory}
                className="flex w-full items-center justify-between px-5 py-3 text-xs font-semibold text-[var(--ink-primary)]"
              >
                <span>Session call log ({callLogs.length})</span>
                {showHistory ? (
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                )}
              </button>

              {showHistory && (
                <ul className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] text-xs">
                  {callLogs.map((log) => (
                    <li
                      key={log.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          className={`font-mono text-[11px] font-bold tabular-nums ${
                            log.status < 300
                              ? 'text-[var(--status-ok)]'
                              : 'text-[var(--status-risk)]'
                          }`}
                        >
                          {log.status}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                          {log.timestamp}
                        </span>
                        <span className="font-mono font-semibold text-[var(--ink-primary)]">
                          {log.endpoint}
                        </span>
                        <span className="text-[var(--ink-secondary)]">{log.summary}</span>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                        {log.latencyMs} ms
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
