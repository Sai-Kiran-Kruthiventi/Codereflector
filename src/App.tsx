import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowRight,
  Send,
  AlertTriangle,
  FileCode,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Loader2,
  Terminal
} from 'lucide-react';
import heroDeskImage from './assets/images/hero_developer_desk_1790418727230.jpg';
import {
  IndexedRepository,
  ChatMessage,
  PresetRepoMeta,
  GroundedAnswer
} from './types';
import { DEMO_REPOSITORIES } from './data/demoRepositories';
import { CodeBlockViewer } from './components/CodeBlockViewer';
import { RepoInspectorPanel } from './components/RepoInspectorPanel';
import { UploadIndexPanel } from './components/UploadIndexPanel';

/**
 * Synchronous initial fallback state built from DEMO_REPOSITORIES[0] so the UI renders with zero flash
 * while syncing with the backend.
 */
function createInitialRepoSnapshot(): IndexedRepository {
  const seed = DEMO_REPOSITORIES[0];
  const files = seed.files.map((f) => {
    const lines = f.content.split('\n');
    const ext = f.path.slice(f.path.lastIndexOf('.'));
    const language =
      ext === '.ts'
        ? 'TypeScript'
        : ext === '.py'
        ? 'Python'
        : ext === '.sql'
        ? 'SQL'
        : 'TypeScript';
    return {
      path: f.path,
      name: f.path.split('/').pop() || f.path,
      language,
      sizeBytes: f.content.length,
      lineCount: lines.length,
      content: f.content,
      imports: [],
      exports: [],
      symbols: [
        {
          name: f.path.includes('authGuard')
            ? 'requireAuth'
            : f.path.includes('tokenService')
            ? 'verifyAccessToken'
            : f.path.includes('stripeWebhook')
            ? 'stripeWebhookHandler'
            : 'moduleEntry',
          kind: 'function' as const,
          startLine: 1,
          endLine: lines.length,
          signature: f.path
        }
      ],
      summary: `Source module ${f.path} (${lines.length} lines).`
    };
  });

  return {
    id: seed.id,
    name: seed.name,
    sourceType: 'preset',
    sourceUrl: seed.sourceUrl,
    branch: seed.branch,
    indexedAt: new Date().toISOString(),
    totalFiles: files.length,
    totalLines: files.reduce((a, b) => a + b.lineCount, 0),
    totalBytes: files.reduce((a, b) => a + b.sizeBytes, 0),
    formattedSize: '14 KB',
    totalChunks: 22,
    totalSymbols: 18,
    languages: [
      { language: 'TypeScript', fileCount: 8, lineCount: 410, bytes: 11800, percentage: 82 },
      { language: 'Python', fileCount: 1, lineCount: 38, bytes: 1200, percentage: 11 },
      { language: 'SQL', fileCount: 1, lineCount: 14, bytes: 520, percentage: 7 }
    ],
    files,
    chunks: [],
    architecture: {
      overview:
        'acme-cloud/payment-gateway-service is organized into 4 architectural layers across 10 indexed source files, with entry orchestration in src/server/app.ts and security enforcement in src/middleware/authGuard.ts.',
      entryPoints: ['src/server/app.ts'],
      authPattern:
        'Centralized guard pattern in src/middleware/authGuard.ts verifying Bearer JWTs, scopes, MFA step-up, and x-tenant-id headers before setting PostgreSQL RLS session context.',
      dataFlow:
        'Requests enter via src/server/app.ts, pass through rate limiting and src/middleware/authGuard.ts, and execute isolated state mutations inside src/db/tenantContext.ts.',
      asciiDiagram: [
        `[ Inbound Request / Event ]`,
        `           │`,
        `           ▼`,
        `┌──────────────────────────────────────────────────────────────┐`,
        `│ 1. Ingress & Middleware (src/server/app.ts                 ) │`,
        `│    • Webhook raw-body bypass OR JSON parser + Rate Limiter   │`,
        `└──────────────────────────────┬───────────────────────────────┘`,
        `                               │`,
        `                               ▼`,
        `┌──────────────────────────────────────────────────────────────┐`,
        `│ 2. Security & Auth Guard (src/middleware/authGuard.ts      ) │`,
        `│    • JWT / HMAC verification + Scope check + Tenant binding  │`,
        `└──────────────────────────────┬───────────────────────────────┘`,
        `                               │`,
        `                               ▼`,
        `┌──────────────────────────────────────────────────────────────┐`,
        `│ 3. Domain Handlers & Persistence (src/db/tenantContext.ts  ) │`,
        `│    • Tenant-scoped transactions & Row-Level Security (RLS)   │`,
        `└──────────────────────────────────────────────────────────────┘`
      ].join('\n'),
      layers: [
        {
          name: 'HTTP Ingress & Routing Layer',
          role: 'Registers middleware ordering, body parsers, webhook endpoints, and domain REST routers.',
          files: ['src/server/app.ts', 'src/routes/checkoutRoutes.ts', 'src/routes/payoutRoutes.ts', 'src/webhooks/stripeWebhook.ts'],
          dependsOn: ['Authentication & Policy Guard Layer', 'Persistence & Multi-Tenant Layer']
        },
        {
          name: 'Authentication & Policy Guard Layer',
          role: 'Verifies Bearer JWTs, enforces MFA step-up & scopes, and binds tenant context.',
          files: ['src/middleware/authGuard.ts', 'src/services/tokenService.ts'],
          dependsOn: ['Persistence & Multi-Tenant Layer']
        },
        {
          name: 'Persistence & Multi-Tenant Layer',
          role: 'Manages transactional boundaries, session revocation state, and Row-Level Security (RLS) isolation.',
          files: ['src/db/tenantContext.ts', 'src/db/sessionStore.ts', 'migrations/004_auth_sessions_and_rls.sql'],
          dependsOn: []
        }
      ],
      criticalInvariants: [
        'src/server/app.ts (L12): Webhook routes MUST be mounted with rawBodyWebhookParser BEFORE global jsonBodyParser is registered, or HMAC signature verification fails.',
        'src/db/tenantContext.ts (L11): Every database query on multi-tenant tables relies on PostgreSQL Row-Level Security (RLS) reading app.current_tenant_id.'
      ]
    },
    suggestedQuestions: seed.suggestedQuestions
  };
}

