import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Loader2,
  Maximize2,
  Minimize2,
  Search,
  Terminal,
  X,
} from 'lucide-react';
import { cn } from '../../lib/utils';

interface BuildLogViewerProps {
  deploymentId: string;
  logs: string[];
  isStreaming: boolean;
  isTerminal: boolean;
  logsExpired?: boolean;
  logsLoading?: boolean;
}

interface ParsedLine {
  raw: string;
  timestamp: string | null;
  tag: string | null;
  message: string;
  tone: 'success' | 'error' | 'warning' | 'system' | 'default';
}

function parseLogLine(raw: string): ParsedLine {
  const match = raw.match(/^(\[\d{1,2}:\d{2}:\d{2}(?:\s?[AP]M)?\])\s+(\[[^\]]+\])\s*(.*)$/i);
  const timestamp = match ? match[1] : null;
  const tag = match ? match[2] : null;
  const message = match ? match[3] : raw;

  const lower = raw.toLowerCase();
  const isError =
    tag?.toLowerCase() === '[stderr]' ||
    tag?.toLowerCase() === '[error]' ||
    lower.includes('[error]') ||
    lower.includes('build failed') ||
    lower.includes('fatal:');
  const isSuccess =
    lower.includes('deployment is live') ||
    lower.includes('deployment live') ||
    lower.includes('build succeeded') ||
    lower.includes('completed successfully');
  const isWarning =
    !isError &&
    (lower.includes('warn') || lower.includes('deprecated'));
  const isSystem =
    !isError &&
    !isSuccess &&
    (tag?.toLowerCase() === '[system]');

  const tone: ParsedLine['tone'] = isError
    ? 'error'
    : isSuccess
    ? 'success'
    : isWarning
    ? 'warning'
    : isSystem
    ? 'system'
    : 'default';

  return { raw, timestamp, tag, message, tone };
}

function highlightText(text: string, query: string): React.ReactNode {
  if (!query) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const parts: React.ReactNode[] = [];
  let start = 0;
  let index = lowerText.indexOf(lowerQuery, start);

  while (index !== -1) {
    if (index > start) {
      parts.push(text.slice(start, index));
    }
    parts.push(
      <mark
        key={`${index}-${start}`}
        className="bg-[#FBBF24]/30 text-[#FAFAFA] rounded-[2px] px-0.5"
      >
        {text.slice(index, index + query.length)}
      </mark>
    );
    start = index + query.length;
    index = lowerText.indexOf(lowerQuery, start);
  }

  if (start < text.length) {
    parts.push(text.slice(start));
  }
  return parts;
}

