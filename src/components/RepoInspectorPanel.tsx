import React, { useState, useMemo } from 'react';
import { FolderTree, Network, Code2, Search, FileText, ChevronRight } from 'lucide-react';
import { IndexedRepository, IndexedFile } from '../types';

interface RepoInspectorPanelProps {
  repository: IndexedRepository;
  selectedFilePath: string | null;
  highlightedRange: { startLine: number; endLine: number } | null;
  onSelectFile: (filePath: string, range?: { startLine: number; endLine: number }) => void;
  onAskAboutSymbol: (prompt: string) => void;
}

export const RepoInspectorPanel: React.FC<RepoInspectorPanelProps> = ({
  repository,
  selectedFilePath,
  highlightedRange,
  onSelectFile,
  onAskAboutSymbol
}) => {
  const [activeTab, setActiveTab] = useState<'tree' | 'architecture' | 'symbols'>('tree');
  const [filterQuery, setFilterQuery] = useState('');

  const selectedFile: IndexedFile | undefined = useMemo(() => {
    if (selectedFilePath) {
      const match = repository.files.find((f) => f.path === selectedFilePath);
      if (match) return match;
    }
    return repository.files[0];
  }, [repository.files, selectedFilePath]);

  const filteredFiles = useMemo(() => {
    if (!filterQuery.trim()) return repository.files;
    const q = filterQuery.toLowerCase();
    return repository.files.filter(
      (f) =>
        f.path.toLowerCase().includes(q) ||
        f.language.toLowerCase().includes(q) ||
        f.symbols.some((s) => s.name.toLowerCase().includes(q))
    );
  }, [repository.files, filterQuery]);

  const allSymbols = useMemo(() => {
    const list: { filePath: string; language: string; name: string; kind: string; startLine: number; endLine: number; signature: string }[] = [];
    for (const f of repository.files) {
      for (const s of f.symbols) {
        list.push({
          filePath: f.path,
          language: f.language,
          name: s.name,
          kind: s.kind,
          startLine: s.startLine,
          endLine: s.endLine,
          signature: s.signature
        });
      }
    }
    if (!filterQuery.trim()) return list;
    const q = filterQuery.toLowerCase();
    return list.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.filePath.toLowerCase().includes(q) ||
        item.kind.toLowerCase().includes(q)
    );
  }, [repository.files, filterQuery]);

  return (
    <div className="bg-white border border-[#E2E8F0] flex flex-col h-full">
      {/* Top Panel Header */}
      <div className="p-5 border-b border-[#E2E8F0] bg-[#F8FAFC]">
        <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#1D4ED8] mb-1">
          REPOSITORY INFO PANEL
        </div>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-[#0B1221] truncate">
            {repository.name}
          </h3>
          <span className="text-xs font-mono text-[#475569] tabular-nums shrink-0">
            {repository.totalFiles} files · {repository.formattedSize}
          </span>
        </div>

        {/* Language distribution bar & unboxed metadata */}
        <div className="mt-3">
          <div className="flex h-1.5 w-full bg-[#E2E8F0] overflow-hidden">
            {repository.languages.map((lang, idx) => (
              <div
                key={lang.language}
                style={{ width: `${lang.percentage}%` }}
                className={
                  idx === 0
                    ? 'bg-[#1D4ED8]'
                    : idx === 1
                    ? 'bg-[#0B1221]'
                    : 'bg-[#64748B]'
                }
                title={`${lang.language}: ${lang.percentage}%`}
              />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#475569] tabular-nums">
            {repository.languages.map((lang, idx) => (
              <React.Fragment key={lang.language}>
                {idx > 0 && <span aria-hidden="true">·</span>}
                <span>
                  <strong className="font-semibold text-[#0B1221]">{lang.language}</strong> {lang.percentage}% ({lang.fileCount})
                </span>
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Interactive Tab Selector */}
        <div className="mt-4 grid grid-cols-3 bg-[#E2E8F0] p-1 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('tree')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'tree'
                ? 'bg-white text-[#0B1221]'
                : 'text-[#475569] hover:text-[#0B1221]'
            }`}
          >
            <FolderTree className="w-3.5 h-3.5 text-[#1D4ED8]" />
            <span>File Tree ({repository.totalFiles})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('architecture')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'architecture'
                ? 'bg-white text-[#0B1221]'
                : 'text-[#475569] hover:text-[#0B1221]'
            }`}
          >
            <Network className="w-3.5 h-3.5 text-[#1D4ED8]" />
            <span>Structure</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('symbols')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'symbols'
                ? 'bg-white text-[#0B1221]'
                : 'text-[#475569] hover:text-[#0B1221]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
            <span>AST ({repository.totalSymbols})</span>
          </button>
        </div>
      </div>

      {/* Filter Bar for Tree and Symbols */}
      {(activeTab === 'tree' || activeTab === 'symbols') && (
        <div className="px-4 py-2.5 border-b border-[#E2E8F0] bg-white">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder={
                activeTab === 'tree'
                  ? 'Filter indexed files or symbols...'
                  : 'Search parsed functions, classes, routes...'
              }
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F3F4F6] text-[#0B1221] placeholder-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>
        </div>
      )}

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === 'tree' && (
          <div className="divide-y divide-[#E2E8F0]">
            {/* File Tree List */}
            <div className="max-h-64 overflow-y-auto divide-y divide-[#F1F5F9]">
              {filteredFiles.map((file) => {
                const isSelected = selectedFile?.path === file.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => onSelectFile(file.path)}
                    className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#EFF6FF] border-l-4 border-[#1D4ED8]'
                        : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? 'text-[#1D4ED8]' : 'text-[#64748B]'
                        }`}
                      />
                      <span
                        className={`font-mono text-xs truncate ${
                          isSelected ? 'font-bold text-[#1D4ED8]' : 'text-[#0B1221]'
                        }`}
                      >
                        {file.path}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-[#64748B] tabular-nums shrink-0">
                      {file.lineCount}L · {file.symbols.length} sym
                    </span>
                  </button>
                );
              })}
              {filteredFiles.length === 0 && (
                <div className="p-6 text-center text-xs text-[#64748B]">
                  No indexed files match "{filterQuery}".
                </div>
              )}
            </div>

            {/* Selected File Source & Extracted AST Metadata */}
            {selectedFile && (
              <div className="p-4 bg-white">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                      INDEXED SOURCE VIEWER
                    </div>
                    <div className="font-mono text-xs font-bold text-[#0B1221]">
                      {selectedFile.path}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onAskAboutSymbol(`Explain the responsibilities and breaking-change risks in ${selectedFile.path}`)
                    }
                    className="px-2.5 py-1 text-xs font-semibold bg-[#F3F4F6] hover:bg-[#1D4ED8] hover:text-white text-[#0B1221] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Ask about file
                  </button>
                </div>

                <p className="text-xs text-[#475569] mb-3 leading-relaxed">
                  {selectedFile.summary}
                </p>

                {selectedFile.symbols.length > 0 && (
                  <div className="mb-3 p-2.5 bg-[#F3F4F6]">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                      Parsed Symbols (Click to jump)
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono">
                      {selectedFile.symbols.map((sym, idx) => (
                        <React.Fragment key={`${sym.name}-${sym.startLine}`}>
                          {idx > 0 && <span className="text-[#94A3B8]">·</span>}
                          <button
                            type="button"
                            onClick={() =>
                              onSelectFile(selectedFile.path, {
                                startLine: sym.startLine,
                                endLine: sym.endLine
                              })
                            }
                            className="text-[#1D4ED8] hover:underline cursor-pointer tabular-nums"
                          >
                            {sym.name} (L{sym.startLine})
                          </button>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                )}

                {/* Full Source Code with Highlighted Line Ranges */}
                <div className="bg-[#0A0F1D] text-white p-3 overflow-x-auto max-h-80 font-mono text-[11px] leading-relaxed">
                  <table className="w-full border-collapse">
                    <tbody>
                      {selectedFile.content.split('\n').map((line, i) => {
                        const lineNum = i + 1;
                        const isHighlighted =
                          highlightedRange &&
                          lineNum >= highlightedRange.startLine &&
                          lineNum <= highlightedRange.endLine;
                        return (
                          <tr
                            key={lineNum}
                            className={
                              isHighlighted
                                ? 'bg-[#1D4ED8]/35 border-l-2 border-[#60A5FA]'
                                : ''
                            }
                          >
                            <td className="select-none pr-3 text-right text-[#64748B] tabular-nums w-8 align-top">
                              {lineNum}
                            </td>
                            <td className="whitespace-pre text-[#F8FAFC] align-top">
                              {line}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'architecture' && (
          <div className="p-4 space-y-5">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8] mb-1">
                AUTO-GENERATED STRUCTURAL SUMMARY
              </div>
              <p className="text-xs text-[#0B1221] leading-relaxed">
                {repository.architecture.overview}
              </p>
            </div>

            {/* Text-Based Architecture Visualization */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8] mb-2">
                TEXT-BASED ARCHITECTURE VISUALIZATION
              </div>
              <pre className="bg-[#0A0F1D] text-[#F8FAFC] p-3.5 text-[11px] font-mono overflow-x-auto leading-snug">
                {repository.architecture.asciiDiagram}
              </pre>
            </div>

            {/* Architectural Layers */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8] mb-2">
                DETECTED ARCHITECTURAL LAYERS
              </div>
              <div className="space-y-2.5">
                {repository.architecture.layers.map((layer, idx) => (
                  <div key={layer.name} className="p-3 bg-[#F3F4F6]">
                    <div className="text-xs font-extrabold text-[#0B1221]">
                      0{idx + 1}. {layer.name}
                    </div>
                    <p className="text-xs text-[#475569] mt-1">{layer.role}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-[#1D4ED8]">
                      {layer.files.map((fp, i) => (
                        <React.Fragment key={fp}>
                          {i > 0 && <span className="text-[#94A3B8]">·</span>}
                          <button
                            type="button"
                            onClick={() => {
                              onSelectFile(fp);
                              setActiveTab('tree');
                            }}
                            className="hover:underline cursor-pointer"
                          >
                            {fp}
                          </button>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Critical Repository Invariants */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8] mb-2">
                DETECTED REPOSITORY INVARIANTS
              </div>
              <div className="space-y-2">
                {repository.architecture.criticalInvariants.map((inv, idx) => (
                  <div
                    key={idx}
                    className="p-3 bg-[#F3F4F6] border-l-4 border-[#0B1221] text-xs text-[#0B1221]"
                  >
                    {inv}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'symbols' && (
          <div className="divide-y divide-[#E2E8F0]">
            {allSymbols.map((sym, idx) => (
              <div
                key={`${sym.filePath}-${sym.name}-${idx}`}
                className="p-3.5 hover:bg-[#F8FAFC] transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectFile(sym.filePath, {
                        startLine: sym.startLine,
                        endLine: sym.endLine
                      });
                      setActiveTab('tree');
                    }}
                    className="font-mono text-xs font-bold text-[#1D4ED8] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>{sym.name}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] font-mono text-[#64748B] tabular-nums">
                    {sym.kind} · L{sym.startLine}–L{sym.endLine}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-[#475569] mt-0.5 truncate">
                  {sym.filePath}
                </div>
              </div>
            ))}
            {allSymbols.length === 0 && (
              <div className="p-6 text-center text-xs text-[#64748B]">
                No extracted AST symbols match "{filterQuery}".
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
