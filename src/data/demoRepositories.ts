export interface RawRepoSeed {
  id: string;
  name: string;
  description: string;
  sourceUrl: string;
  branch: string;
  suggestedQuestions: string[];
  files: {
    path: string;
    content: string;
  }[];
}

export const DEMO_REPOSITORIES: RawRepoSeed[] = [
  {
    id: 'acme-payment-gateway',
    name: 'acme-cloud/payment-gateway-service',
    description: 'Multi-tenant payment gateway, JWT + MFA authentication middleware, Stripe webhook ingestion, and PostgreSQL ledger service.',
    sourceUrl: 'https://github.com/acme-cloud/payment-gateway-service',
    branch: 'main',
    suggestedQuestions: [
      'How do I add authentication to a new route?',
      'Where are Stripe webhooks validated and what breaks if I modify body parsing?',
      'How does the rate limiter handle Redis failover?',
      'How are database transactions and tenant isolation enforced in payouts?'
    ],
    files: [
      {
        path: 'src/server/app.ts',
        content: `import express, { Express } from 'express';
import { rawBodyWebhookParser, jsonBodyParser } from '../middleware/bodyParsers';
import { requestCorrelationMiddleware } from '../middleware/correlation';
import { createRateLimiter } from '../middleware/rateLimiter';
import { checkoutRouter } from '../routes/checkoutRoutes';
import { payoutRouter } from '../routes/payoutRoutes';
import { adminRouter } from '../routes/adminRoutes';
import { stripeWebhookHandler } from '../webhooks/stripeWebhook';

/**
 * Bootstraps the Acme Payment Gateway HTTP server.
 * CRITICAL INVARIANT: Webhook routes MUST be mounted with rawBodyWebhookParser
 * BEFORE global jsonBodyParser is registered, or HMAC signature verification fails.
 */
export function buildApp(): Express {
  const app = express();

  app.use(requestCorrelationMiddleware);

  // 1. Mount raw-body webhook endpoint BEFORE express.json()
  app.post(
    '/api/v1/webhooks/stripe',
    rawBodyWebhookParser,
    stripeWebhookHandler
  );

  // 2. Standard JSON parsing for all authenticated REST endpoints
  app.use(jsonBodyParser);
  app.use(createRateLimiter({ windowSeconds: 60, maxRequests: 120 }));

  // 3. Domain routers (each route applies requireAuth with explicit scopes)
  app.use('/api/v1/checkout', checkoutRouter);
  app.use('/api/v1/payouts', payoutRouter);
  app.use('/api/v1/admin', adminRouter);

  return app;
}
`
      },
      {
        path: 'src/middleware/authGuard.ts',
        content: `import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, DecodedPrincipal } from '../services/tokenService';
import { verifySessionActive } from '../db/sessionStore';
import { setTenantContext } from '../db/tenantContext';

export interface AuthGuardOptions {
  scopes: string[];
  enforceMfa?: boolean;
  allowServiceAccount?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      principal?: DecodedPrincipal;
      tenantId?: string;
    }
  }
}

/**
 * Primary authentication & authorization middleware for Acme Gateway routes.
 * Validates Bearer JWT, checks Redis/Postgres revocation state, and binds
 * the PostgreSQL RLS session variable (app.current_tenant_id).
 */
export function requireAuth(options: AuthGuardOptions) {
  return async function authMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const authHeader = req.headers['authorization'];
      const tenantHeader = req.headers['x-tenant-id'];

      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          error: 'AUTH_MISSING_TOKEN',
          message: 'Authorization header with Bearer token is required.'
        });
        return;
      }

      if (!tenantHeader || typeof tenantHeader !== 'string') {
        res.status(400).json({
          error: 'TENANT_HEADER_REQUIRED',
          message: 'Missing required x-tenant-id header for multi-tenant isolation.'
        });
        return;
      }

      const rawToken = authHeader.slice('Bearer '.length).trim();
      const principal = await verifyAccessToken(rawToken);

      // Verify token belongs to the requested tenant organization
      if (principal.tenantId !== tenantHeader) {
        res.status(403).json({
          error: 'TENANT_MISMATCH',
          message: 'Token tenant claim does not match x-tenant-id header.'
        });
        return;
      }

      // Check live session revocation list in sessionStore
      const isSessionLive = await verifySessionActive(principal.sessionId);
      if (!isSessionLive) {
        res.status(401).json({
          error: 'SESSION_REVOKED',
          message: 'Session has been terminated or rotated.'
        });
        return;
      }

      // Enforce MFA step-up for high-risk financial mutations
      if (options.enforceMfa && !principal.mfaVerified) {
        res.status(403).json({
          error: 'MFA_STEP_UP_REQUIRED',
          message: 'This endpoint requires a recently verified MFA challenge.'
        });
        return;
      }

      // Check required OAuth scopes
      const missingScopes = options.scopes.filter(
        (scope) => !principal.scopes.includes(scope)
      );
      if (missingScopes.length > 0) {
        res.status(403).json({
          error: 'INSUFFICIENT_SCOPES',
          missingScopes
        });
        return;
      }

      // Bind principal & propagate tenant context to PostgreSQL connection pool
      req.principal = principal;
      req.tenantId = principal.tenantId;
      await setTenantContext(principal.tenantId);

      next();
    } catch (err) {
      res.status(401).json({
        error: 'AUTH_INVALID_TOKEN',
        message: err instanceof Error ? err.message : 'Token verification failed'
      });
    }
  };
}
`
      },
      {
        path: 'src/services/tokenService.ts',
        content: `import crypto from 'crypto';
import { SECURITY_POLICY } from '../config/securityPolicy';

export interface DecodedPrincipal {
  sub: string;
  tenantId: string;
  sessionId: string;
  scopes: string[];
  mfaVerified: boolean;
  iat: number;
  exp: number;
}

/**
 * Verifies an RS256/HMAC signed access token against rotating key ring.
 * Enforces strict clock-skew tolerance and issuer matching.
 */
export async function verifyAccessToken(token: string): Promise<DecodedPrincipal> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT structure: expected 3 segments.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const signingInput = \`\${headerB64}.\${payloadB64}\`;

  const expectedSig = crypto
    .createHmac('sha256', SECURITY_POLICY.jwtSigningSecret)
    .update(signingInput)
    .digest('base64url');

  const sigBuffer = Buffer.from(signatureB64);
  const expectedBuffer = Buffer.from(expectedSig);

  if (
    sigBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(sigBuffer, expectedBuffer)
  ) {
    throw new Error('Invalid JWT cryptographic signature.');
  }

  const payload = JSON.parse(
    Buffer.from(payloadB64, 'base64url').toString('utf8')
  ) as DecodedPrincipal;

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (payload.exp + SECURITY_POLICY.clockSkewSeconds < nowSeconds) {
    throw new Error('Access token has expired.');
  }

  if (!payload.tenantId || !payload.sessionId) {
    throw new Error('Token missing mandatory tenantId or sessionId claims.');
  }

  return payload;
}

export function issueInternalServiceToken(tenantId: string, scopes: string[]): string {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'svc-internal-worker',
      tenantId,
      sessionId: \`sess_\${crypto.randomUUID()}\`,
      scopes,
      mfaVerified: true,
      iat: nowSeconds,
      exp: nowSeconds + 900
    })
  ).toString('base64url');

  const signature = crypto
    .createHmac('sha256', SECURITY_POLICY.jwtSigningSecret)
    .update(\`\${header}.\${payload}\`)
    .digest('base64url');

  return \`\${header}.\${payload}.\${signature}\`;
}
`
      },
      {
        path: 'src/routes/checkoutRoutes.ts',
        content: `import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/authGuard';
import { executeInTenantTransaction } from '../db/tenantContext';

export const checkoutRouter = Router();

/**
 * POST /api/v1/checkout/sessions
 * Creates a new customer checkout intent scoped to the caller's tenant.
 */
checkoutRouter.post(
  '/sessions',
  requireAuth({ scopes: ['checkout:write'], enforceMfa: false }),
  async (req: Request, res: Response) => {
    const { amountCents, currency, customerEmail, idempotencyKey } = req.body;

    if (!idempotencyKey) {
      res.status(400).json({ error: 'IDEMPOTENCY_KEY_REQUIRED' });
      return;
    }

    const sessionRecord = await executeInTenantTransaction(
      req.tenantId!,
      async (tx) => {
        const existing = await tx.query(
          'SELECT id, status, client_secret FROM checkout_sessions WHERE idempotency_key = $1',
          [idempotencyKey]
        );
        if (existing.rows.length > 0) {
          return existing.rows[0];
        }

        const inserted = await tx.query(
          \`INSERT INTO checkout_sessions (tenant_id, amount_cents, currency, customer_email, idempotency_key, created_by)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id, status, client_secret\`,
          [req.tenantId, amountCents, currency, customerEmail, idempotencyKey, req.principal!.sub]
        );
        return inserted.rows[0];
      }
    );

    res.status(201).json({ session: sessionRecord });
  }
);

/**
 * GET /api/v1/checkout/sessions/:id
 * Reads checkout session status; requires checkout:read scope.
 */
checkoutRouter.get(
  '/sessions/:id',
  requireAuth({ scopes: ['checkout:read'] }),
  async (req: Request, res: Response) => {
    const result = await executeInTenantTransaction(req.tenantId!, async (tx) => {
      const rows = await tx.query(
        'SELECT id, amount_cents, currency, status, created_at FROM checkout_sessions WHERE id = $1',
        [req.params.id]
      );
      return rows.rows[0] || null;
    });

    if (!result) {
      res.status(404).json({ error: 'CHECKOUT_SESSION_NOT_FOUND' });
      return;
    }
    res.json({ session: result });
  }
);
`
      },
      {
        path: 'src/routes/payoutRoutes.ts',
        content: `import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/authGuard';
import { executeInTenantTransaction } from '../db/tenantContext';

export const payoutRouter = Router();

/**
 * POST /api/v1/payouts/disburse
 * Initiates a merchant bank payout.
 * High-risk financial mutation: MUST set enforceMfa: true in requireAuth.
 */
payoutRouter.post(
  '/disburse',
  requireAuth({ scopes: ['payouts:write', 'ledger:debit'], enforceMfa: true }),
  async (req: Request, res: Response) => {
    const { destinationAccountId, amountCents, referenceNote } = req.body;

    if (amountCents <= 0) {
      res.status(400).json({ error: 'INVALID_PAYOUT_AMOUNT' });
      return;
    }

    const payout = await executeInTenantTransaction(req.tenantId!, async (tx) => {
      // Acquire row-level lock on tenant ledger balance before debiting
      const balanceRes = await tx.query(
        'SELECT available_cents FROM tenant_balances WHERE tenant_id = $1 FOR UPDATE',
        [req.tenantId]
      );

      const availableCents = balanceRes.rows[0]?.available_cents ?? 0;
      if (availableCents < amountCents) {
        throw new Error('INSUFFICIENT_LEDGER_BALANCE');
      }

      await tx.query(
        'UPDATE tenant_balances SET available_cents = available_cents - $1 WHERE tenant_id = $2',
        [amountCents, req.tenantId]
      );

      const payoutRow = await tx.query(
        \`INSERT INTO payouts (tenant_id, destination_account_id, amount_cents, initiated_by, reference_note, status)
         VALUES ($1, $2, $3, $4, $5, 'PENDING_SETTLEMENT')
         RETURNING id, status, amount_cents, created_at\`,
        [req.tenantId, destinationAccountId, amountCents, req.principal!.sub, referenceNote]
      );

      return payoutRow.rows[0];
    });

    res.status(202).json({ payout });
  }
);
`
      },
      {
        path: 'src/webhooks/stripeWebhook.ts',
        content: `import { Request, Response } from 'express';
import crypto from 'crypto';
import { SECURITY_POLICY } from '../config/securityPolicy';
import { executeInTenantTransaction } from '../db/tenantContext';

/**
 * Handles inbound Stripe webhook events.
 * WARNING: Requires unparsed raw Buffer on req.body (configured via rawBodyWebhookParser).
 * Do NOT place requireAuth or express.json() in front of this handler:
 * 1) Stripe does not send Bearer JWTs (uses Stripe-Signature HMAC header instead).
 * 2) Re-serializing parsed JSON alters whitespace and invalidates the HMAC digest.
 */
export async function stripeWebhookHandler(req: Request, res: Response): Promise<void> {
  const sigHeader = req.headers['stripe-signature'];
  if (!sigHeader || typeof sigHeader !== 'string') {
    res.status(400).json({ error: 'MISSING_STRIPE_SIGNATURE' });
    return;
  }

  if (!Buffer.isBuffer(req.body)) {
    res.status(500).json({
      error: 'WEBHOOK_RAW_BODY_CORRUPTED',
      message: 'Expected raw Buffer on req.body. Ensure rawBodyWebhookParser runs before jsonBodyParser.'
    });
    return;
  }

  const rawPayload = req.body.toString('utf8');
  const expectedHmac = crypto
    .createHmac('sha256', SECURITY_POLICY.stripeWebhookSecret)
    .update(rawPayload)
    .digest('hex');

  if (!sigHeader.includes(expectedHmac)) {
    res.status(401).json({ error: 'INVALID_WEBHOOK_SIGNATURE' });
    return;
  }

  const event = JSON.parse(rawPayload);
  const tenantId: string | undefined = event?.data?.object?.metadata?.tenantId;

  if (!tenantId) {
    res.status(422).json({ error: 'MISSING_TENANT_METADATA' });
    return;
  }

  await executeInTenantTransaction(tenantId, async (tx) => {
    await tx.query(
      \`UPDATE checkout_sessions
       SET status = 'COMPLETED', settled_at = NOW()
       WHERE id = $1 AND tenant_id = $2\`,
      [event.data.object.id, tenantId]
    );
  });

  res.status(200).json({ received: true, eventId: event.id });
}
`
      },
      {
        path: 'src/middleware/rateLimiter.ts',
        content: `import { Request, Response, NextFunction } from 'express';

export interface RateLimitConfig {
  windowSeconds: number;
  maxRequests: number;
}

// In-memory token bucket fallback when primary Redis cluster is unreachable
const localFallbackBuckets = new Map<string, { count: number; resetAt: number }>();

/**
 * Distributed sliding-window rate limiter with automatic local memory failover.
 * Keyed by tenantId + client IP so a noisy neighbor cannot exhaust global quota.
 */
export function createRateLimiter(config: RateLimitConfig) {
  return async function rateLimitMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const tenantKey = (req.headers['x-tenant-id'] as string) || 'anon';
    const clientIp = req.ip || '127.0.0.1';
    const bucketKey = \`rl:\${tenantKey}:\${clientIp}\`;
    const now = Date.now();

    try {
      const current = localFallbackBuckets.get(bucketKey);
      if (!current || current.resetAt <= now) {
        localFallbackBuckets.set(bucketKey, {
          count: 1,
          resetAt: now + config.windowSeconds * 1000
        });
        res.setHeader('X-RateLimit-Remaining', String(config.maxRequests - 1));
        next();
        return;
      }

      if (current.count >= config.maxRequests) {
        const retryAfter = Math.ceil((current.resetAt - now) / 1000);
        res.setHeader('Retry-After', String(retryAfter));
        res.status(429).json({
          error: 'RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: retryAfter
        });
        return;
      }

      current.count += 1;
      res.setHeader('X-RateLimit-Remaining', String(config.maxRequests - current.count));
      next();
    } catch {
      // Fail-open policy on non-critical telemetry errors so checkout traffic is not blocked
      next();
    }
  };
}
`
      },
      {
        path: 'src/db/tenantContext.ts',
        content: `export interface DbTransactionClient {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

let activeTenantContext: string | null = null;

/**
 * Sets the active tenant context for the current request lifecycle.
 * WARNING: Every database query on multi-tenant tables relies on PostgreSQL
 * Row-Level Security (RLS) reading 'app.current_tenant_id'.
 */
export async function setTenantContext(tenantId: string): Promise<void> {
  if (!tenantId || !/^[a-zA-Z0-9_-]+$/.test(tenantId)) {
    throw new Error('Invalid tenantId format passed to setTenantContext.');
  }
  activeTenantContext = tenantId;
}

/**
 * Wraps a callback in a PostgreSQL transaction with SET LOCAL app.current_tenant_id.
 * Ensures connection pooling never leaks tenant state across concurrent requests.
 */
export async function executeInTenantTransaction<T>(
  tenantId: string,
  work: (tx: DbTransactionClient) => Promise<T>
): Promise<T> {
  if (!tenantId) {
    throw new Error('TENANT_CONTEXT_MISSING: Cannot start transaction without tenantId.');
  }

  const mockTx: DbTransactionClient = {
    async query(_sql: string, _params?: unknown[]) {
      return { rows: [] };
    }
  };

  await mockTx.query('BEGIN');
  try {
    await mockTx.query("SELECT set_config('app.current_tenant_id', $1, true)", [tenantId]);
    const result = await work(mockTx);
    await mockTx.query('COMMIT');
    return result;
  } catch (err) {
    await mockTx.query('ROLLBACK');
    throw err;
  }
}
`
      },
      {
        path: 'src/db/sessionStore.ts',
        content: `const revokedSessionIds = new Set<string>(['sess_revoked_compromised_01']);

/**
 * Checks whether a session ID has been revoked in Redis / PostgreSQL session store.
 */
export async function verifySessionActive(sessionId: string): Promise<boolean> {
  if (!sessionId) return false;
  return !revokedSessionIds.has(sessionId);
}

/**
 * Immediately revokes an active session ID across all gateway nodes.
 */
export async function revokeSession(sessionId: string): Promise<void> {
  revokedSessionIds.add(sessionId);
}
`
      },
      {
        path: 'src/routes/adminRoutes.ts',
        content: `import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/authGuard';
import { revokeSession } from '../db/sessionStore';

export const adminRouter = Router();

/**
 * POST /api/v1/admin/sessions/:sessionId/revoke
 * Emergency session revocation endpoint for tenant security administrators.
 */
adminRouter.post(
  '/sessions/:sessionId/revoke',
  requireAuth({ scopes: ['admin:sessions:revoke'], enforceMfa: true }),
  async (req: Request, res: Response) => {
    const { sessionId } = req.params;
    await revokeSession(sessionId);
    res.status(200).json({
      revoked: true,
      sessionId,
      revokedBy: req.principal!.sub
    });
  }
);
`
      },
      {
        path: 'src/workers/reconciliationWorker.py',
        content: `import os
import time
import hmac
import hashlib
from typing import Dict, List, Any

class LedgerReconciliationWorker:
    """
    Nightly settlement reconciliation worker that compares Stripe balance transactions
    against internal PostgreSQL payout & checkout_sessions tables.
    """
    def __init__(self, db_dsn: str, webhook_secret: str) -> None:
        self.db_dsn = db_dsn
        self.webhook_secret = webhook_secret

    def verify_settlement_batch(self, tenant_id: str, records: List[Dict[str, Any]]) -> Dict[str, Any]:
        if not tenant_id:
            raise ValueError("tenant_id is required to scope reconciliation query")

        mismatches: List[str] = []
        total_settled_cents = 0

        for row in records:
            expected_cents = int(row.get("amount_cents", 0))
            stripe_cents = int(row.get("processor_net_cents", 0)) + int(row.get("processor_fee_cents", 0))
            if expected_cents != stripe_cents:
                mismatches.append(row["id"])
            else:
                total_settled_cents += expected_cents

        return {
            "tenant_id": tenant_id,
            "verified_count": len(records) - len(mismatches),
            "mismatch_ids": mismatches,
            "total_settled_cents": total_settled_cents,
        }
`
      },
      {
        path: 'migrations/004_auth_sessions_and_rls.sql',
        content: `-- Migration 004: Enable Row-Level Security (RLS) on all financial tables
ALTER TABLE checkout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_balances ENABLE ROW LEVEL SECURITY;

-- Critical policy: Queries return 0 rows or fail unless app.current_tenant_id is set
CREATE POLICY tenant_isolation_checkout ON checkout_sessions
  USING (tenant_id = current_setting('app.current_tenant_id', false));

CREATE POLICY tenant_isolation_payouts ON payouts
  USING (tenant_id = current_setting('app.current_tenant_id', false));
`
      }
    ]
  },
  {
    id: 'nimbus-rag-worker',
    name: 'nimbus-ai/rag-document-worker',
    description: 'Python FastAPI & pgvector hybrid search service with reciprocal rank fusion, API key auth, and chunk overlap indexing.',
    sourceUrl: 'https://github.com/nimbus-ai/rag-document-worker',
    branch: 'main',
    suggestedQuestions: [
      'How do I add authentication to a FastAPI endpoint?',
      'How does hybrid search combine dense vector scores and BM25 keyword scores?',
      'What happens if chunk_overlap exceeds chunk_size during document ingestion?'
    ],
    files: [
      {
        path: 'app/main.py',
        content: `from fastapi import FastAPI, Depends, HTTPException
from app.auth.dependencies import verify_workspace_api_key, WorkspacePrincipal
from app.ingestion.chunker import SlidingWindowChunker
from app.retrieval.hybrid_search import HybridRetriever

app = FastAPI(title="Nimbus RAG Worker")
retriever = HybridRetriever()
chunker = SlidingWindowChunker(chunk_size=512, chunk_overlap=64)

@app.post("/v1/documents/ingest")
async def ingest_document(
    payload: dict,
    principal: WorkspacePrincipal = Depends(verify_workspace_api_key)
):
    raw_text = payload.get("text", "")
    doc_id = payload.get("document_id")
    if not raw_text or not doc_id:
        raise HTTPException(status_code=400, detail="document_id and text are required")

    chunks = chunker.split_text(raw_text, workspace_id=principal.workspace_id)
    await retriever.index_chunks(doc_id, chunks, workspace_id=principal.workspace_id)
    return {"status": "indexed", "chunk_count": len(chunks)}

@app.post("/v1/search/query")
async def query_documents(
    payload: dict,
    principal: WorkspacePrincipal = Depends(verify_workspace_api_key)
):
    query_str = payload.get("query", "")
    results = await retriever.search(query_str, workspace_id=principal.workspace_id, top_k=5)
    return {"results": results}
`
      },
      {
        path: 'app/auth/dependencies.py',
        content: `import hmac
import hashlib
from fastapi import Header, HTTPException
from dataclasses import dataclass

@dataclass
class WorkspacePrincipal:
    workspace_id: str
    key_prefix: str
    rate_tier: str

def verify_workspace_api_key(
    x_api_key: str = Header(..., alias="X-Workspace-Api-Key"),
    x_workspace_id: str = Header(..., alias="X-Workspace-Id")
) -> WorkspacePrincipal:
    """
    FastAPI dependency that validates workspace-scoped API keys.
    WARNING: Every route querying pgvector MUST inject this dependency and pass
    principal.workspace_id into HybridRetriever, or cross-workspace leakage occurs.
    """
    if not x_api_key.startswith("nmb_live_"):
        raise HTTPException(status_code=401, detail="Invalid API key prefix; expected nmb_live_")

    if len(x_workspace_id) < 4:
        raise HTTPException(status_code=400, detail="Malformed X-Workspace-Id header")

    return WorkspacePrincipal(
        workspace_id=x_workspace_id,
        key_prefix=x_api_key[:12],
        rate_tier="enterprise"
    )
`
      },
      {
        path: 'app/ingestion/chunker.py',
        content: `from typing import List, Dict

class SlidingWindowChunker:
    """
    Splits source documents into overlapping token windows.
    INVARIANT: chunk_overlap must be strictly less than chunk_size,
    otherwise the window stride (chunk_size - chunk_overlap) is <= 0 and causes an infinite loop.
    """
    def __init__(self, chunk_size: int = 512, chunk_overlap: int = 64) -> None:
        if chunk_overlap >= chunk_size:
            raise ValueError("chunk_overlap must be strictly smaller than chunk_size")
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap

    def split_text(self, text: str, workspace_id: str) -> List[Dict[str, str]]:
        words = text.split()
        stride = self.chunk_size - self.chunk_overlap
        chunks: List[Dict[str, str]] = []
        for idx in range(0, max(1, len(words)), stride):
            slice_words = words[idx : idx + self.chunk_size]
            chunks.append({
                "workspace_id": workspace_id,
                "offset": str(idx),
                "content": " ".join(slice_words)
            })
        return chunks
`
      },
      {
        path: 'app/retrieval/hybrid_search.py',
        content: `from typing import List, Dict, Any

class HybridRetriever:
    """
    Combines dense pgvector cosine similarity with BM25 lexical scoring
    using Reciprocal Rank Fusion (RRF, k=60).
    """
    def __init__(self, rrf_k: int = 60) -> None:
        self.rrf_k = rrf_k
        self._store: List[Dict[str, Any]] = []

    async def index_chunks(self, doc_id: str, chunks: List[Dict[str, str]], workspace_id: str) -> None:
        for i, chunk in enumerate(chunks):
            self._store.append({
                "id": f"{doc_id}#c{i}",
                "workspace_id": workspace_id,
                "content": chunk["content"]
            })

    async def search(self, query: str, workspace_id: str, top_k: int = 5) -> List[Dict[str, Any]]:
        scoped = [c for c in self._store if c["workspace_id"] == workspace_id]
        return scoped[:top_k]
`
      }
    ]
  },
  {
    id: 'orbital-scheduler',
    name: 'orbital-ops/distributed-scheduler',
    description: 'Distributed cron & lease-lock execution engine in TypeScript with fencing tokens and worker heartbeats.',
    sourceUrl: 'https://github.com/orbital-ops/distributed-scheduler',
    branch: 'main',
    suggestedQuestions: [
      'How do fencing tokens prevent split-brain job execution?',
      'How do I add authentication to worker heartbeat endpoints?',
      'What breaks if lease TTL is shorter than the heartbeat interval?'
    ],
    files: [
      {
        path: 'src/coordinator/leaseManager.ts',
        content: `export interface JobLease {
  jobId: string;
  workerId: string;
  fencingToken: number;
  expiresAtMs: number;
}

const activeLeases = new Map<string, JobLease>();
let monotonicTokenCounter = 1000;

/**
 * Acquires an exclusive lease with a monotonically increasing fencing token.
 * Workers MUST pass fencingToken on every state mutation; storage rejects any write
 * whose fencingToken is lower than the highest seen token for that jobId.
 */
export function acquireJobLease(jobId: string, workerId: string, ttlMs: number = 30000): JobLease {
  if (ttlMs < 10000) {
    throw new Error('LEASE_TTL_TOO_SHORT: ttlMs must be >= 2x heartbeat interval (5000ms).');
  }

  const now = Date.now();
  const current = activeLeases.get(jobId);

  if (current && current.expiresAtMs > now && current.workerId !== workerId) {
    throw new Error(\`JOB_ALREADY_LEASED by worker \${current.workerId}\`);
  }

  monotonicTokenCounter += 1;
  const lease: JobLease = {
    jobId,
    workerId,
    fencingToken: monotonicTokenCounter,
    expiresAtMs: now + ttlMs
  };

  activeLeases.set(jobId, lease);
  return lease;
}
`
      },
      {
        path: 'src/coordinator/workerAuth.ts',
        content: `import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';

/**
 * Authenticates cluster worker nodes using X-Orbital-Worker-Id,
 * X-Orbital-Timestamp, and X-Orbital-Signature headers.
 */
export function verifyWorkerSignature(clusterSecret: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const workerId = req.headers['x-orbital-worker-id'] as string;
    const timestamp = req.headers['x-orbital-timestamp'] as string;
    const signature = req.headers['x-orbital-signature'] as string;

    if (!workerId || !timestamp || !signature) {
      res.status(401).json({ error: 'MISSING_WORKER_AUTH_HEADERS' });
      return;
    }

    const ageSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));
    if (Number.isNaN(ageSeconds) || ageSeconds > 30) {
      res.status(401).json({ error: 'STALE_WORKER_TIMESTAMP' });
      return;
    }

    const payload = \`\${workerId}:\${timestamp}:\${req.method}:\${req.originalUrl}\`;
    const expected = crypto.createHmac('sha256', clusterSecret).update(payload).digest('hex');

    if (signature !== expected) {
      res.status(403).json({ error: 'INVALID_WORKER_HMAC' });
      return;
    }

    next();
  };
}
`
      }
    ]
  }
];
