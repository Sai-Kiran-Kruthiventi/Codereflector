import React, { useState, useRef } from 'react';
import { Upload, GitBranch, CheckCircle2, AlertTriangle, Loader2, FolderArchive } from 'lucide-react';
import { IndexedRepository, PresetRepoMeta } from '../types';

interface UploadIndexPanelProps {
  repository: IndexedRepository;
  presets: PresetRepoMeta[];
  onRepositoryIndexed: (repo: IndexedRepository) => void;
  onJumpToAsk: () => void;
}

const INDEXING_STAGES = [
  'Ingesting repository tree and reading source files...',
  'Parsing AST symbols (functions, classes, routes, imports) by language...',
  'Chunking code blocks and computing RAG vector store embeddings...',
  'Ready — ask me anything about this codebase'
];

export const UploadIndexPanel: React.FC<UploadIndexPanelProps> = ({
  repository,
  presets,
  onRepositoryIndexed,
  onJumpToAsk
}) => {
  const [inputMode, setInputMode] = useState<'github' | 'zip'>('github');
  const [githubUrl, setGithubUrl] = useState(repository.sourceUrl);
  const [isIndexing, setIsIndexing] = useState(false);
  const [stageIndex, setStageIndex] = useState<number>(3); // 3 = Ready
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const runStagedProgress = async <T,>(task: () => Promise<T>): Promise<T> => {
    setErrorMsg(null);
    setIsIndexing(true);
    setStageIndex(0);

    const t1 = setTimeout(() => setStageIndex(1), 280);
    const t2 = setTimeout(() => setStageIndex(2), 620);

    try {
      const result = await task();
      clearTimeout(t1);
      clearTimeout(t2);
      setStageIndex(3);
      setIsIndexing(false);
      return result;
    } catch (err) {
      clearTimeout(t1);
      clearTimeout(t2);
      setIsIndexing(false);
      throw err;
    }
  };

  const handleIndexGithub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!githubUrl.trim()) {
      setErrorMsg('Please enter a GitHub repository URL to index.');
      return;
    }

    try {
      const data = await runStagedProgress(async () => {
        const res = await fetch('/api/repo/index-github', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: githubUrl.trim() })
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || 'Failed to index GitHub repository.');
        }
        return json.repository as IndexedRepository;
      });
      onRepositoryIndexed(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to index repository.');
    }
  };

  const handleSelectPreset = async (preset: PresetRepoMeta) => {
    setGithubUrl(preset.url);
    setInputMode('github');
    try {
      const data = await runStagedProgress(async () => {
        const res = await fetch('/api/repo/select-preset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ presetId: preset.id })
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || 'Failed to load repository.');
        }
        return json.repository as IndexedRepository;
      });
      onRepositoryIndexed(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load preset repository.');
    }
  };

  const handleZipUpload = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setErrorMsg('Unsupported file format. Please upload a .zip archive containing source code.');
      return;
    }

    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const resultStr = String(reader.result || '');
          const commaIdx = resultStr.indexOf(',');
          resolve(commaIdx >= 0 ? resultStr.slice(commaIdx + 1) : resultStr);
        };
        reader.onerror = () => reject(new Error('Failed to read ZIP file from disk.'));
        reader.readAsDataURL(file);
      });

      const data = await runStagedProgress(async () => {
        const res = await fetch('/api/repo/index-zip', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: file.name, base64Data })
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || 'Failed to index ZIP archive.');
        }
        return json.repository as IndexedRepository;
      });
      onRepositoryIndexed(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process ZIP upload.');
    }
  };

  return (
    <div className="bg-white border border-[#E2E8F0] p-6 md:p-8">
      {/* Top Row: Eyebrow + Title + Mode Toggle */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[#E2E8F0]">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.14em] text-[#1D4ED8] mb-2">
            STEP 01 & 02 · UPLOAD & INDEX CODEBASE
          </div>
          <h3 className="text-2xl font-extrabold text-[#0B1221] tracking-tight">
            Connect a GitHub repository or upload a ZIP archive
          </h3>
          <p className="text-sm text-[#475569] mt-1">
            CodeReflector parses functions, classes, and imports by language and indexes chunks into a semantic + lexical RAG store.
          </p>
        </div>

        {/* Mode Segmented Control */}
        <div className="inline-flex bg-[#F3F4F6] p-1 self-start">
          <button
            type="button"
            onClick={() => {
              setInputMode('github');
              setErrorMsg(null);
            }}
            className={`px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              inputMode === 'github'
                ? 'bg-[#0B1221] text-white'
                : 'text-[#475569] hover:text-[#0B1221]'
            }`}
          >
            GitHub Repository URL
          </button>
          <button
            type="button"
            onClick={() => {
              setInputMode('zip');
              setErrorMsg(null);
            }}
            className={`px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              inputMode === 'zip'
                ? 'bg-[#0B1221] text-white'
                : 'text-[#475569] hover:text-[#0B1221]'
            }`}
          >
            Upload ZIP Archive
          </button>
        </div>
      </div>

      {/* Input Area */}
      <div className="mt-6">
        {inputMode === 'github' ? (
          <form onSubmit={handleIndexGithub} className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <GitBranch className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/owner/repository"
                  className="w-full pl-10 pr-4 py-3 text-sm font-mono bg-[#F3F4F6] text-[#0B1221] placeholder-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                />
              </div>
              <button
                type="submit"
                disabled={isIndexing}
                className="px-6 py-3 bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 text-white text-sm font-bold transition-colors whitespace-nowrap cursor-pointer"
              >
                {isIndexing ? 'Indexing Repository...' : 'Index Repository'}
              </button>
            </div>

            {/* Quick-switch verified repositories for live pitch demo */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-bold uppercase tracking-wider text-[#475569] mr-1">
                Verified Demo Repositories:
              </span>
              {presets.map((preset) => {
                const isCurrent = repository.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`px-3 py-1.5 text-xs font-mono transition-colors whitespace-nowrap cursor-pointer ${
                      isCurrent
                        ? 'bg-[#0B1221] text-white font-semibold'
                        : 'bg-[#F3F4F6] text-[#0B1221] hover:bg-[#E2E8F0]'
                    }`}
                  >
                    {preset.name} ({preset.fileCount} files · {preset.primaryLanguage})
                  </button>
                );
              })}
            </div>
          </form>
        ) : (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const droppedFile = e.dataTransfer.files?.[0];
              if (droppedFile) handleZipUpload(droppedFile);
            }}
            className="bg-[#F3F4F6] p-8 text-center"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,application/zip"
              onChange={(e) => {
                const selected = e.target.files?.[0];
                if (selected) handleZipUpload(selected);
              }}
              className="hidden"
            />
            <FolderArchive className="w-8 h-8 text-[#1D4ED8] mx-auto mb-3" />
            <div className="text-sm font-bold text-[#0B1221]">
              Drop a repository .zip archive here, or browse from your computer
            </div>
            <p className="text-xs text-[#475569] mt-1 max-w-md mx-auto">
              Automatically extracts TypeScript, JavaScript, Python, Go, Java, Rust, and SQL source files and builds a local vector index.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isIndexing}
              className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Select .zip File to Index</span>
            </button>
          </div>
        )}
      </div>

      {/* Graceful Error Message Banner */}
      {errorMsg && (
        <div className="mt-5 p-4 bg-[#F3F4F6] border-l-4 border-[#0B1221] flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
          <div className="text-xs text-[#0B1221]">
            <div className="font-bold uppercase tracking-wider text-[#0B1221] mb-0.5">
              REPOSITORY INGESTION NOTICE
            </div>
            <p className="text-[#475569] leading-relaxed">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* Indexing Progress & Ready State Strip */}
      <div className="mt-6 p-4 bg-[#F3F4F6] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {isIndexing ? (
            <Loader2 className="w-5 h-5 text-[#1D4ED8] animate-spin shrink-0" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-[#1D4ED8] shrink-0" />
          )}
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
              {isIndexing ? `INDEXING STEP 0${stageIndex + 1} OF 04` : 'INDEXING COMPLETE'}
            </div>
            <div className="text-sm font-extrabold text-[#0B1221]">
              {INDEXING_STAGES[stageIndex]}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-[#475569] tabular-nums">
            Active: <strong className="text-[#0B1221]">{repository.name}</strong>
          </span>
          <button
            type="button"
            onClick={onJumpToAsk}
            className="px-4 py-2 bg-[#0B1221] hover:bg-[#1D4ED8] text-white text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
          >
            Ask a Question ↓
          </button>
        </div>
      </div>

      {/* Post-Index Stats: Flat Light-Gray Rectangular Panels */}
      <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#F3F4F6] p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
            INDEXED FILES
          </div>
          <div className="text-2xl font-extrabold text-[#0B1221] mt-1 tabular-nums">
            {repository.totalFiles} files
          </div>
          <div className="text-xs text-[#475569] mt-0.5 tabular-nums">
            {repository.totalLines.toLocaleString()} lines of source code
          </div>
        </div>

        <div className="bg-[#F3F4F6] p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
            LANGUAGES DETECTED
          </div>
          <div className="text-2xl font-extrabold text-[#0B1221] mt-1 tabular-nums">
            {repository.languages.length} {repository.languages.length === 1 ? 'language' : 'languages'}
          </div>
          <div className="text-xs text-[#475569] mt-0.5 truncate">
            {repository.languages.map((l) => `${l.language} (${l.percentage}%)`).join(' · ')}
          </div>
        </div>

        <div className="bg-[#F3F4F6] p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
            APPROXIMATE SIZE
          </div>
          <div className="text-2xl font-extrabold text-[#0B1221] mt-1 tabular-nums">
            {repository.formattedSize}
          </div>
          <div className="text-xs text-[#475569] mt-0.5 tabular-nums">
            {repository.totalBytes.toLocaleString()} bytes parsed
          </div>
        </div>

        <div className="bg-[#F3F4F6] p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
            RAG VECTOR STORE
          </div>
          <div className="text-2xl font-extrabold text-[#0B1221] mt-1 tabular-nums">
            {repository.totalChunks} chunks
          </div>
          <div className="text-xs text-[#475569] mt-0.5 tabular-nums">
            {repository.totalSymbols} AST functions & classes
          </div>
        </div>
      </div>
    </div>
  );
};
