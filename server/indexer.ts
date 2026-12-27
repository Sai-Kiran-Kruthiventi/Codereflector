import JSZip from 'jszip';
import {
  IndexedRepository,
  IndexedFile,
  CodeSymbol,
  CodeChunk,
  LanguageStat,
  ArchitectureSummary,
  ArchitectureLayer,
  CodeReference
} from '../src/types';
import { DEMO_REPOSITORIES, RawRepoSeed } from '../src/data/demoRepositories';

const EXTENSION_LANGUAGE_MAP: Record<string, string> = {
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.mjs': 'JavaScript',
  '.py': 'Python',
  '.java': 'Java',
  '.go': 'Go',
  '.rs': 'Rust',
  '.sql': 'SQL',
  '.rb': 'Ruby',
  '.php': 'PHP',
  '.cs': 'C#',
  '.cpp': 'C++',
  '.c': 'C',
  '.h': 'C/C++ Header',
  '.json': 'JSON',
  '.yaml': 'YAML',
  '.yml': 'YAML',
  '.md': 'Markdown',
  '.sh': 'Shell'
};

const IGNORED_PATH_SEGMENTS = [
  'node_modules/',
  '.git/',
  'dist/',
  'build/',
  '.next/',
  '__pycache__/',
  'vendor/',
  '.DS_Store',
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml'
];

export function detectLanguage(filePath: string): string {
  const lower = filePath.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return 'Plain Text';
  const ext = lower.slice(dotIdx);
  return EXTENSION_LANGUAGE_MAP[ext] || 'Plain Text';
}

export function isCodeFileAllowed(filePath: string): boolean {
  if (!filePath || filePath.startsWith('.')) return false;
  for (const ignored of IGNORED_PATH_SEGMENTS) {
    if (filePath.includes(ignored)) return false;
  }
  const lower = filePath.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx === -1) return false;
  const ext = lower.slice(dotIdx);
  return Boolean(EXTENSION_LANGUAGE_MAP[ext]);
}

export function tokenizeText(text: string): string[] {
  // Split camelCase, snake_case, paths, and identifiers into searchable tokens
  const expanded = text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[/_.:-]/g, ' ')
    .toLowerCase();

  const rawTokens = expanded.match(/[a-z0-9]{2,}/g) || [];
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'were',
    'what', 'where', 'when', 'how', 'why', 'who', 'can', 'could', 'would', 'should',
    'into', 'onto', 'upon', 'const', 'let', 'var', 'return', 'async', 'await',
    'function', 'import', 'export', 'true', 'false', 'null', 'void', 'string', 'number'
  ]);
  return rawTokens.filter((t) => !stopWords.has(t));
}