export function BuildLogViewer({
  deploymentId,
  logs,
  isStreaming,
  isTerminal,
  logsExpired = false,
  logsLoading = false,
}: BuildLogViewerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [isOpen, setIsOpen] = useState(() => !isTerminal);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showLineNumbers, setShowLineNumbers] = useState(false);
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);

  useEffect(() => {
    setIsOpen(!isTerminal);
  }, [deploymentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const scrollRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);

  const parsedLogs = useMemo(() => logs.map(parseLogLine), [logs]);

  const trimmedQuery = searchQuery.trim();
  const matchCount = useMemo(() => {
    if (!trimmedQuery) return 0;
    const q = trimmedQuery.toLowerCase();
    return parsedLogs.reduce(
      (count, line) => (line.raw.toLowerCase().includes(q) ? count + 1 : count),
      0
    );
  }, [parsedLogs, trimmedQuery]);

  // Smart auto-scroll: stick to bottom unless user scrolled up
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (isNearBottomRef.current && !autoScrollPaused) {
      el.scrollTop = el.scrollHeight;
    }
  }, [logs.length, autoScrollPaused]);

  // Escape exits fullscreen mode
  useEffect(() => {
    if (!isExpanded) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsExpanded(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isExpanded]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 40;
    isNearBottomRef.current = nearBottom;
    setAutoScrollPaused(!nearBottom);
  };

  const jumpToLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    isNearBottomRef.current = true;
    setAutoScrollPaused(false);
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  const handleDownloadLogs = () => {
    const content = logs.join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${deploymentId}-build-logs.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (logsExpired && logs.length === 0) {
    return (
      <section
        aria-label="Build logs"
        className="flex flex-wrap items-center gap-3 rounded-[10px] border border-[#292929] bg-[#0A0A0A] px-5 py-3.5"
      >
        <div className="inline-flex items-center gap-2 text-[14px] font-semibold tracking-[-0.01em] text-[#FAFAFA]">
          <Terminal className="h-4 w-4 text-[#85858D]" aria-hidden="true" />
          <span>Build logs</span>
        </div>
        <span className="h-3.5 w-px bg-[#292929]" aria-hidden="true" />
        <div
          title="Build logs are retained in Redis for 24 hours after deployment"
          className="inline-flex items-center gap-1.5 text-[12px] text-[#85858D]"
        >
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Logs expired</span>
        </div>
      </section>
    );
  }

  if (logsLoading && isTerminal && logs.length === 0) {
    return (
      <section
        aria-label="Build logs"
        className="flex flex-wrap items-center gap-3 rounded-[10px] border border-[#292929] bg-[#0A0A0A] px-5 py-3.5"
      >
        <div className="inline-flex items-center gap-2 text-[14px] font-semibold tracking-[-0.01em] text-[#FAFAFA]">
          <Terminal className="h-4 w-4 text-[#85858D]" aria-hidden="true" />
          <span>Build logs</span>
        </div>
        <span className="h-3.5 w-px bg-[#292929]" aria-hidden="true" />
        <div className="inline-flex items-center gap-1.5 text-[12px] text-[#85858D]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          <span>Checking logs...</span>
        </div>
      </section>
    );
  }

  const containerClasses = isExpanded
    ? 'fixed inset-3 sm:inset-6 z-50 flex flex-col rounded-[10px] border border-[#292929] bg-[#0A0A0A] shadow-2xl overflow-hidden'
    : 'relative flex flex-col rounded-[10px] border border-[#292929] bg-[#0A0A0A] overflow-hidden';

  return (
    <>
      {isExpanded && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm"
          onClick={() => setIsExpanded(false)}
          aria-hidden="true"
        />
      )}

      <div className={containerClasses}>
        {/* Terminal Header */}
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 bg-[#111111]',
            (isOpen || isExpanded) && 'border-b border-[#292929]'
          )}
        >
          <button
            type="button"
            onClick={() => {
              if (!isExpanded) setIsOpen((prev) => !prev);
            }}
            aria-expanded={isOpen || isExpanded}
            className="flex items-center gap-2 text-left rounded-[6px] py-0.5 pr-2 text-[#FAFAFA] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
          >
            {!isExpanded &&
              (isOpen ? (
                <ChevronDown className="h-4 w-4 text-[#85858D]" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4 text-[#85858D]" aria-hidden="true" />
              ))}
            <Terminal className="h-4 w-4 text-[#A1A1AA]" aria-hidden="true" />
            <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-[#FAFAFA]">
              Build logs
            </h2>
            {isStreaming && !isTerminal && (
              <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#292929] bg-[#171717] px-2 py-0.5 text-[11px] font-medium text-[#4ADE80]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80] animate-pulse" />
                Live
              </span>
            )}
            {logs.length > 0 && !isStreaming && (
              <span className="font-mono text-[11px] rounded-[5px] border border-[#292929] bg-[#171717] px-1.5 py-0.5 text-[#85858D] tabular-nums">
                {logs.length} lines
              </span>
            )}
          </button>

          {(isOpen || isExpanded) && (
            <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
            {/* Search within logs */}
            <div className="relative flex-1 sm:w-56 max-w-xs">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#85858D]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Find in logs"
                aria-label="Find in build logs"
                className="h-8 w-full rounded-[6px] border border-[#292929] bg-[#0A0A0A] pl-8 pr-14 text-[12px] text-[#FAFAFA] placeholder:text-[#85858D] transition-colors focus-visible:outline-none focus-visible:border-[#3B82F6]"
              />
              {trimmedQuery && (
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  <span className="text-[11px] text-[#85858D] tabular-nums">
                    {matchCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear log search"
                    className="p-0.5 text-[#85858D] hover:text-[#FAFAFA] rounded"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowLineNumbers((prev) => !prev)}
              title={showLineNumbers ? 'Hide line numbers' : 'Show line numbers'}
              aria-label="Toggle line numbers"
              aria-pressed={showLineNumbers}
              className={cn(
                'h-8 px-2 rounded-[6px] border text-[11px] font-mono transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]',
                showLineNumbers
                  ? 'border-[#404040] bg-[#1C1C1C] text-[#FAFAFA]'
                  : 'border-[#292929] bg-[#0A0A0A] text-[#85858D] hover:text-[#FAFAFA] hover:border-[#404040]'
              )}
            >
              #
            </button>

            <button
              type="button"
              onClick={handleDownloadLogs}
              disabled={logs.length === 0}
              title="Download logs"
              aria-label="Download build logs"
              className="h-8 w-8 inline-flex items-center justify-center rounded-[6px] border border-[#292929] bg-[#0A0A0A] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-[#404040] hover:bg-[#1C1C1C] transition-colors duration-150 disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              <Download className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              title={isExpanded ? 'Exit fullscreen (Esc)' : 'Expand logs'}
              aria-label={isExpanded ? 'Exit fullscreen' : 'Expand build logs'}
              className="h-8 w-8 inline-flex items-center justify-center rounded-[6px] border border-[#292929] bg-[#0A0A0A] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-[#404040] hover:bg-[#1C1C1C] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              {isExpanded ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
            </div>
          )}
        </div>

        {/* Terminal Body */}
        {(isOpen || isExpanded) && (
        <div className="relative flex-1 min-h-0">
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className={cn(
              'overflow-auto dark-scrollbar font-mono text-[13px] leading-[1.65] px-4 py-3.5',
              isExpanded ? 'h-full' : 'h-[380px] sm:h-[440px] lg:h-[500px]'
            )}
          >
            {parsedLogs.length === 0 ? (
              <div className="text-[#85858D] text-[13px]">Waiting for build logs...</div>
            ) : (
              <div className="min-w-max space-y-0.5">
                {parsedLogs.map((line, index) => {
                  const toneClass =
                    line.tone === 'success'
                      ? 'text-[#4ADE80]'
                      : line.tone === 'error'
                      ? 'text-[#F87171]'
                      : line.tone === 'warning'
                      ? 'text-[#FBBF24]'
                      : line.tone === 'system'
                      ? 'text-[#FAFAFA]'
                      : 'text-[#FAFAFA]';

                  return (
                    <div
                      key={index}
                      className="flex items-start gap-3 px-1.5 py-0.5 rounded-[4px] hover:bg-[#171717]/70"
                    >
                      {showLineNumbers && (
                        <span className="w-7 text-right select-none text-[#85858D]/60 shrink-0 tabular-nums">
                          {index + 1}
                        </span>
                      )}

                      <div className="whitespace-pre">
                        {line.timestamp && (
                          <span className="text-[#85858D] mr-2">
                            {line.timestamp}
                          </span>
                        )}
                        {line.tag && (
                          <span
                            className={cn(
                              'mr-2',
                              line.tone === 'success'
                                ? 'text-[#4ADE80]'
                                : line.tone === 'error'
                                ? 'text-[#F87171]'
                                : line.tone === 'warning'
                                ? 'text-[#FBBF24]'
                                : line.tone === 'system'
                                ? 'text-[#4ADE80]'
                                : 'text-[#A1A1AA]'
                            )}
                          >
                            {line.tag}
                          </span>
                        )}
                        <span className={toneClass}>
                          {highlightText(line.message, trimmedQuery)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {autoScrollPaused && logs.length > 0 && (
            <button
              type="button"
              onClick={jumpToLatest}
              className="absolute bottom-3.5 right-4 inline-flex items-center gap-1.5 rounded-[8px] border border-[#292929] bg-[#171717] px-3 py-1.5 text-[12px] font-medium text-[#FAFAFA] shadow-lg hover:bg-[#1C1C1C] hover:border-[#404040] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              <span>Jump to latest</span>
            </button>
          )}
        </div>
        )}
      </div>
    </>
  );
}