function createInitialMessages(repo: IndexedRepository): ChatMessage[] {
  const authFile = repo.files.find((f) => f.path.includes('authGuard.ts')) || repo.files[1];
  const checkoutFile = repo.files.find((f) => f.path.includes('checkoutRoutes.ts')) || repo.files[3];

  const initialAnswer: GroundedAnswer = {
    headline:
      'Attach requireAuth({ scopes, enforceMfa }) from src/middleware/authGuard.ts to your Express route definition and execute queries inside executeInTenantTransaction.',
    explanation:
      'In acme-cloud/payment-gateway-service, authentication is enforced per route using the requireAuth factory in src/middleware/authGuard.ts (lines 24–101). It verifies the Bearer JWT signature via verifyAccessToken, validates that the x-tenant-id header matches the token tenantId claim, checks live session revocation in src/db/sessionStore.ts, enforces optional MFA step-up for high-risk mutations, and binds app.current_tenant_id for PostgreSQL Row-Level Security.',
    whereToLook: [
      {
        filePath: 'src/middleware/authGuard.ts',
        lines: 'L24–L101',
        reason: 'Defines requireAuth(options) which validates Bearer JWTs, x-tenant-id headers, scopes, MFA claims, and sets tenant context.'
      },
      {
        filePath: 'src/routes/checkoutRoutes.ts',
        lines: 'L11–L42',
        reason: 'Canonical example of attaching requireAuth({ scopes: [\'checkout:write\'] }) to a domain endpoint.'
      },
      {
        filePath: 'src/routes/payoutRoutes.ts',
        lines: 'L12–L20',
        reason: 'Shows how high-risk financial endpoints enable enforceMfa: true alongside multi-scope requirements.'
      }
    ],
    howToImplement: [
      'Import { requireAuth } from "../middleware/authGuard" and { executeInTenantTransaction } from "../db/tenantContext" in your router file.',
      'Pass requireAuth({ scopes: ["your_domain:read_or_write"], enforceMfa: false }) as the route middleware before your async handler.',
      'Ensure client callers include both "Authorization: Bearer <jwt>" and "x-tenant-id: <tenantId>" headers, then wrap database operations in executeInTenantTransaction(req.tenantId!, async (tx) => { ... }).'
    ],
    codeReferences: [
      {
        filePath: 'src/middleware/authGuard.ts',
        startLine: 24,
        endLine: 78,
        language: 'TypeScript',
        symbolName: 'requireAuth',
        code: authFile.content.split('\n').slice(23, 78).join('\n'),
        annotation: 'Core authentication middleware verifying JWT, x-tenant-id header matching, session revocation, and MFA step-up.',
        matchType: 'hybrid',
        score: 0.97
      },
      {
        filePath: 'src/routes/checkoutRoutes.ts',
        startLine: 10,
        endLine: 36,
        language: 'TypeScript',
        symbolName: 'POST /sessions',
        code: checkoutFile.content.split('\n').slice(9, 36).join('\n'),
        annotation: 'Production route pattern combining requireAuth({ scopes: ["checkout:write"] }) with executeInTenantTransaction.',
        matchType: 'semantic-rag',
        score: 0.93
      }
    ],
    riskWarning: {
      title: 'Two Critical Breaking-Change Risks When Adding Authentication',
      severity: 'HIGH',
      impactedFiles: [
        'src/server/app.ts',
        'src/webhooks/stripeWebhook.ts',
        'migrations/004_auth_sessions_and_rls.sql'
      ],
      whatCouldBreak:
        '1) Never register requireAuth globally in src/server/app.ts ahead of /api/v1/webhooks/stripe — Stripe webhooks do not send Bearer JWTs or x-tenant-id headers and will fail with 401. 2) Never query checkout_sessions or payouts without requireAuth (or setTenantContext), because Migration 004 enables PostgreSQL Row-Level Security (RLS) on current_setting("app.current_tenant_id"), which throws a runtime error or returns 0 rows if unset.',
      safePattern:
        'Attach requireAuth at the individual router/endpoint level (as in src/routes/checkoutRoutes.ts) and always run SQL queries inside executeInTenantTransaction(req.tenantId!, ...).'
    },
    pipelineTrace: [
      {
        stepNumber: 1,
        name: 'User question',
        role: 'Code Navigator step parses intent, symbols, and conversation history',
        durationMs: 11,
        detail: 'Mapped authentication & route protection query across 10 files and 18 AST symbols.',
        metadata: ['src/middleware/authGuard.ts (requireAuth)', 'src/routes/checkoutRoutes.ts (POST /sessions)']
      },
      {
        stepNumber: 2,
        name: 'Retrieve context',
        role: 'RAG vector store + keyword/filename fallback finds relevant code patterns',
        durationMs: 19,
        detail: 'Retrieved top 2 chunks (2 vector hits, 2 keyword/symbol matches) from 22 indexed chunks.',
        metadata: ['src/middleware/authGuard.ts:L24-78 (97%)', 'src/routes/checkoutRoutes.ts:L10-36 (93%)']
      },
      {
        stepNumber: 3,
        name: 'Reason and explain',
        role: 'LLM synthesizes retrieved code context and multi-turn history',
        durationMs: 184,
        detail: 'Synthesized architectural explanation and RLS + webhook breaking-change analysis.'
      },
      {
        stepNumber: 4,
        name: 'Repository answer',
        role: 'Where to look, how to implement, what could break',
        durationMs: 9,
        detail: 'Verified exact file citations and attached HIGH severity breaking-change callout.'
      }
    ]
  };

  return [
    {
      id: 'init-user-1',
      role: 'user',
      content: 'How do I add authentication to a new route?',
      timestamp: 'Indexed Workspace Demo'
    },
    {
      id: 'init-assistant-1',
      role: 'assistant',
      content: initialAnswer.headline,
      timestamp: 'Grounded in acme-cloud/payment-gateway-service',
      groundedAnswer: initialAnswer
    }
  ];
}

