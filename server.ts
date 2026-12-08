import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  buildStructuredClientReplyFromPayload,
  DraftClientReplyRequestSchema,
} from './src/engine/clientReplyDraft.ts';
import { validateImageDataUrl } from './src/engine/imageValidation.ts';
import { runOfflineBriefEngine, runOfflineReplyReconciliation } from './src/engine/offlineEngine.ts';
import { AnalyzeRequestSchema, ReconcileReplyRequestSchema } from './src/engine/types.ts';
import {
  extractClientMessageFromImageWithGemini,
  reconcileClientReplyWithGemini,
  runHybridGeminiPipeline,
} from './src/server/geminiAgent.ts';
import {
  cleanOcrClientMessageWithGroq,
  draftClientReplyWithGroq,
  extractClientMessageFromImageWithGroq,
  getCachedActiveGroqModel,
  hasGroqApiKey,
  reconcileClientReplyWithGroq,
  runHybridGroqPipeline,
  warmGroqModels,
} from './src/server/groqAgent.ts';

let ocrWorkerPromise: Promise<import('tesseract.js').Worker> | null = null;

async function recognizeImageWithTesseract(
  base64Data: string,
): Promise<{ text: string; confidence: number }> {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = import('tesseract.js')
      .then((mod) => mod.createWorker('eng'))
      .catch((err) => {
        ocrWorkerPromise = null;
        throw err;
      });
  }
  try {
    const worker = await ocrWorkerPromise;
    const imgBuffer = Buffer.from(base64Data, 'base64');
    const { data } = await worker.recognize(imgBuffer);
    const cleaned = (data.text ?? '')
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { text: cleaned, confidence: typeof data.confidence === 'number' ? data.confidence : 0 };
  } catch (err) {
    // Reset worker so a single corrupt image or transient failure never poisons future uploads
    ocrWorkerPromise = null;
    throw err;
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;

// Stateless in-memory sliding-window per-IP rate limiter
const ipRequestTimestamps = new Map<string, number[]>();

function hasGeminiApiKey(): boolean {
  return Boolean(
    process.env.GEMINI_API_KEY &&
      process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY' &&
      process.env.GEMINI_API_KEY.trim().length >= 8,
  );
}

function apiRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const ip =
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : req.ip) || 'unknown';

  const now = Date.now();
  const timestamps = (ipRequestTimestamps.get(ip) ?? []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS,
  );

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    const retryAfterSec = Math.ceil((RATE_LIMIT_WINDOW_MS - (now - timestamps[0])) / 1000);
    res.setHeader('Retry-After', String(Math.max(1, retryAfterSec)));
    res.status(429).json({
      error: 'Rate limit exceeded. Please wait a moment before analyzing another request.',
      code: 'RATE_LIMITED',
      retryAfterSec,
    });
    return;
  }

  timestamps.push(now);
  ipRequestTimestamps.set(ip, timestamps);
  next();
}

function extractReadableErrorMessage(rawMsg: string): string {
  try {
    const parsed = JSON.parse(rawMsg) as { error?: { message?: string }; message?: string };
    if (parsed?.error?.message) return parsed.error.message;
    if (parsed?.message) return parsed.message;
  } catch {
    // Not raw JSON
  }
  return rawMsg;
}