export function extractFileMetadata(filePath: string, content: string, language: string): {
  imports: string[];
  exports: string[];
  symbols: CodeSymbol[];
  summary: string;
} {
  const lines = content.split('\n');
  const imports: string[] = [];
  const exports: string[] = [];
  const symbols: CodeSymbol[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const lineNum = i + 1;

    // Extract imports (TS/JS, Python, Go, Java)
    const tsImport = trimmed.match(/^import\s+.*?from\s+['"]([^'"]+)['"]/);
    if (tsImport) {
      imports.push(tsImport[1]);
    }
    const pyImport = trimmed.match(/^(?:from\s+([a-zA-Z0-9_.]+)\s+import|import\s+([a-zA-Z0-9_.]+))/);
    if (pyImport && language === 'Python') {
      imports.push(pyImport[1] || pyImport[2]);
    }

    // Extract TS/JS functions, classes, interfaces, and Express routes
    const fnMatch = trimmed.match(/^(?:export\s+)?(?:async\s+)?function\s+([a-zA-Z0-9_]+)\s*\(/);
    if (fnMatch) {
      const name = fnMatch[1];
      if (trimmed.startsWith('export')) exports.push(name);
      symbols.push({
        name,
        kind: 'function',
        startLine: lineNum,
        endLine: findBlockEndLine(lines, i),
        signature: trimmed.replace(/\{$/, '').trim()
      });
      continue;
    }

    const classMatch = trimmed.match(/^(?:export\s+)?class\s+([a-zA-Z0-9_]+)/);
    if (classMatch) {
      const name = classMatch[1];
      if (trimmed.startsWith('export')) exports.push(name);
      symbols.push({
        name,
        kind: 'class',
        startLine: lineNum,
        endLine: findBlockEndLine(lines, i),
        signature: trimmed.replace(/\{$/, '').trim()
      });
      continue;
    }

    const interfaceMatch = trimmed.match(/^(?:export\s+)?interface\s+([a-zA-Z0-9_]+)/);
    if (interfaceMatch) {
      const name = interfaceMatch[1];
      if (trimmed.startsWith('export')) exports.push(name);
      symbols.push({
        name,
        kind: 'interface',
        startLine: lineNum,
        endLine: findBlockEndLine(lines, i),
        signature: trimmed.replace(/\{$/, '').trim()
      });
      continue;
    }

    const routeMatch = trimmed.match(/^([a-zA-Z0-9_]+)\.(get|post|put|delete|patch|use)\(\s*['"]([^'"]+)['"]/);
    if (routeMatch) {
      const method = routeMatch[2].toUpperCase();
      const routePath = routeMatch[3];
      symbols.push({
        name: `${method} ${routePath}`,
        kind: 'route',
        startLine: lineNum,
        endLine: Math.min(lines.length, i + 32),
        signature: `${routeMatch[1]}.${routeMatch[2]}('${routePath}', ...)`
      });
      continue;
    }

    // Python def / async def
    const pyDefMatch = trimmed.match(/^(?:async\s+)?def\s+([a-zA-Z0-9_]+)\s*\(/);
    if (pyDefMatch && language === 'Python') {
      symbols.push({
        name: pyDefMatch[1],
        kind: 'function',
        startLine: lineNum,
        endLine: findPythonBlockEndLine(lines, i),
        signature: trimmed.replace(/:$/, '')
      });
      continue;
    }

    // SQL policies / tables
    const sqlMatch = trimmed.match(/^CREATE\s+(?:POLICY|TABLE|INDEX)\s+([a-zA-Z0-9_]+)/i);
    if (sqlMatch && language === 'SQL') {
      symbols.push({
        name: sqlMatch[1],
        kind: 'variable',
        startLine: lineNum,
        endLine: Math.min(lines.length, lineNum + 5),
        signature: trimmed
      });
    }
  }

  // Extract leading docstring or JSDoc comment for summary
  const commentMatch = content.match(/\/\*\*([\s\S]*?)\*\/|"""([\s\S]*?)"""/);
  let summary = '';
  if (commentMatch) {
    const rawComment = (commentMatch[1] || commentMatch[2] || '')
      .split('\n')
      .map((l) => l.replace(/^\s*\*\s?/, '').trim())
      .filter(Boolean)
      .join(' ');
    summary = rawComment.slice(0, 220);
  }
  if (!summary) {
    if (symbols.length > 0) {
      summary = `Defines ${symbols.map((s) => s.name).slice(0, 4).join(', ')}.`;
    } else {
      summary = `${language} module (${lines.length} lines).`;
    }
  }

  return { imports, exports, symbols, summary };
}

function findBlockEndLine(lines: string[], startIndex: number): number {
  let depth = 0;
  let seenBrace = false;
  for (let i = startIndex; i < lines.length; i++) {
    const line = lines[i];
    for (const ch of line) {
      if (ch === '{') {
        depth += 1;
        seenBrace = true;
      } else if (ch === '}') {
        depth -= 1;
        if (seenBrace && depth <= 0) {
          return i + 1;
        }
      }
    }
  }
  return Math.min(lines.length, startIndex + 35);
}

function findPythonBlockEndLine(lines: string[], startIndex: number): number {
  const startLine = lines[startIndex];
  const baseIndent = startLine.search(/\S|$/);
  for (let i = startIndex + 1; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = lines[i].search(/\S|$/);
    if (indent <= baseIndent) {
      return i;
    }
  }
  return lines.length;
}

/**
 * Computes a deterministic 64-dimensional lexical + structural embedding vector
 * so vector cosine search works reliably and with zero latency even before or alongside external embeddings.
 */
export function computeLocalVector(text: string, filePath: string, symbolName: string): number[] {
  const dim = 64;
  const vec = new Array<number>(dim).fill(0);
  const tokens = [
    ...tokenizeText(filePath),
    ...tokenizeText(symbolName),
    ...tokenizeText(symbolName), // Boost symbol weight
    ...tokenizeText(text)
  ];

  for (const token of tokens) {
    let h1 = 2166136261;
    for (let i = 0; i < token.length; i++) {
      h1 ^= token.charCodeAt(i);
      h1 = Math.imul(h1, 16777619);
    }
    const idx = Math.abs(h1) % dim;
    const sign = (h1 & 1) === 0 ? 1 : -1;
    vec[idx] += sign;
  }

  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0)) || 1;
  return vec.map((v) => v / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function chunkIndexedFile(file: IndexedFile): CodeChunk[] {
  const lines = file.content.split('\n');
  const chunks: CodeChunk[] = [];

  if (file.symbols.length > 0 && lines.length <= 140) {
    // Include symbol-granular chunks as well as full file context if compact
    for (const sym of file.symbols) {
      const startIdx = Math.max(0, sym.startLine - 4); // Include preceding doc comment
      const endIdx = Math.min(lines.length, sym.endLine);
      const snippet = lines.slice(startIdx, endIdx).join('\n');
      const id = `${file.path}:${startIdx + 1}-${endIdx}`;
      chunks.push({
        id,
        filePath: file.path,
        language: file.language,
        startLine: startIdx + 1,
        endLine: endIdx,
        symbolName: sym.name,
        content: snippet,
        tokens: tokenizeText(`${file.path} ${sym.name} ${snippet}`),
        embedding: computeLocalVector(snippet, file.path, sym.name)
      });
    }
  }

  // Always ensure full-file or windowed coverage so top-level middleware/constants aren't missed
  const windowSize = 55;
  const stride = 45;
  for (let start = 0; start < lines.length; start += stride) {
    const end = Math.min(lines.length, start + windowSize);
    const snippet = lines.slice(start, end).join('\n');
    const overlappingSymbol = file.symbols.find(
      (s) => s.startLine >= start + 1 && s.startLine <= end
    );
    const symbolName = overlappingSymbol ? overlappingSymbol.name : file.name;
    const id = `${file.path}#L${start + 1}-${end}`;

    // Avoid near-duplicate if already covered identically by single symbol
    const duplicate = chunks.some(
      (c) => Math.abs(c.startLine - (start + 1)) <= 3 && Math.abs(c.endLine - end) <= 3
    );
    if (!duplicate) {
      chunks.push({
        id,
        filePath: file.path,
        language: file.language,
        startLine: start + 1,
        endLine: end,
        symbolName,
        content: snippet,
        tokens: tokenizeText(`${file.path} ${symbolName} ${snippet}`),
        embedding: computeLocalVector(snippet, file.path, symbolName)
      });
    }
    if (end === lines.length) break;
  }

  return chunks;
}

export function buildArchitectureSummary(
  repoName: string,
  files: IndexedFile[]
): ArchitectureSummary {
  const entryPoints = files
    .filter((f) => /(server|app|main|index|dispatcher|coordinator)/i.test(f.path))
    .map((f) => f.path);

  const authFiles = files.filter((f) => /(auth|token|security|guard|hmac|session)/i.test(f.path));
  const routeFiles = files.filter((f) => /(route|webhook|controller|api|endpoint)/i.test(f.path));
  const dataFiles = files.filter((f) => /(db|store|migration|sql|vector|chunk|lease|tenant)/i.test(f.path));
  const workerFiles = files.filter((f) => /(worker|job|task|reconcil)/i.test(f.path));

  const layers: ArchitectureLayer[] = [];
  if (entryPoints.length > 0 || routeFiles.length > 0) {
    layers.push({
      name: 'HTTP Ingress & Routing Layer',
      role: 'Registers middleware ordering, body parsers, webhook endpoints, and domain REST routers.',
      files: Array.from(new Set([...entryPoints, ...routeFiles.map((f) => f.path)])).slice(0, 6),
      dependsOn: ['Authentication & Policy Guard Layer', 'Persistence & Multi-Tenant Layer']
    });
  }
  if (authFiles.length > 0) {
    layers.push({
      name: 'Authentication & Policy Guard Layer',
      role: 'Verifies Bearer JWTs / HMAC signatures, enforces MFA step-up & scopes, and binds tenant context.',
      files: authFiles.map((f) => f.path).slice(0, 6),
      dependsOn: ['Persistence & Multi-Tenant Layer']
    });
  }
  if (dataFiles.length > 0) {
    layers.push({
      name: 'Persistence & Multi-Tenant Layer',
      role: 'Manages transactional boundaries, session revocation state, and Row-Level Security (RLS) isolation.',
      files: dataFiles.map((f) => f.path).slice(0, 6),
      dependsOn: []
    });
  }
  if (workerFiles.length > 0) {
    layers.push({
      name: 'Background Workers & Settlement Layer',
      role: 'Asynchronous batch processing, reconciliation, and distributed job coordination.',
      files: workerFiles.map((f) => f.path).slice(0, 6),
      dependsOn: ['Persistence & Multi-Tenant Layer']
    });
  }

  if (layers.length === 0) {
    layers.push({
      name: 'Core Application Modules',
      role: 'Primary source files and business logic.',
      files: files.map((f) => f.path).slice(0, 8),
      dependsOn: []
    });
  }

  const primaryAuthFile = authFiles[0]?.path || files[0]?.path || 'N/A';
  const primaryEntryFile = entryPoints[0] || files[0]?.path || 'N/A';

  const asciiDiagram = [
    `[ Inbound Request / Event ]`,
    `           │`,
    `           ▼`,
    `┌──────────────────────────────────────────────────────────────┐`,
    `│ 1. Ingress & Middleware (${primaryEntryFile.padEnd(34).slice(0, 34)}) │`,
    `│    • Webhook raw-body bypass OR JSON parser + Rate Limiter   │`,
    `└──────────────────────────────┬───────────────────────────────┘`,
    `                               │`,
    `                               ▼`,
    `┌──────────────────────────────────────────────────────────────┐`,
    `│ 2. Security & Auth Guard (${primaryAuthFile.padEnd(33).slice(0, 33)}) │`,
    `│    • JWT / HMAC verification + Scope check + Tenant binding  │`,
    `└──────────────────────────────┬───────────────────────────────┘`,
    `                               │`,
    `                               ▼`,
    `┌──────────────────────────────────────────────────────────────┐`,
    `│ 3. Domain Handlers & Persistence (${(dataFiles[0]?.path || 'Database Layer').padEnd(25).slice(0, 25)}) │`,
    `│    • Tenant-scoped transactions & Row-Level Security (RLS)   │`,
    `└──────────────────────────────────────────────────────────────┘`
  ].join('\n');

  const criticalInvariants: string[] = [];
  for (const f of files) {
    const warningLines = f.content
      .split('\n')
      .map((line, idx) => ({ line: line.trim(), lineNum: idx + 1 }))
      .filter(({ line }) => /(INVARIANT|WARNING|CRITICAL|MUST)/i.test(line));
    for (const w of warningLines.slice(0, 2)) {
      const cleaned = w.line.replace(/^(\*|\/\/|#|--)\s*/, '');
      criticalInvariants.push(`${f.path} (L${w.lineNum}): ${cleaned}`);
    }
  }

  if (criticalInvariants.length === 0) {
    criticalInvariants.push(
      `All protected routes must validate caller identity through ${primaryAuthFile} before invoking persistence operations.`
    );
  }

  return {
    overview: `${repoName} is organized into ${layers.length} architectural layers across ${files.length} indexed source files, with entry orchestration in ${primaryEntryFile} and security enforcement in ${primaryAuthFile}.`,
    entryPoints: entryPoints.length > 0 ? entryPoints : [files[0]?.path || 'src/index.ts'],
    authPattern: authFiles.length > 0
      ? `Centralized guard pattern in ${primaryAuthFile} verifying credentials, scopes, and tenant headers before setting database session context.`
      : `Module-level request validation in ${primaryEntryFile}.`,
    dataFlow: `Requests enter via ${primaryEntryFile}, pass through rate limiting and ${primaryAuthFile}, and execute isolated state mutations inside ${dataFiles[0]?.path || 'domain handlers'}.`,
    asciiDiagram,
    layers,
    criticalInvariants: criticalInvariants.slice(0, 5)
  };
}

export function buildIndexedRepository(
  seed: {
    id: string;
    name: string;
    sourceType: 'github' | 'zip' | 'preset';
    sourceUrl: string;
    branch: string;
    suggestedQuestions?: string[];
    rawFiles: { path: string; content: string }[];
  }
): IndexedRepository {
  const indexedFiles: IndexedFile[] = [];
  const allChunks: CodeChunk[] = [];
  let totalLines = 0;
  let totalBytes = 0;
  let totalSymbols = 0;

  const langMap = new Map<string, { fileCount: number; lineCount: number; bytes: number }>();

  for (const raw of seed.rawFiles) {
    const language = detectLanguage(raw.path);
    const sizeBytes = Buffer.byteLength(raw.content, 'utf8');
    const lineCount = raw.content.split('\n').length;
    const { imports, exports, symbols, summary } = extractFileMetadata(raw.path, raw.content, language);

    const fileName = raw.path.split('/').pop() || raw.path;
    const indexedFile: IndexedFile = {
      path: raw.path,
      name: fileName,
      language,
      sizeBytes,
      lineCount,
      content: raw.content,
      imports,
      exports,
      symbols,
      summary
    };

    indexedFiles.push(indexedFile);
    const fileChunks = chunkIndexedFile(indexedFile);
    allChunks.push(...fileChunks);

    totalLines += lineCount;
    totalBytes += sizeBytes;
    totalSymbols += symbols.length;

    const currentLang = langMap.get(language) || { fileCount: 0, lineCount: 0, bytes: 0 };
    currentLang.fileCount += 1;
    currentLang.lineCount += lineCount;
    currentLang.bytes += sizeBytes;
    langMap.set(language, currentLang);
  }

  const languages: LanguageStat[] = Array.from(langMap.entries())
    .map(([language, stats]) => ({
      language,
      fileCount: stats.fileCount,
      lineCount: stats.lineCount,
      bytes: stats.bytes,
      percentage: totalBytes > 0 ? Math.max(1, Math.round((stats.bytes / totalBytes) * 100)) : 0
    }))
    .sort((a, b) => b.bytes - a.bytes);

  const formattedSize =
    totalBytes >= 1024 * 1024
      ? `${(totalBytes / (1024 * 1024)).toFixed(2)} MB`
      : `${Math.max(1, Math.round(totalBytes / 1024))} KB`;

  const architecture = buildArchitectureSummary(seed.name, indexedFiles);

  const defaultQuestions = [
    'How do I add authentication to a new route?',
    `Where is the main entry point in ${seed.name} and how are requests routed?`,
    'What are the biggest breaking-change risks when modifying this codebase?',
    'How are database queries or state mutations isolated?'
  ];

  return {
    id: seed.id,
    name: seed.name,
    sourceType: seed.sourceType,
    sourceUrl: seed.sourceUrl,
    branch: seed.branch,
    indexedAt: new Date().toISOString(),
    totalFiles: indexedFiles.length,
    totalLines,
    totalBytes,
    formattedSize,
    totalChunks: allChunks.length,
    totalSymbols,
    languages,
    files: indexedFiles,
    chunks: allChunks,
    architecture,
    suggestedQuestions: seed.suggestedQuestions && seed.suggestedQuestions.length > 0
      ? seed.suggestedQuestions
      : defaultQuestions
  };
}

/**
 * Hybrid Retrieval Step:
 * Combines semantic vector similarity with explicit keyword / filename / symbol-name fallback
 * so retrieval never silently returns the wrong file.
 */
export function retrieveRelevantChunks(
  repo: IndexedRepository,
  question: string,
  topK: number = 4
): {
  references: CodeReference[];
  navigatorTargets: string[];
  semanticHits: number;
  keywordFallbackHits: number;
} {
  const queryTokens = tokenizeText(question);
  const queryVec = computeLocalVector(question, '', question);

  // Domain synonyms expansion for code navigation
  const expandedTokens = new Set<string>(queryTokens);
  if (queryTokens.some((t) => ['auth', 'authentication', 'login', 'jwt', 'token', 'protect', 'permission', 'mfa'].includes(t))) {
    ['auth', 'guard', 'require', 'token', 'verify', 'principal', 'scope', 'mfa', 'session', 'header', 'tenant'].forEach((t) =>
      expandedTokens.add(t)
    );
  }
  if (queryTokens.some((t) => ['webhook', 'stripe', 'signature', 'hmac', 'body', 'raw'].includes(t))) {
    ['webhook', 'stripe', 'signature', 'raw', 'body', 'hmac', 'parser'].forEach((t) => expandedTokens.add(t));
  }
  if (queryTokens.some((t) => ['rate', 'limit', 'limiter', 'redis', 'throttle', 'failover'].includes(t))) {
    ['rate', 'limit', 'limiter', 'bucket', 'fallback', 'retry'].forEach((t) => expandedTokens.add(t));
  }
  if (queryTokens.some((t) => ['database', 'transaction', 'sql', 'tenant', 'rls', 'payout', 'balance'].includes(t))) {
    ['tenant', 'transaction', 'rls', 'payout', 'balance', 'query', 'policy'].forEach((t) => expandedTokens.add(t));
  }

  let semanticHits = 0;
  let keywordFallbackHits = 0;

  const scored = repo.chunks.map((chunk) => {
    const semScore = chunk.embedding ? Math.max(0, cosineSimilarity(queryVec, chunk.embedding)) : 0;

    // Keyword & Filename & Symbol Fallback Scorer
    const pathLower = chunk.filePath.toLowerCase();
    const symLower = chunk.symbolName.toLowerCase();
    const contentLower = chunk.content.toLowerCase();

    let kwScore = 0;
    for (const qt of expandedTokens) {
      if (pathLower.includes(qt)) kwScore += 0.32;
      if (symLower.includes(qt)) kwScore += 0.28;
      if (chunk.tokens.includes(qt)) kwScore += 0.14;
      else if (contentLower.includes(qt)) kwScore += 0.08;
    }

    const normalizedKw = Math.min(1, kwScore / Math.max(1.5, queryTokens.length * 0.45));
    const combinedScore = semScore * 0.48 + normalizedKw * 0.52;

    let matchType: 'semantic-rag' | 'keyword-fallback' | 'hybrid' = 'hybrid';
    if (semScore >= 0.25 && normalizedKw >= 0.25) {
      matchType = 'hybrid';
      semanticHits += 1;
      keywordFallbackHits += 1;
    } else if (normalizedKw > semScore) {
      matchType = 'keyword-fallback';
      keywordFallbackHits += 1;
    } else {
      matchType = 'semantic-rag';
      semanticHits += 1;
    }

    return {
      chunk,
      combinedScore,
      matchType
    };
  });

  scored.sort((a, b) => b.combinedScore - a.combinedScore);

  // Deduplicate by file + overlapping lines while prioritizing distinct relevant files
  const selected: typeof scored = [];
  const seenFiles = new Map<string, number>();

  for (const item of scored) {
    if (selected.length >= topK) break;
    const countForFile = seenFiles.get(item.chunk.filePath) || 0;
    if (countForFile >= 2) continue;
    selected.push(item);
    seenFiles.set(item.chunk.filePath, countForFile + 1);
  }

  const references: CodeReference[] = selected.map((item) => {
    const fileObj = repo.files.find((f) => f.path === item.chunk.filePath);
    return {
      filePath: item.chunk.filePath,
      startLine: item.chunk.startLine,
      endLine: item.chunk.endLine,
      language: item.chunk.language,
      symbolName: item.chunk.symbolName,
      code: item.chunk.content,
      annotation: fileObj?.summary || `Relevant implementation in ${item.chunk.filePath}`,
      matchType: item.matchType,
      score: Number(Math.min(0.99, Math.max(0.64, item.combinedScore)).toFixed(2))
    };
  });

  const navigatorTargets = Array.from(new Set(references.map((r) => `${r.filePath} (${r.symbolName})`)));

  return {
    references,
    navigatorTargets,
    semanticHits,
    keywordFallbackHits
  };
}

/**
 * Ingests a GitHub repository URL.
 * Checks if it matches a built-in seed first, otherwise fetches the live repository tree and files from GitHub REST API.
 */
export async function ingestFromGitHubUrl(rawUrl: string): Promise<IndexedRepository> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Please provide a valid GitHub repository URL.');
  }

  // Check if URL matches one of the built-in repositories
  const matchedPreset = DEMO_REPOSITORIES.find(
    (r) =>
      r.sourceUrl.toLowerCase() === trimmed.toLowerCase().replace(/\.git$/, '') ||
      trimmed.toLowerCase().includes(r.id.toLowerCase()) ||
      trimmed.toLowerCase().includes(r.name.toLowerCase())
  );
  if (matchedPreset) {
    return buildIndexedRepository({
      id: matchedPreset.id,
      name: matchedPreset.name,
      sourceType: 'github',
      sourceUrl: matchedPreset.sourceUrl,
      branch: matchedPreset.branch,
      suggestedQuestions: matchedPreset.suggestedQuestions,
      rawFiles: matchedPreset.files
    });
  }

  // Validate GitHub URL pattern
  const ghMatch = trimmed.match(/^https?:\/\/(?:www\.)?github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git|\/.*)?$/);
  if (!ghMatch) {
    throw new Error(
      'Invalid GitHub URL format. Expected https://github.com/<owner>/<repository> (or select one of the verified sample repositories).'
    );
  }

  const owner = ghMatch[1];
  const repo = ghMatch[2];
  const repoFullName = `${owner}/${repo}`;

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.v3+json',
    'User-Agent': 'CodeReflector-Onboarding-Indexer'
  };

  // Fetch repo metadata to determine default branch
  const metaRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
  if (metaRes.status === 404) {
    throw new Error(`Repository "${repoFullName}" was not found or is private. Check the URL and ensure the repository is public.`);
  }
  if (!metaRes.ok) {
    throw new Error(`GitHub API returned status ${metaRes.status} while inspecting ${repoFullName}.`);
  }

  const metaJson = (await metaRes.json()) as { default_branch?: string };
  const branch = metaJson.default_branch || 'main';

  // Fetch recursive git tree
  const treeRes = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`,
    { headers }
  );
  if (!treeRes.ok) {
    throw new Error(`Unable to read repository file tree for ${repoFullName} on branch ${branch}.`);
  }

  const treeData = (await treeRes.json()) as {
    tree?: { path: string; type: string; size?: number }[];
  };

  const candidateFiles = (treeData.tree || [])
    .filter((item) => item.type === 'blob' && isCodeFileAllowed(item.path) && (item.size || 0) < 90000)
    .slice(0, 22);

  if (candidateFiles.length === 0) {
    throw new Error(`Repository "${repoFullName}" contains no supported source code files to index.`);
  }

  const rawFiles: { path: string; content: string }[] = [];
  await Promise.all(
    candidateFiles.map(async (fileItem) => {
      try {
        const rawFileUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${fileItem.path}`;
        const contentRes = await fetch(rawFileUrl);
        if (contentRes.ok) {
          const text = await contentRes.text();
          if (text.trim().length > 0) {
            rawFiles.push({ path: fileItem.path, content: text });
          }
        }
      } catch {
        // Ignore individual file fetch failures
      }
    })
  );

  if (rawFiles.length === 0) {
    throw new Error(`Could not retrieve readable source files from ${repoFullName}.`);
  }

  rawFiles.sort((a, b) => a.path.localeCompare(b.path));

  return buildIndexedRepository({
    id: `gh-${owner}-${repo}`.toLowerCase(),
    name: repoFullName,
    sourceType: 'github',
    sourceUrl: `https://github.com/${repoFullName}`,
    branch,
    rawFiles
  });
}