export default function App() {
  const [repository, setRepository] = useState<IndexedRepository>(() => createInitialRepoSnapshot());
  const [presets, setPresets] = useState<PresetRepoMeta[]>([
    {
      id: 'acme-payment-gateway',
      name: 'acme-cloud/payment-gateway-service',
      description: 'Multi-tenant payment gateway, JWT + MFA auth middleware, Stripe webhooks, and PostgreSQL RLS ledger.',
      url: 'https://github.com/acme-cloud/payment-gateway-service',
      primaryLanguage: 'TypeScript',
      fileCount: 10
    },
    {
      id: 'nimbus-rag-worker',
      name: 'nimbus-ai/rag-document-worker',
      description: 'Python FastAPI & pgvector hybrid search service with reciprocal rank fusion and API key auth.',
      url: 'https://github.com/nimbus-ai/rag-document-worker',
      primaryLanguage: 'Python',
      fileCount: 4
    },
    {
      id: 'orbital-scheduler',
      name: 'orbital-ops/distributed-scheduler',
      description: 'Distributed cron & lease-lock execution engine in TypeScript with fencing tokens and worker HMAC auth.',
      url: 'https://github.com/orbital-ops/distributed-scheduler',
      primaryLanguage: 'TypeScript',
      fileCount: 2
    }
  ]);

  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    createInitialMessages(createInitialRepoSnapshot())
  );
  const [questionInput, setQuestionInput] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [activePipelineStep, setActivePipelineStep] = useState<number>(0);
  const [askError, setAskError] = useState<string | null>(null);
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({
    'init-assistant-1': true
  });

  const [selectedFilePath, setSelectedFilePath] = useState<string | null>('src/middleware/authGuard.ts');
  const [highlightedRange, setHighlightedRange] = useState<{ startLine: number; endLine: number } | null>({
    startLine: 24,
    endLine: 78
  });
  const [heroImageError, setHeroImageError] = useState(false);

  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  // Sync with backend on mount to load full AST symbols and chunks
  useEffect(() => {
    async function syncBackend() {
      try {
        const [currRes, presetRes] = await Promise.all([
          fetch('/api/repo/current'),
          fetch('/api/repo/presets')
        ]);
        if (currRes.ok) {
          const currData = await currRes.json();
          if (currData.repository) {
            setRepository(currData.repository);
          }
        }
        if (presetRes.ok) {
          const presetData = await presetRes.json();
          if (presetData.presets) {
            setPresets(presetData.presets);
          }
        }
      } catch {
        // Fallback snapshot already active
      }
    }
    syncBackend();
  }, []);

  const handleInspectFile = (filePath: string, startLine?: number, endLine?: number) => {
    setSelectedFilePath(filePath);
    if (startLine && endLine) {
      setHighlightedRange({ startLine, endLine });
    } else {
      setHighlightedRange(null);
    }
  };

  const handleRepositoryIndexed = (newRepo: IndexedRepository) => {
    setRepository(newRepo);
    setSelectedFilePath(newRepo.files[0]?.path || null);
    setHighlightedRange(null);
    setAskError(null);

    // Automatically run the first suggested question on the newly indexed repository
    const firstQuestion = newRepo.suggestedQuestions[0] || 'How do I add authentication?';
    if (newRepo.id === 'acme-payment-gateway') {
      setMessages(createInitialMessages(newRepo));
    } else {
      setMessages([]);
      void submitQuestion(firstQuestion, []);
    }
  };

  const submitQuestion = async (rawQuestion: string, currentHistory: ChatMessage[] = messages) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed || isAsking) return;

    setAskError(null);
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    const updatedMessages = [...currentHistory, userMsg];
    setMessages(updatedMessages);
    setQuestionInput('');
    setIsAsking(true);
    setActivePipelineStep(1);

    const t1 = setTimeout(() => setActivePipelineStep(2), 240);
    const t2 = setTimeout(() => setActivePipelineStep(3), 520);
    const t3 = setTimeout(() => setActivePipelineStep(4), 850);

    try {
      const historyPayload = updatedMessages.slice(-6).map((m) => ({
        role: m.role,
        content: m.groundedAnswer
          ? `${m.groundedAnswer.headline} ${m.groundedAnswer.explanation}`
          : m.content
      }));

      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          history: historyPayload
        })
      });

      const data = await res.json();
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      setIsAsking(false);
      setActivePipelineStep(0);

      if (!res.ok || !data.answer) {
        setAskError(data.error || 'Could not generate a grounded answer for that question.');
        return;
      }

      const answer = data.answer as GroundedAnswer;
      const assistantId = `assistant-${Date.now()}`;
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: answer.headline,
        timestamp: `Grounded in ${repository.name}`,
        groundedAnswer: answer
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setExpandedTraces((prev) => ({ ...prev, [assistantId]: true }));

      // Automatically highlight the primary cited file in the Repository Info Panel
      if (answer.codeReferences?.[0]) {
        const primary = answer.codeReferences[0];
        setSelectedFilePath(primary.filePath);
        setHighlightedRange({ startLine: primary.startLine, endLine: primary.endLine });
      }
    } catch (err) {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      setIsAsking(false);
      setActivePipelineStep(0);
      setAskError(
        err instanceof Error
          ? err.message
          : 'Network error while querying repository index.'
      );
    }
  };

  const scrollToWorkspaceAsk = () => {
    const el = document.getElementById('workspace-ask');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
      setTimeout(() => chatInputRef.current?.focus(), 400);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0B1221]">
      {/* TOP BAR CONTRACT: 3 Zones (1: Single Brand Title, 2: 4 Nav Links, 3: 1 Primary Action) */}
      <header className="sticky top-0 z-40 bg-[#0A0F1D] text-white border-b border-[#1E293B]">
        <div className="max-w-[1380px] mx-auto px-6 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#top"
            className="text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            CodeReflector
          </a>

          {/* Zone 2: 4 clean text navigation links */}
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-[#CBD5E1]">
            <a
              href="#bottleneck"
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap"
            >
              The Bottleneck
            </a>
            <a
              href="#how-it-works"
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap"
            >
              How It Works
            </a>
            <a
              href="#workspace"
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap"
            >
              Live Workspace
            </a>
            <a
              href="#outcome"
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap"
            >
              The Outcome
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <a
              href="#workspace"
              className="px-4 py-2 text-xs font-bold text-white bg-[#1D4ED8] hover:bg-[#2563EB] transition-colors whitespace-nowrap"
            >
              Upload Repository
            </a>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* =====================================================================
            1. HERO / OPENING DARK CONTRAST SECTION (Matches Deck Cover Slide)
        ===================================================================== */}
        <section className="bg-[#0A0F1D] text-white py-16 md:py-24 border-b border-[#1E293B]">
          <div className="max-w-[1380px] mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              {/* Left Column: Pitch Headline & Loop Strip */}
              <div className="lg:col-span-7 space-y-6">
                <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#60A5FA]">
                  CODEREFLECTOR · CODEBASE ONBOARDING, MADE FASTER
                </div>

                <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.06] text-white text-balance">
                  We just saved a developer 20 hours.
                </h1>

                <p className="text-base sm:text-lg text-[#CBD5E1] leading-relaxed max-w-2xl">
                  Upload a GitHub repository or ZIP. CodeReflector reads and indexes your codebase so developers can ask natural-language questions and get exact file paths, real code patterns, and breaking-change warnings grounded in your team’s own code — not generic advice.
                </p>

                {/* Primary CTA Row */}
                <div className="pt-2 flex flex-wrap items-center gap-4">
                  <a
                    href="#workspace"
                    className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#1D4ED8] hover:bg-[#2563EB] text-white text-sm font-bold transition-colors whitespace-nowrap"
                  >
                    <span>Upload & Index a Repository</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>
                  <button
                    type="button"
                    onClick={scrollToWorkspaceAsk}
                    className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#1E293B] hover:bg-[#334155] text-white text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>Try Live Q&A ("How do I add authentication?")</span>
                  </button>
                </div>

                {/* Visible 3-Step CodeReflector Loop in Hero */}
                <div className="pt-8 grid grid-cols-3 gap-6 border-t border-[#1E293B]">
                  <div>
                    <div className="text-2xl font-extrabold text-[#60A5FA] tabular-nums">
                      01
                    </div>
                    <div className="h-0.5 w-10 bg-[#1D4ED8] mt-1 mb-2" />
                    <div className="text-sm font-bold text-white">Upload</div>
                    <div className="text-xs text-[#94A3B8] mt-0.5">
                      GitHub repository or ZIP archive
                    </div>
                  </div>

                  <div>
                    <div className="text-2xl font-extrabold text-[#60A5FA] tabular-nums">
                      02
                    </div>
                    <div className="h-0.5 w-10 bg-[#1D4ED8] mt-1 mb-2" />
                    <div className="text-sm font-bold text-white">Index</div>
                    <div className="text-xs text-[#94A3B8] mt-0.5">
                      AI reads AST symbols & chunks code
                    </div>
                  </div>

                  <div>
                    <div className="text-2xl font-extrabold text-[#60A5FA] tabular-nums">
                      03
                    </div>
                    <div className="h-0.5 w-10 bg-[#1D4ED8] mt-1 mb-2" />
                    <div className="text-sm font-bold text-white">Ask</div>
                    <div className="text-xs text-[#94A3B8] mt-0.5">
                      Grounded answers with line numbers
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Sober Documentary Photo + Grounded Answer Preview */}
              <div className="lg:col-span-5 space-y-4">
                <div className="relative overflow-hidden bg-[#0F172A] border border-[#1E293B]">
                  {!heroImageError ? (
                    <img
                      src={heroDeskImage}
                      alt="Software engineer working at a dual-monitor desk reviewing repository source code"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImageError(true)}
                      className="w-full h-52 object-cover object-center opacity-90"
                    />
                  ) : (
                    <div className="w-full h-52 bg-[#0F172A] flex items-center justify-center p-6">
                      <Terminal className="w-10 h-10 text-[#60A5FA]" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0A0F1D] via-[#0A0F1D]/40 to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-[#CBD5E1]">
                    <span className="font-mono font-semibold text-white">
                      acme-cloud/payment-gateway-service
                    </span>
                    <span className="font-mono tabular-nums text-[#60A5FA]">
                      10 files · RAG Indexed
                    </span>
                  </div>
                </div>

                {/* Deck Example Preview Card: "How do I add authentication?" */}
                <div className="bg-[#0F172A] border border-[#1E293B] p-5 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold uppercase tracking-wider text-[#60A5FA]">
                      EXAMPLE GROUNDED QUERY
                    </span>
                    <span className="font-mono text-[#94A3B8]">
                      Upload → Index → Ask
                    </span>
                  </div>

                  <div className="text-sm font-bold text-white">
                    “How do I add authentication?”
                  </div>

                  <div className="p-3 bg-[#0A0F1D] border-l-2 border-[#1D4ED8] font-mono text-xs space-y-1">
                    <div className="text-[#60A5FA]">
                      src/middleware/authGuard.ts · Lines 24–78
                    </div>
                    <div className="text-[#F8FAFC]">
                      requireAuth(&#123; scopes: ['checkout:write'], enforceMfa: true &#125;)
                    </div>
                  </div>

                  <div className="p-3 bg-[#1E293B]/70 border-l-2 border-white text-xs text-[#E2E8F0]">
                    <strong className="text-white uppercase tracking-wider mr-1.5">
                      Warning:
                    </strong>
                    Do not mount <code className="font-mono">requireAuth</code> ahead of{' '}
                    <code className="font-mono">/api/v1/webhooks/stripe</code> or omit{' '}
                    <code className="font-mono">x-tenant-id</code> (breaks PostgreSQL RLS).
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            2. THE ONBOARDING BOTTLENECK SECTION (Matches Deck 4-Card Grid)
        ===================================================================== */}
        <section id="bottleneck" className="py-20 bg-white border-b border-[#E2E8F0]">
          <div className="max-w-[1380px] mx-auto px-6">
            <div className="max-w-3xl">
              <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#1D4ED8] mb-2">
                THE ONBOARDING BOTTLENECK
              </div>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-[#0B1221] tracking-tight text-balance">
                Every new hire spends weeks reverse-engineering unwritten codebase rules.
              </h2>
              <p className="mt-3 text-base text-[#475569] leading-relaxed">
                The result: 20+ hours lost per hire, senior engineers interrupted repeatedly, and avoidable regressions pushed to production.
              </p>
            </div>

            {/* 4 Soft Light-Gray Rectangular Panels (Flat fill, no borders, no shadow) */}
            <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="bg-[#F3F4F6] p-7">
                <div className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] mb-2">
                  01 · RAMP-UP TIME
                </div>
                <div className="text-2xl font-extrabold text-[#0B1221] tracking-tight tabular-nums">
                  2–4 weeks
                </div>
                <p className="mt-2.5 text-sm text-[#475569] leading-relaxed">
                  New developers spend 2 to 4 weeks reading and reverse-engineering an unfamiliar codebase before shipping confidently.
                </p>
              </div>

              <div className="bg-[#F3F4F6] p-7">
                <div className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] mb-2">
                  02 · SENIOR INTERRUPTIONS
                </div>
                <div className="text-2xl font-extrabold text-[#0B1221] tracking-tight">
                  Repeated questions
                </div>
                <p className="mt-2.5 text-sm text-[#475569] leading-relaxed">
                  Senior developers get pulled out of deep work to answer the exact same architectural and setup questions repeatedly.
                </p>
              </div>

              <div className="bg-[#F3F4F6] p-7">
                <div className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] mb-2">
                  03 · TRIBAL CONTEXT
                </div>
                <div className="text-2xl font-extrabold text-[#0B1221] tracking-tight">
                  Knowledge loss
                </div>
                <p className="mt-2.5 text-sm text-[#475569] leading-relaxed">
                  When experienced developers leave the team, their unspoken knowledge of edge cases and invariants leaves with them.
                </p>
              </div>

              <div className="bg-[#F3F4F6] p-7">
                <div className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] mb-2">
                  04 · FRAGILE CHANGES
                </div>
                <div className="text-2xl font-extrabold text-[#0B1221] tracking-tight">
                  Quality risk
                </div>
                <p className="mt-2.5 text-sm text-[#475569] leading-relaxed">
                  Misunderstanding how existing modules fit together creates subtle bugs, broken middleware ordering, and bad patterns.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            3. "HOW IT WORKS" SECTION (3-Step Loop + 4-Step Answer Pipeline)
        ===================================================================== */}
        <section id="how-it-works" className="py-20 bg-white border-b border-[#E2E8F0]">
          <div className="max-w-[1380px] mx-auto px-6 space-y-16">
            {/* Part A: The CodeReflector Loop */}
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#1D4ED8] mb-2">
                HOW IT WORKS · THE CODEREFLECTOR LOOP
              </div>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-[#0B1221] tracking-tight text-balance">
                Upload → Index → Ask. Grounded in your repository, not guesswork.
              </h2>

              <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-8">
                <div className="bg-[#F3F4F6] p-7">
                  <div className="text-3xl font-extrabold text-[#1D4ED8] tabular-nums">
                    01
                  </div>
                  <div className="h-0.5 w-12 bg-[#1D4ED8] mt-2 mb-4" />
                  <h3 className="text-lg font-extrabold text-[#0B1221]">
                    Upload — a GitHub repository or ZIP
                  </h3>
                  <p className="mt-2 text-sm text-[#475569] leading-relaxed">
                    Point CodeReflector at a GitHub repository URL or drop a project ZIP archive. Source files are filtered and ingested automatically.
                  </p>
                </div>

                <div className="bg-[#F3F4F6] p-7">
                  <div className="text-3xl font-extrabold text-[#1D4ED8] tabular-nums">
                    02
                  </div>
                  <div className="h-0.5 w-12 bg-[#1D4ED8] mt-2 mb-4" />
                  <h3 className="text-lg font-extrabold text-[#0B1221]">
                    Index — AI reads and indexes the codebase
                  </h3>
                  <p className="mt-2 text-sm text-[#475569] leading-relaxed">
                    Files are parsed by language to extract functions, classes, and imports, then chunked with exact line numbers into a RAG vector store.
                  </p>
                </div>

                <div className="bg-[#F3F4F6] p-7">
                  <div className="text-3xl font-extrabold text-[#1D4ED8] tabular-nums">
                    03
                  </div>
                  <div className="h-0.5 w-12 bg-[#1D4ED8] mt-2 mb-4" />
                  <h3 className="text-lg font-extrabold text-[#0B1221]">
                    Ask — natural-language questions
                  </h3>
                  <p className="mt-2 text-sm text-[#475569] leading-relaxed">
                    Developers ask how features work in plain English and receive exact file paths, real code snippets, and breaking-change warnings.
                  </p>
                </div>
              </div>
            </div>

            {/* Part B: The 4-Step Answer Pipeline */}
            <div className="pt-6 border-t border-[#E2E8F0]">
              <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#1D4ED8] mb-2">
                THE ANSWER PIPELINE
              </div>
              <h3 className="text-2xl sm:text-3xl font-extrabold text-[#0B1221] tracking-tight">
                Four deterministic steps from developer question to repository-grounded answer
              </h3>

              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                <div className="bg-[#F3F4F6] p-6">
                  <div className="text-2xl font-extrabold text-[#1D4ED8] tabular-nums">
                    01
                  </div>
                  <div className="h-0.5 w-10 bg-[#1D4ED8] mt-1.5 mb-3" />
                  <div className="text-base font-extrabold text-[#0B1221]">
                    User question
                  </div>
                  <p className="mt-1.5 text-xs text-[#475569] leading-relaxed">
                    Handled by a <strong>Code Navigator</strong> step that extracts target symbols, domain concepts, and multi-turn conversation state.
                  </p>
                </div>

                <div className="bg-[#F3F4F6] p-6">
                  <div className="text-2xl font-extrabold text-[#1D4ED8] tabular-nums">
                    02
                  </div>
                  <div className="h-0.5 w-10 bg-[#1D4ED8] mt-1.5 mb-3" />
                  <div className="text-base font-extrabold text-[#0B1221]">
                    Retrieve context
                  </div>
                  <p className="mt-1.5 text-xs text-[#475569] leading-relaxed">
                    A <strong>RAG vector store</strong> paired with a keyword/filename fallback finds the exact relevant code chunks and line spans.
                  </p>
                </div>

                <div className="bg-[#F3F4F6] p-6">
                  <div className="text-2xl font-extrabold text-[#1D4ED8] tabular-nums">
                    03
                  </div>
                  <div className="h-0.5 w-10 bg-[#1D4ED8] mt-1.5 mb-3" />
                  <div className="text-base font-extrabold text-[#0B1221]">
                    Reason and explain
                  </div>
                  <p className="mt-1.5 text-xs text-[#475569] leading-relaxed">
                    The LLM uses retrieved repository context to generate a plain-language architectural explanation and implementation guide.
                  </p>
                </div>

                <div className="bg-[#F3F4F6] p-6">
                  <div className="text-2xl font-extrabold text-[#1D4ED8] tabular-nums">
                    04
                  </div>
                  <div className="h-0.5 w-10 bg-[#1D4ED8] mt-1.5 mb-3" />
                  <div className="text-base font-extrabold text-[#0B1221]">
                    Repository answer
                  </div>
                  <p className="mt-1.5 text-xs text-[#475569] leading-relaxed">
                    Delivers <strong>where to look</strong> (file & lines), <strong>how to implement</strong>, and <strong>what could break</strong>.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            4. LIVE WORKSPACE: UPLOAD & INDEX + MULTI-TURN Q&A + REPO INFO PANEL
        ===================================================================== */}
        <section id="workspace" className="py-16 bg-[#F8FAFC] border-b border-[#E2E8F0]">
          <div className="max-w-[1380px] mx-auto px-6 space-y-8">
            {/* Workspace Header + 3-Step Loop Onboarding Indicator */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div>
                <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#1D4ED8] mb-2">
                  LIVE INTERACTIVE WORKSPACE
                </div>
                <h2 className="text-3xl sm:text-4xl font-extrabold text-[#0B1221] tracking-tight">
                  Index a repository and ask grounded questions
                </h2>
              </div>

              {/* 3-Step Loop Status Bar */}
              <div className="grid grid-cols-3 gap-4 bg-white border border-[#E2E8F0] p-3.5 shrink-0">
                <div className="pr-3 border-r border-[#E2E8F0]">
                  <div className="text-xs font-extrabold text-[#1D4ED8] tabular-nums">
                    01 · UPLOAD
                  </div>
                  <div className="text-xs font-bold text-[#0B1221] truncate mt-0.5">
                    {repository.sourceType === 'zip' ? 'ZIP Archive' : 'GitHub Repo'}
                  </div>
                </div>
                <div className="pr-3 border-r border-[#E2E8F0]">
                  <div className="text-xs font-extrabold text-[#1D4ED8] tabular-nums">
                    02 · INDEX
                  </div>
                  <div className="text-xs font-bold text-[#0B1221] tabular-nums mt-0.5">
                    {repository.totalChunks} RAG Chunks Ready
                  </div>
                </div>
                <div>
                  <div className="text-xs font-extrabold text-[#1D4ED8] tabular-nums">
                    03 · ASK
                  </div>
                  <div className="text-xs font-bold text-[#0B1221] tabular-nums mt-0.5">
                    {messages.filter((m) => m.role === 'assistant').length} Grounded Answers
                  </div>
                </div>
              </div>
            </div>

            {/* Step 1 & 2 Component: Upload & Index Panel */}
            <UploadIndexPanel
              repository={repository}
              presets={presets}
              onRepositoryIndexed={handleRepositoryIndexed}
              onJumpToAsk={scrollToWorkspaceAsk}
            />

            {/* Step 3 Workspace Grid: Chat Q&A Screen (7 cols) + Repository Info Panel (5 cols) */}
            <div
              id="workspace-ask"
              className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
            >
              {/* LEFT: Multi-Turn Chat / Q&A Screen */}
              <div className="lg:col-span-7 bg-white border border-[#E2E8F0] flex flex-col">
                {/* Chat Screen Header */}
                <div className="p-5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#1D4ED8]">
                      STEP 03 · REPOSITORY-GROUNDED Q&A
                    </div>
                    <h3 className="text-lg font-extrabold text-[#0B1221]">
                      Ask anything about <span className="font-mono">{repository.name}</span>
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => setMessages(createInitialMessages(repository))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#475569] hover:text-[#0B1221] bg-[#E2E8F0]/70 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Conversation</span>
                  </button>
                </div>

                {/* Suggested Questions Bar */}
                <div className="px-5 py-3 bg-white border-b border-[#E2E8F0]">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#475569] mb-2">
                    Suggested Questions for {repository.name}:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {repository.suggestedQuestions.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={isAsking}
                        onClick={() => submitQuestion(q)}
                        className="text-left px-3 py-1.5 text-xs font-medium bg-[#F3F4F6] hover:bg-[#1D4ED8] hover:text-white text-[#0B1221] transition-colors cursor-pointer"
                      >
                        “{q}”
                      </button>
                    ))}
                  </div>
                </div>

                {/* Conversation Thread */}
                <div className="p-5 space-y-6 max-h-[820px] overflow-y-auto">
                  {messages.map((msg) => {
                    if (msg.role === 'user') {
                      return (
                        <div key={msg.id} className="flex justify-end">
                          <div className="max-w-xl bg-[#0A0F1D] text-white px-5 py-3.5">
                            <div className="text-[10px] font-mono uppercase tracking-wider text-[#60A5FA] mb-1">
                              DEVELOPER QUESTION · {msg.timestamp}
                            </div>
                            <div className="text-sm font-bold leading-snug">
                              {msg.content}
                            </div>
                          </div>
                        </div>
                      );
                    }

                    const ans = msg.groundedAnswer;
                    const isTraceOpen = Boolean(expandedTraces[msg.id]);

                    return (
                      <div
                        key={msg.id}
                        className="border border-[#E2E8F0] bg-white p-5 space-y-5"
                      >
                        {/* 4-Step Answer Pipeline Trace Header */}
                        {ans?.pipelineTrace && (
                          <div className="bg-[#F3F4F6] p-3.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-xs font-bold text-[#0B1221]">
                                <span className="text-[#1D4ED8] uppercase tracking-wider">
                                  4-STEP ANSWER PIPELINE TRACE
                                </span>
                                <span className="text-[#94A3B8]">·</span>
                                <span className="font-mono text-[11px] text-[#475569] tabular-nums">
                                  {ans.pipelineTrace.reduce((acc, s) => acc + s.durationMs, 0)}ms total
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedTraces((prev) => ({
                                    ...prev,
                                    [msg.id]: !prev[msg.id]
                                  }))
                                }
                                className="inline-flex items-center gap-1 text-xs font-bold text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
                              >
                                <span>{isTraceOpen ? 'Hide trace' : 'Show trace'}</span>
                                {isTraceOpen ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>

                            {isTraceOpen && (
                              <div className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-2.5 border-t border-[#E2E8F0]">
                                {ans.pipelineTrace.map((step) => (
                                  <div key={step.stepNumber} className="bg-white p-2.5">
                                    <div className="flex items-center justify-between text-xs">
                                      <span className="font-extrabold text-[#1D4ED8] tabular-nums">
                                        0{step.stepNumber}
                                      </span>
                                      <span className="font-mono text-[10px] text-[#64748B] tabular-nums">
                                        {step.durationMs}ms
                                      </span>
                                    </div>
                                    <div className="h-0.5 w-6 bg-[#1D4ED8] my-1" />
                                    <div className="text-xs font-bold text-[#0B1221]">
                                      {step.name}
                                    </div>
                                    <p className="text-[11px] text-[#475569] mt-0.5 leading-snug">
                                      {step.detail}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Direct Answer Headline & Plain-Language Explanation */}
                        {ans ? (
                          <>
                            <div>
                              <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8] mb-1">
                                REPOSITORY-GROUNDED ANSWER
                              </div>
                              <h4 className="text-base font-extrabold text-[#0B1221] leading-snug">
                                {ans.headline}
                              </h4>
                              <p className="mt-2 text-sm text-[#334155] leading-relaxed">
                                {ans.explanation}
                              </p>
                            </div>

                            {/* Where to Look (Exact File Paths & Line Numbers) */}
                            {ans.whereToLook && ans.whereToLook.length > 0 && (
                              <div className="bg-[#F3F4F6] p-4">
                                <div className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] mb-2.5">
                                  WHERE TO LOOK IN {repository.name.toUpperCase()}
                                </div>
                                <div className="space-y-2">
                                  {ans.whereToLook.map((loc, i) => (
                                    <div
                                      key={`${loc.filePath}-${i}`}
                                      className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 text-xs bg-white p-2.5"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => handleInspectFile(loc.filePath)}
                                        className="font-mono font-bold text-[#1D4ED8] hover:underline flex items-center gap-1.5 text-left cursor-pointer shrink-0"
                                      >
                                        <FileCode className="w-3.5 h-3.5 shrink-0" />
                                        <span>{loc.filePath}</span>
                                        <span className="text-[#0B1221] tabular-nums">
                                          ({loc.lines})
                                        </span>
                                      </button>
                                      <span className="text-[#475569] sm:text-right">
                                        {loc.reason}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Syntax-Highlighted Real Code Snippets from the Indexed Repo */}
                            {ans.codeReferences && ans.codeReferences.length > 0 && (
                              <div className="space-y-4">
                                <div className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
                                  RETRIEVED CODE PATTERNS (WITH EXACT LINE NUMBERS)
                                </div>
                                {ans.codeReferences.map((ref, idx) => (
                                  <CodeBlockViewer
                                    key={`${ref.filePath}-${ref.startLine}-${idx}`}
                                    filePath={ref.filePath}
                                    startLine={ref.startLine}
                                    endLine={ref.endLine}
                                    language={ref.language}
                                    symbolName={ref.symbolName}
                                    code={ref.code}
                                    annotation={ref.annotation}
                                    matchType={ref.matchType}
                                    score={ref.score}
                                    onInspectFile={handleInspectFile}
                                  />
                                ))}
                              </div>
                            )}

                            {/* How to Implement Steps */}
                            {ans.howToImplement && ans.howToImplement.length > 0 && (
                              <div>
                                <div className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] mb-2.5">
                                  HOW TO IMPLEMENT
                                </div>
                                <ol className="space-y-2">
                                  {ans.howToImplement.map((step, idx) => (
                                    <li
                                      key={idx}
                                      className="flex items-start gap-3 text-xs text-[#0B1221] bg-[#F3F4F6] p-3"
                                    >
                                      <span className="font-extrabold text-[#1D4ED8] tabular-nums shrink-0">
                                        0{idx + 1}.
                                      </span>
                                      <span className="leading-relaxed">{step}</span>
                                    </li>
                                  ))}
                                </ol>
                              </div>
                            )}

                            {/* Risk / Breaking-Change Warning Callout (Strictly in Navy/Blue/White Palette) */}
                            {ans.riskWarning && (
                              <div className="bg-[#0A0F1D] text-white p-5 border-l-4 border-[#1D4ED8]">
                                <div className="flex items-center justify-between gap-2 mb-2">
                                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#60A5FA]">
                                    <AlertTriangle className="w-4 h-4 shrink-0" />
                                    <span>
                                      RISK & BREAKING-CHANGE WARNING · {ans.riskWarning.severity} IMPACT
                                    </span>
                                  </div>
                                  <span className="text-[11px] font-mono text-[#94A3B8] truncate">
                                    Impacts: {ans.riskWarning.impactedFiles.join(', ')}
                                  </span>
                                </div>

                                <div className="text-sm font-extrabold text-white mb-1.5">
                                  {ans.riskWarning.title}
                                </div>

                                <p className="text-xs text-[#CBD5E1] leading-relaxed">
                                  <strong className="text-white">What could break: </strong>
                                  {ans.riskWarning.whatCouldBreak}
                                </p>

                                <div className="mt-3 pt-2.5 border-t border-[#1E293B] text-xs text-[#93C5FD]">
                                  <strong className="text-white">Safe repository pattern: </strong>
                                  {ans.riskWarning.safePattern}
                                </div>
                              </div>
                            )}
                          </>
                        ) : (
                          <p className="text-sm text-[#0B1221]">{msg.content}</p>
                        )}
                      </div>
                    );
                  })}

                  {/* Real-Time 4-Step Pipeline Processing Indicator */}
                  {isAsking && (
                    <div className="p-5 bg-[#F3F4F6] border-l-4 border-[#1D4ED8] space-y-3">
                      <div className="flex items-center gap-2.5">
                        <Loader2 className="w-4 h-4 text-[#1D4ED8] animate-spin" />
                        <span className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
                          RUNNING 4-STEP ANSWER PIPELINE...
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-xs">
                        {[
                          '01 Code Navigator',
                          '02 RAG Context',
                          '03 LLM Reasoning',
                          '04 Grounded Answer'
                        ].map((label, i) => {
                          const isActive = activePipelineStep >= i + 1;
                          return (
                            <div
                              key={label}
                              className={`p-2 font-bold transition-colors ${
                                isActive
                                  ? 'bg-[#0B1221] text-white'
                                  : 'bg-white text-[#64748B]'
                              }`}
                            >
                              {label}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {askError && (
                    <div className="p-4 bg-[#F3F4F6] border-l-4 border-[#0B1221] text-xs text-[#0B1221]">
                      <strong className="font-bold uppercase tracking-wider block mb-1">
                        Query Notice
                      </strong>
                      {askError}
                    </div>
                  )}

                  <div ref={chatBottomRef} />
                </div>

                {/* Multi-Turn Question Input Form */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitQuestion(questionInput);
                  }}
                  className="p-4 bg-[#F8FAFC] border-t border-[#E2E8F0] flex gap-3"
                >
                  <input
                    ref={chatInputRef}
                    type="text"
                    value={questionInput}
                    onChange={(e) => setQuestionInput(e.target.value)}
                    disabled={isAsking}
                    placeholder={`Ask a question about ${repository.name} (e.g., "How do I add authentication?")`}
                    className="flex-1 px-4 py-3 text-sm bg-white border border-[#CBD5E1] text-[#0B1221] placeholder-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                  <button
                    type="submit"
                    disabled={isAsking || !questionInput.trim()}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 text-white text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>Ask Codebase</span>
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>

              {/* RIGHT: Repository Info Panel (File Tree, Detected Languages, Structural Summary) */}
              <div className="lg:col-span-5 lg:sticky lg:top-20">
                <RepoInspectorPanel
                  repository={repository}
                  selectedFilePath={selectedFilePath}
                  highlightedRange={highlightedRange}
                  onSelectFile={(fp, range) => {
                    setSelectedFilePath(fp);
                    setHighlightedRange(range || null);
                  }}
                  onAskAboutSymbol={(prompt) => {
                    void submitQuestion(prompt);
                  }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            5. OUTCOME / VALUE SECTION (Matches Deck Outcomes & Pull-Quote)
        ===================================================================== */}
        <section id="outcome" className="py-20 bg-white border-b border-[#E2E8F0]">
          <div className="max-w-[1380px] mx-auto px-6 space-y-14">
            <div className="max-w-3xl">
              <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#1D4ED8] mb-2">
                THE OUTCOME
              </div>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-[#0B1221] tracking-tight text-balance">
                Move engineers from reading unfamiliar code to shipping production changes sooner.
              </h2>
            </div>

            {/* 3 Flat Light-Gray Rectangular Outcome Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-[#F3F4F6] p-8">
                <div className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] mb-2">
                  01 · MEASURABLE TIME SAVED
                </div>
                <div className="text-3xl font-extrabold text-[#0B1221] tracking-tight tabular-nums">
                  20+ hours saved per hire
                </div>
                <p className="mt-3 text-sm text-[#475569] leading-relaxed">
                  Eliminates weeks of manual file-hunting and frees senior engineers from answering repetitive architectural questions.
                </p>
              </div>

              <div className="bg-[#F3F4F6] p-8">
                <div className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] mb-2">
                  02 · INSTITUTIONAL MEMORY
                </div>
                <div className="text-3xl font-extrabold text-[#0B1221] tracking-tight">
                  Knowledge stays in the repo
                </div>
                <p className="mt-3 text-sm text-[#475569] leading-relaxed">
                  Architectural context and breaking-change invariants stay indexed inside the repository instead of walking out the door when developers leave.
                </p>
              </div>

              <div className="bg-[#F3F4F6] p-8">
                <div className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] mb-2">
                  03 · TEAM VELOCITY
                </div>
                <div className="text-3xl font-extrabold text-[#0B1221] tracking-tight">
                  Contributing sooner
                </div>
                <p className="mt-3 text-sm text-[#475569] leading-relaxed">
                  New teammates follow your team’s real authentication, database, and middleware patterns from their very first pull request.
                </p>
              </div>
            </div>

            {/* Deck Pull-Quote Block */}
            <div className="bg-[#F3F4F6] p-8 md:p-12 border-l-4 border-[#1D4ED8]">
              <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#1D4ED8] mb-3">
                THE CODEREFLECTOR THESIS
              </div>
              <blockquote className="text-2xl sm:text-3xl font-extrabold text-[#0B1221] tracking-tight leading-snug max-w-4xl text-balance">
                “Onboarding a new developer shouldn't feel like learning a new language. CodeReflector makes it feel like having a knowledgeable teammate.”
              </blockquote>
            </div>

            {/* Today · MVP Capabilities & Plain-Text What's Next Note */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pt-4">
              <div className="md:col-span-7 bg-[#F3F4F6] p-7">
                <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#1D4ED8] mb-2">
                  TODAY · MVP (LIVE IN THIS WORKSPACE)
                </div>
                <h3 className="text-xl font-extrabold text-[#0B1221] mb-4">
                  Grounded codebase indexing and multi-step Q&A
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-2.5 gap-x-6 text-sm text-[#0B1221] font-medium">
                  <div>01. Repository indexing (GitHub & ZIP)</div>
                  <div>02. Multi-step Q&A pipeline</div>
                  <div>03. Code-specific answers with line numbers</div>
                  <div>04. Text-based architecture visualization</div>
                  <div>05. Risk detection & warning callouts</div>
                  <div>06. Multi-turn conversational interface</div>
                </div>
              </div>

              <div className="md:col-span-5 bg-[#F3F4F6] p-7 flex flex-col justify-between">
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#475569] mb-2">
                    WHAT’S NEXT · FUTURE HORIZON
                  </div>
                  <h3 className="text-xl font-extrabold text-[#0B1221] mb-2">
                    Beyond initial onboarding
                  </h3>
                  <p className="text-xs text-[#475569] leading-relaxed">
                    Future roadmap horizons following the core onboarding MVP include auto-documentation, refactoring suggestions, performance analysis, test generation, multi-repository analysis, team skill tracking, and IDE integrations.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            6. CLOSING DARK CONTRAST SECTION (Echoes Deck Closing Slide)
        ===================================================================== */}
        <section className="bg-[#0A0F1D] text-white py-20">
          <div className="max-w-[1380px] mx-auto px-6 flex flex-col md:flex-row md:items-center justify-between gap-8">
            <div className="space-y-3 max-w-2xl">
              <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#60A5FA]">
                CODEREFLECTOR · UPLOAD → INDEX → ASK
              </div>
              <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white text-balance">
                We just saved a developer 20 hours.
              </h2>
              <p className="text-sm sm:text-base text-[#CBD5E1]">
                CodeReflector · Codebase onboarding, made faster.
              </p>
            </div>

            <div className="shrink-0">
              <a
                href="#workspace"
                className="inline-flex items-center gap-2 px-7 py-4 bg-[#1D4ED8] hover:bg-[#2563EB] text-white text-sm font-bold transition-colors whitespace-nowrap"
              >
                <span>Launch CodeReflector Workspace</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="bg-[#0A0F1D] text-[#94A3B8] border-t border-[#1E293B] py-6 text-xs">
        <div className="max-w-[1380px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="font-bold text-white">
            CodeReflector · Codebase onboarding, made faster
          </div>
          <div className="flex items-center gap-6">
            <a href="#bottleneck" className="hover:text-white transition-colors">
              The Bottleneck
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors">
              How It Works
            </a>
            <a href="#workspace" className="hover:text-white transition-colors">
              Live Workspace
            </a>
            <a href="#outcome" className="hover:text-white transition-colors">
              The Outcome
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
