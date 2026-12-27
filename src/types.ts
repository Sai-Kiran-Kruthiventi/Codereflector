export interface CodeSymbol {
  name: string;
  kind: 'function' | 'class' | 'interface' | 'method' | 'route' | 'variable';
  startLine: number;
  endLine: number;
  signature: string;
}

export interface IndexedFile {
  path: string;
  name: string;
  language: string;
  sizeBytes: number;
  lineCount: number;
  content: string;
  imports: string[];
  exports: string[];
  symbols: CodeSymbol[];
  summary: string;
}

export interface CodeChunk {
  id: string;
  filePath: string;
  language: string;
  startLine: number;
  endLine: number;
  symbolName: string;
  content: string;
  tokens: string[];
  embedding?: number[];
}

export interface LanguageStat {
  language: string;
  fileCount: number;
  lineCount: number;
  bytes: number;
  percentage: number;
}

export interface ArchitectureLayer {
  name: string;
  role: string;
  files: string[];
  dependsOn: string[];
}

export interface ArchitectureSummary {
  overview: string;
  entryPoints: string[];
  authPattern: string;
  dataFlow: string;
  asciiDiagram: string;
  layers: ArchitectureLayer[];
  criticalInvariants: string[];
}

export interface IndexedRepository {
  id: string;
  name: string;
  sourceType: 'github' | 'zip' | 'preset';
  sourceUrl: string;
  branch: string;
  indexedAt: string;
  totalFiles: number;
  totalLines: number;
  totalBytes: number;
  formattedSize: string;
  totalChunks: number;
  totalSymbols: number;
  languages: LanguageStat[];
  files: IndexedFile[];
  chunks: CodeChunk[];
  architecture: ArchitectureSummary;
  suggestedQuestions: string[];
}

export interface PipelineStepTrace {
  stepNumber: number;
  name: string;
  role: string;
  durationMs: number;
  detail: string;
  metadata?: string[];
}

export interface CodeReference {
  filePath: string;
  startLine: number;
  endLine: number;
  language: string;
  symbolName: string;
  code: string;
  annotation: string;
  matchType: 'semantic-rag' | 'keyword-fallback' | 'hybrid';
  score: number;
}

export interface RiskWarning {
  title: string;
  severity: 'HIGH' | 'MEDIUM';
  impactedFiles: string[];
  whatCouldBreak: string;
  safePattern: string;
}

export interface GroundedAnswer {
  headline: string;
  explanation: string;
  whereToLook: {
    filePath: string;
    lines: string;
    reason: string;
  }[];
  howToImplement: string[];
  codeReferences: CodeReference[];
  riskWarning: RiskWarning;
  pipelineTrace: PipelineStepTrace[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  groundedAnswer?: GroundedAnswer;
}

export interface PresetRepoMeta {
  id: string;
  name: string;
  description: string;
  url: string;
  primaryLanguage: string;
  fileCount: number;
}