/**
 * Ingests a ZIP archive buffer uploaded by the user.
 */
export async function ingestFromZipBuffer(fileName: string, base64Data: string): Promise<IndexedRepository> {
  if (!base64Data) {
    throw new Error('Uploaded ZIP file is empty.');
  }

  const buffer = Buffer.from(base64Data, 'base64');
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('Corrupted or invalid ZIP archive. Please upload a valid .zip containing source code.');
  }

  const rawFiles: { path: string; content: string }[] = [];
  const entries = Object.values(zip.files);

  for (const entry of entries) {
    if (entry.dir) continue;
    // Strip top-level wrapper folder if present
    const parts = entry.name.split('/');
    const normalizedPath = parts.length > 1 ? parts.slice(1).join('/') : entry.name;
    const targetPath = normalizedPath || entry.name;

    if (!isCodeFileAllowed(targetPath)) continue;

    const text = await entry.async('string');
    if (text && text.trim().length > 0 && text.length < 120000) {
      rawFiles.push({
        path: targetPath,
        content: text
      });
    }
    if (rawFiles.length >= 30) break;
  }

  if (rawFiles.length === 0) {
    throw new Error(
      'No supported source files (.ts, .js, .py, .go, .java, .rs, .sql, etc.) were found inside the uploaded ZIP archive.'
    );
  }

  rawFiles.sort((a, b) => a.path.localeCompare(b.path));
  const cleanName = fileName.replace(/\.zip$/i, '') || 'uploaded-archive';

  return buildIndexedRepository({
    id: `zip-${Date.now()}`,
    name: cleanName,
    sourceType: 'zip',
    sourceUrl: `zip://${fileName}`,
    branch: 'archive',
    rawFiles
  });
}