function classifyAiError(err: unknown): { status: number; message: string; code: string } {
  const e = err as { status?: number; statusCode?: number; code?: string; message?: string };
  const rawMsg = e?.message || 'An unexpected error occurred during analysis.';
  const cleanMsg = extractReadableErrorMessage(rawMsg);

  if (e?.code === 'API_KEY_MISSING') {
    return { status: 503, message: cleanMsg, code: 'API_KEY_MISSING' };
  }
  if (
    e?.code === 'API_KEY_INVALID' ||
    rawMsg.includes('API_KEY_INVALID') ||
    rawMsg.includes('PERMISSION_DENIED') ||
    rawMsg.includes('Invalid API Key') ||
    e?.status === 401 ||
    e?.status === 403
  ) {
    return {
      status: 403,
      message:
        'AI key was rejected. Check your GROQ_API_KEY in Settings > Secrets, or use Quick check (Instant) instead.',
      code: 'API_KEY_INVALID',
    };
  }
  if (rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('rate_limit') || e?.status === 429) {
    return {
      status: 429,
      message:
        'AI usage limit reached. Retry in a few seconds, or run Quick check (Instant).',
      code: 'QUOTA_EXCEEDED',
    };
  }
  if (rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE') || rawMsg.includes('high demand')) {
    return {
      status: 503,
      message:
        'AI service is temporarily busy. Retry in a moment, or run Quick check (Instant) right away.',
      code: 'UPSTREAM_BUSY',
    };
  }
  return {
    status: 502,
    message: `Could not complete AI check: ${cleanMsg}`,
    code: 'UPSTREAM_AI_ERROR',
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Enable CORS & preflight on /api/* so external intake forms, Zapier, Slack, and fetch snippets work cleanly
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization');
    res.setHeader('Access-Control-Expose-Headers', 'X-BriefReady-Engine');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Dedicated larger body limit strictly for image-to-text photo/screenshot OCR
  app.post(
    '/api/extract-image-text',
    apiRateLimiter,
    express.json({ limit: '12mb' }),
    async (req, res) => {
      const validated = validateImageDataUrl(req.body?.imageDataUrl);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error, code: 'VALIDATION_ERROR' });
        return;
      }

      const { mimeType, base64Data } = validated.value;
      let ocrBase64 = base64Data;
      if (typeof req.body?.ocrImageDataUrl === 'string' && req.body.ocrImageDataUrl.trim()) {
        const validatedOcr = validateImageDataUrl(req.body.ocrImageDataUrl);
        if (validatedOcr.ok) {
          ocrBase64 = validatedOcr.value.base64Data;
        }
      }

      try {
        if (hasGroqApiKey()) {
          try {
            const result = await extractClientMessageFromImageWithGroq({ mimeType, base64Data });
            if (result.text.trim()) {
              res.setHeader('X-BriefReady-Engine', 'vision_groq');
              res.json(result);
              return;
            }
          } catch (groqErr) {
            const code = (groqErr as { code?: string })?.code;
            if (code !== 'NO_VISION_MODEL') {
              const mapped = classifyAiError(groqErr);
              console.warn(`[BriefReady] Groq Vision fallback (${mapped.code})`);
            }
          }
        }

        if (hasGeminiApiKey()) {
          try {
            const result = await extractClientMessageFromImageWithGemini({ mimeType, base64Data });
            if (result.text.trim()) {
              res.setHeader('X-BriefReady-Engine', 'vision_gemini');
              res.json(result);
              return;
            }
          } catch {
            // Fall through to local Tesseract OCR + Groq cleanup
          }
        }

        // Built-in OCR (preferring contrast-enhanced / dark-mode-inverted image) + dual-pass fallback
        let bestOcr = await recognizeImageWithTesseract(ocrBase64);
        if (
          ocrBase64 !== base64Data &&
          (!bestOcr.text || bestOcr.text.length < 12 || bestOcr.confidence < 52)
        ) {
          const secondPass = await recognizeImageWithTesseract(base64Data);
          if (
            secondPass.text &&
            (secondPass.confidence > bestOcr.confidence + 5 ||
              secondPass.text.length > bestOcr.text.length * 1.4)
          ) {
            bestOcr = secondPass;
          }
        }

        const rawOcr = bestOcr.text;
        if (!rawOcr) {
          res.setHeader('X-BriefReady-Engine', 'ocr_tesseract');
          res.json({ text: '', modelUsed: 'tesseract-eng', provider: 'ocr' });
          return;
        }

        if (hasGroqApiKey()) {
          try {
            const cleaned = await cleanOcrClientMessageWithGroq(rawOcr);
            res.setHeader('X-BriefReady-Engine', 'ocr_groq');
            res.json({
              text: cleaned.text,
              modelUsed: `tesseract+${cleaned.modelUsed}`,
              provider: 'groq',
            });
            return;
          } catch {
            // Return raw OCR text directly if cleanup call fails
          }
        }

        res.setHeader('X-BriefReady-Engine', 'ocr_tesseract');
        res.json({ text: rawOcr, modelUsed: 'tesseract-eng', provider: 'ocr' });
      } catch (err) {
        const mapped = classifyAiError(err);
        res.status(mapped.status).json({
          error: mapped.message,
          code: mapped.code,
        });
      }
    },
  );

  app.use(express.json({ limit: '64kb' }));

  const healthPayload = () => {
    const groqReady = hasGroqApiKey();
    const geminiReady = hasGeminiApiKey();
    const activeProvider = groqReady ? 'groq' : geminiReady ? 'gemini' : 'offline_ml';
    return {
      status: 'ok',
      provider: activeProvider,
      activeProvider,
      hasGroqKey: groqReady,
      hasGeminiKey: geminiReady,
      groqModel: getCachedActiveGroqModel(),
    };
  };

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/health', (_req, res) => {
    res.json(healthPayload());
  });

  app.post('/api/analyze', apiRateLimiter, async (req, res) => {
    const parsed = AnalyzeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid request payload.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const { rawRequest, domainLens, mode, piiRedacted, piiRedactionCount } = parsed.data;

    if (mode === 'offline_ml') {
      const analysis = runOfflineBriefEngine({
        rawRequest,
        domainLens,
        piiRedacted,
        piiRedactionCount,
      });
      res.json(analysis);
      return;
    }

    const payload = { rawRequest, domainLens, piiRedacted, piiRedactionCount };

    try {
      if (hasGroqApiKey()) {
        try {
          const analysis = await runHybridGroqPipeline(payload);
          res.setHeader('X-BriefReady-Engine', 'hybrid_groq');
          res.json(analysis);
          return;
        } catch (groqErr) {
          const mapped = classifyAiError(groqErr);
          console.warn(`[BriefReady] Groq analyze fallback (${mapped.code})`);
          if (hasGeminiApiKey()) {
            try {
              const analysis = await runHybridGeminiPipeline(payload);
              res.setHeader('X-BriefReady-Engine', 'hybrid_gemini');
              res.json(analysis);
              return;
            } catch {
              // Fall through to deterministic verifier below
            }
          }
          // Seamless server-side deterministic fallback so mobile/live users never hit a broken 502 wall
          const fallbackAnalysis = runOfflineBriefEngine(payload);
          res.setHeader('X-BriefReady-Engine', 'offline_ml_fallback');
          res.json(fallbackAnalysis);
          return;
        }
      }

      if (hasGeminiApiKey()) {
        try {
          const analysis = await runHybridGeminiPipeline(payload);
          res.setHeader('X-BriefReady-Engine', 'hybrid_gemini');
          res.json(analysis);
          return;
        } catch {
          const fallbackAnalysis = runOfflineBriefEngine(payload);
          res.setHeader('X-BriefReady-Engine', 'offline_ml_fallback');
          res.json(fallbackAnalysis);
          return;
        }
      }

      // Neither cloud key configured: run instant deterministic ML engine cleanly so the workflow never stalls
      const analysis = runOfflineBriefEngine(payload);
      res.setHeader('X-BriefReady-Engine', 'offline_ml');
      res.json(analysis);
    } catch (err) {
      const mapped = classifyAiError(err);
      res.status(mapped.status).json({
        error: mapped.message,
        code: mapped.code,
        canFallbackOffline: true,
      });
    }
  });

  app.post('/api/reconcile-reply', apiRateLimiter, async (req, res) => {
    const parsed = ReconcileReplyRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid client reply payload.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const { originalRequest, replyText, openDimensions, mode } = parsed.data;

    if (mode === 'offline_ml') {
      const result = runOfflineReplyReconciliation(replyText, openDimensions);
      res.json(result);
      return;
    }

    try {
      if (hasGroqApiKey()) {
        try {
          const result = await reconcileClientReplyWithGroq({
            originalRequest,
            replyText,
            openDimensions,
          });
          res.setHeader('X-BriefReady-Engine', 'hybrid_groq');
          res.json(result);
          return;
        } catch (groqErr) {
          const mapped = classifyAiError(groqErr);
          console.warn(`[BriefReady] Groq reply reconcile fallback (${mapped.code})`);
          if (hasGeminiApiKey()) {
            try {
              const result = await reconcileClientReplyWithGemini({
                originalRequest,
                replyText,
                openDimensions,
              });
              res.setHeader('X-BriefReady-Engine', 'hybrid_gemini');
              res.json(result);
              return;
            } catch {
              // Fall through to deterministic reconciler below
            }
          }
          const fallbackResult = runOfflineReplyReconciliation(replyText, openDimensions);
          res.setHeader('X-BriefReady-Engine', 'offline_ml_fallback');
          res.json(fallbackResult);
          return;
        }
      }

      if (hasGeminiApiKey()) {
        try {
          const result = await reconcileClientReplyWithGemini({
            originalRequest,
            replyText,
            openDimensions,
          });
          res.setHeader('X-BriefReady-Engine', 'hybrid_gemini');
          res.json(result);
          return;
        } catch {
          const fallbackResult = runOfflineReplyReconciliation(replyText, openDimensions);
          res.setHeader('X-BriefReady-Engine', 'offline_ml_fallback');
          res.json(fallbackResult);
          return;
        }
      }

      const result = runOfflineReplyReconciliation(replyText, openDimensions);
      res.setHeader('X-BriefReady-Engine', 'offline_ml');
      res.json(result);
    } catch (err) {
      const mapped = classifyAiError(err);
      res.status(mapped.status).json({
        error: mapped.message,
        code: mapped.code,
        canFallbackOffline: true,
      });
    }
  });

  app.post('/api/draft-client-reply', apiRateLimiter, async (req, res) => {
    const parsed = DraftClientReplyRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid client reply draft request.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const payload = parsed.data;
    const deterministic = buildStructuredClientReplyFromPayload(payload);

    if (
      payload.readinessScore >= 100 &&
      payload.missingItems.length === 0 &&
      payload.vagueItems.length === 0 &&
      payload.clashes.length === 0
    ) {
      res.setHeader('X-BriefReady-Engine', 'deterministic');
      res.json(deterministic);
      return;
    }

    if (hasGroqApiKey()) {
      try {
        const aiReply = await draftClientReplyWithGroq(payload);
        res.setHeader('X-BriefReady-Engine', 'hybrid_groq');
        res.json({
          subject: aiReply.subject,
          message: aiReply.message,
          missingCount: payload.missingItems.length,
          vagueCount: payload.vagueItems.length,
          clashCount: payload.clashes.length,
          engineUsed: 'groq',
          modelUsed: aiReply.modelUsed,
        });
        return;
      } catch (groqErr) {
        const mapped = classifyAiError(groqErr);
        console.warn(`[BriefReady] Groq client-reply fallback (${mapped.code})`);
      }
    }

    res.setHeader('X-BriefReady-Engine', 'deterministic_fallback');
    res.json(deterministic);
  });

  // Never serve HTML for unknown /api/* paths
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
  });

  // Always return clean JSON on malformed JSON bodies or unexpected API errors
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api/')) {
      next(err);
      return;
    }
    const status = (err as { status?: number; statusCode?: number })?.status ?? 400;
    const isJsonSyntax = err instanceof SyntaxError && 'body' in err;
    res.status(isJsonSyntax ? 400 : status).json({
      error: isJsonSyntax ? 'Malformed JSON request body.' : 'Request could not be processed.',
      code: isJsonSyntax ? 'INVALID_JSON' : 'SERVER_ERROR',
      canFallbackOffline: true,
    });
  });

  // Mount Vite middleware in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    warmGroqModels();
    console.log(`BriefReady server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BriefReady server:', err);
  process.exit(1);
});
