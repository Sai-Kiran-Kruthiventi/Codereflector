import React, { useState } from 'react';
import { Copy, Check, FileCode, ArrowUpRight } from 'lucide-react';

interface CodeBlockViewerProps {
  filePath: string;
  startLine: number;
  endLine: number;
  language: string;
  symbolName?: string;
  code: string;
  annotation?: string;
  matchType?: 'semantic-rag' | 'keyword-fallback' | 'hybrid';
  score?: number;
  onInspectFile?: (filePath: string, startLine: number, endLine: number) => void;
}

/**
 * Tokenizes a code line using strictly the pitch deck's palette:
 * white, ice-blue (#93C5FD), confident blue (#60A5FA), and muted slate (#94A3B8) on deep navy (#0A0F1D).
 * No green, purple, pink, or warm colors.
 */
function highlightLineStrictPalette(line: string): React.ReactNode {
  const trimmed = line.trim();
  if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('--') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
    return <span className="text-[#94A3B8] italic">{line}</span>;
  }

  // Split by strings, keywords, and punctuation while preserving exact whitespace
  const parts = line.split(/('[^']*'|"[^"]*"|`[^`]*`|\b(?:import|export|from|async|await|function|return|const|let|var|if|else|try|catch|throw|new|class|interface|def|for|in|SELECT|FROM|WHERE|INSERT|INTO|UPDATE|SET|ALTER|TABLE|CREATE|POLICY|USING)\b)/g);

  return parts.map((part, idx) => {
    if (!part) return null;
    if (
      (part.startsWith("'") && part.endsWith("'")) ||
      (part.startsWith('"') && part.endsWith('"')) ||
      (part.startsWith('`') && part.endsWith('`'))
    ) {
      return (
        <span key={idx} className="text-[#93C5FD]">
          {part}
        </span>
      );
    }
    if (
      /^(import|export|from|async|await|function|return|const|let|var|if|else|try|catch|throw|new|class|interface|def|for|in|SELECT|FROM|WHERE|INSERT|INTO|UPDATE|SET|ALTER|TABLE|CREATE|POLICY|USING)$/.test(
        part
      )
    ) {
      return (
        <span key={idx} className="text-[#60A5FA] font-semibold">
          {part}
        </span>
      );
    }
    return (
      <span key={idx} className="text-[#F8FAFC]">
        {part}
      </span>
    );
  });
}

export const CodeBlockViewer: React.FC<CodeBlockViewerProps> = ({
  filePath,
  startLine,
  endLine,
  language,
  symbolName,
  code,
  annotation,
  matchType,
  score,
  onInspectFile
}) => {
  const [copied, setCopied] = useState(false);
  const lines = code.split('\n');

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const matchLabel =
    matchType === 'semantic-rag'
      ? 'RAG Vector Match'
      : matchType === 'keyword-fallback'
      ? 'Keyword / Path Match'
      : 'Hybrid RAG + Symbol Match';

  return (
    <div className="bg-[#0A0F1D] text-white overflow-hidden border border-[#1E293B]">
      {/* Header bar with exact file path and line numbers */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#0F172A] border-b border-[#1E293B] text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <FileCode className="w-4 h-4 text-[#60A5FA] shrink-0" />
          <span className="font-mono font-semibold text-white truncate">{filePath}</span>
          <span className="text-[#94A3B8]" aria-hidden="true">·</span>
          <span className="font-mono text-[#60A5FA] tabular-nums shrink-0">
            Lines {startLine}–{endLine}
          </span>
          {symbolName && (
            <>
              <span className="text-[#94A3B8]" aria-hidden="true">·</span>
              <span className="font-mono text-[#CBD5E1] truncate">{symbolName}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-[11px] text-[#94A3B8] font-mono tabular-nums">
            {language}
            {score ? ` · ${matchLabel} (${Math.round(score * 100)}%)` : ''}
          </span>

          {onInspectFile && (
            <button
              type="button"
              onClick={() => onInspectFile(filePath, startLine, endLine)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#60A5FA] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Open in file tree</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#CBD5E1] hover:text-white bg-[#1E293B] transition-colors whitespace-nowrap cursor-pointer"
            title="Copy snippet"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#60A5FA]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Annotation bar if present */}
      {annotation && (
        <div className="px-4 py-2 bg-[#0D1527] border-b border-[#1E293B] text-xs text-[#CBD5E1]">
          <span className="font-semibold text-[#60A5FA] uppercase tracking-wider mr-2">Context:</span>
          <span>{annotation}</span>
        </div>
      )}

      {/* Line-numbered monospace code body */}
      <div className="p-4 overflow-x-auto text-xs leading-relaxed font-mono">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => {
              const lineNumber = startLine + idx;
              return (
                <tr key={lineNumber} className="hover:bg-[#1E293B]/50">
                  <td className="select-none pr-4 text-right text-[#64748B] tabular-nums w-10 align-top">
                    {lineNumber}
                  </td>
                  <td className="whitespace-pre text-[#F8FAFC] align-top">
                    {highlightLineStrictPalette(line)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
