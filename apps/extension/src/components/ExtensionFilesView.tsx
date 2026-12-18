import { useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { EXTENSION_SOURCE_FILES } from '../lib/extensionBundle';

interface ExtensionFilesViewProps {
  onDownloadZip: () => void;
  downloadingZip: boolean;
  selectedPath?: string;
  onSelectPath?: (path: string) => void;
}

export function ExtensionFilesView({
  onDownloadZip,
  downloadingZip,
  selectedPath: controlledPath,
  onSelectPath,
}: ExtensionFilesViewProps) {
  const [internalPath, setInternalPath] = useState(EXTENSION_SOURCE_FILES[0].path);
  const [copied, setCopied] = useState(false);

  const activePath = controlledPath ?? internalPath;
  const selectedFile =
    EXTENSION_SOURCE_FILES.find((f) => f.path === activePath) || EXTENSION_SOURCE_FILES[0];

  const lines = selectedFile.content.split('\n');
  const byteSize = new TextEncoder().encode(selectedFile.content).length;

  function handleSelect(path: string) {
    setInternalPath(path);
    onSelectPath?.(path);
    setCopied(false);
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be restricted in some contexts
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-[clamp(1.75rem,3vw,2.35rem)] font-semibold leading-[1.15] tracking-[-0.03em]">
            Manifest V3 Extension Package
          </h1>
          <p className="mt-2.5 text-[15px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Inspect every standalone Chrome Extension source file ready for{' '}
            <code className="font-mono text-xs">chrome://extensions</code> and Load unpacked.
          </p>
        </div>

        <button
          type="button"
          onClick={onDownloadZip}
          disabled={downloadingZip}
          className="ds-btn-primary inline-flex min-h-11 items-center gap-2 px-4 text-xs font-semibold whitespace-nowrap disabled:opacity-60 sm:h-9 sm:min-h-0"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{downloadingZip ? 'Packing ZIP...' : 'Download Unpacked ZIP'}</span>
        </button>
      </div>

      {/* Hairline-divided 3-step install strip */}
      <div
        className="ds-panel grid grid-cols-1 divide-y overflow-hidden rounded-2xl md:grid-cols-3 md:divide-x md:divide-y-0"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="p-5" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            01. Extract Package
          </div>
          <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Download and unzip <code className="font-mono">strato-sphere-mv3-extension.zip</code>{' '}
            or point Chrome directly at the <code className="font-mono">/extension</code> directory.
          </p>
        </div>
        <div className="p-5" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            02. Load Unpacked
          </div>
          <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Open <code className="font-mono">chrome://extensions</code>, turn on Developer mode, and
            select the extracted folder containing <code className="font-mono">manifest.json</code>.
          </p>
        </div>
        <div className="p-5" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            03. Baked Project Secrets
          </div>
          <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Add <code className="font-mono">SUPABASE_URL</code> and{' '}
            <code className="font-mono">SUPABASE_ANON_KEY</code> in AI Studio Secrets before
            exporting. They compile into <code className="font-mono">lib/env.js</code>.
          </p>
        </div>
      </div>

      {/* Unified 21st.dev-style Split Registry Code Explorer */}
      <div className="ds-panel grid grid-cols-1 overflow-hidden rounded-2xl lg:grid-cols-[264px_minmax(0,1fr)]">
        <aside
          aria-label="Extension source files"
          className="border-b lg:border-r lg:border-b-0"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface-subtle)',
          }}
        >
          <div
            className="flex items-center justify-between border-b px-4 py-3 text-xs"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
              Files
            </span>
            <span className="font-mono tabular-nums">{EXTENSION_SOURCE_FILES.length}</span>
          </div>
          <div className="space-y-0.5 p-2">
            {EXTENSION_SOURCE_FILES.map((file) => {
              const isSelected = file.path === selectedFile.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => handleSelect(file.path)}
                  aria-current={isSelected ? 'true' : undefined}
                  className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors sm:min-h-0"
                  style={{
                    backgroundColor: isSelected ? 'var(--bg-surface-elevated)' : 'transparent',
                    color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  <FileCode2
                    className="h-3.5 w-3.5 shrink-0"
                    style={{
                      color: isSelected ? 'var(--accent-text)' : 'var(--text-muted)',
                    }}
                    aria-hidden="true"
                  />
                  <span className="truncate font-mono">{file.path}</span>
                </button>
              );
            })}
          </div>
        </aside>

        <section
          aria-label={`Source code for ${selectedFile.path}`}
          className="flex min-w-0 flex-col"
        >
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="min-w-0">
              <div className="truncate font-mono text-xs font-semibold">{selectedFile.path}</div>
              <div
                className="mt-0.5 flex flex-wrap items-center gap-2 text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                <span>{selectedFile.role}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{lines.length} lines</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{(byteSize / 1024).toFixed(1)} KB</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="ds-btn-secondary inline-flex min-h-11 shrink-0 items-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap sm:h-8 sm:min-h-0"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy File</span>
                </>
              )}
            </button>
          </div>

          <div
            className="max-h-[580px] overflow-auto font-mono text-xs leading-6"
            style={{ backgroundColor: 'var(--bg-canvas)' }}
          >
            <table className="w-full border-collapse">
              <tbody>
                {lines.map((line, index) => (
                  <tr key={index} className="hover:bg-[var(--bg-surface-subtle)]">
                    <td
                      aria-hidden="true"
                      className="w-12 select-none border-r px-3 text-right align-top tabular-nums"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {index + 1}
                    </td>
                    <td className="whitespace-pre px-4 align-top">
                      <code>{line || ' '}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
