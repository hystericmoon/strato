import { useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { EXTENSION_SOURCE_FILES } from '../lib/extensionBundle';

interface ExtensionFilesViewProps {
  onDownloadZip: () => void;
  downloadingZip: boolean;
}

export function ExtensionFilesView({
  onDownloadZip,
  downloadingZip,
}: ExtensionFilesViewProps) {
  const [selectedPath, setSelectedPath] = useState(EXTENSION_SOURCE_FILES[0].path);
  const [copied, setCopied] = useState(false);

  const selectedFile =
    EXTENSION_SOURCE_FILES.find((f) => f.path === selectedPath) || EXTENSION_SOURCE_FILES[0];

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
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Manifest V3 Extension Package</h1>
          <p
            className="mt-1 text-sm"
            style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
          >
            Standalone Chrome Extension source files ready for{' '}
            <code className="font-mono text-xs">chrome://extensions</code> &gt; Load unpacked.
          </p>
        </div>

        <button
          type="button"
          onClick={onDownloadZip}
          disabled={downloadingZip}
          className="m3-btn-tonal inline-flex min-h-11 items-center gap-2 px-5 text-sm font-semibold whitespace-nowrap disabled:opacity-60 sm:h-10 sm:min-h-0"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>{downloadingZip ? 'Packing ZIP...' : 'Download Unpacked ZIP'}</span>
        </button>
      </div>

      {/* 3-step install instructions */}
      <div
        className="m3-surface-low grid grid-cols-1 gap-4 rounded-[28px] border p-5 md:grid-cols-3"
        style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
      >
        <div>
          <div className="text-xs font-semibold" style={{ color: 'var(--md-sys-color-primary)' }}>
            01. Extract Package
          </div>
          <p
            className="mt-1 text-xs leading-relaxed"
            style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
          >
            Download and unzip <code className="font-mono">strato-sphere-mv3-extension.zip</code> (or
            use the <code className="font-mono">/extension</code> directory directly).
          </p>
        </div>
        <div>
          <div className="text-xs font-semibold" style={{ color: 'var(--md-sys-color-primary)' }}>
            02. Load Unpacked
          </div>
          <p
            className="mt-1 text-xs leading-relaxed"
            style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
          >
            Open <code className="font-mono">chrome://extensions</code>, enable Developer mode, and
            select the extracted folder containing <code className="font-mono">manifest.json</code>.
          </p>
        </div>
        <div>
          <div className="text-xs font-semibold" style={{ color: 'var(--md-sys-color-primary)' }}>
            03. Baked Project Secrets
          </div>
          <p
            className="mt-1 text-xs leading-relaxed"
            style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
          >
            Set <code className="font-mono">SUPABASE_URL</code> and{' '}
            <code className="font-mono">SUPABASE_ANON_KEY</code> in AI Studio Secrets before
            exporting. They are baked into <code className="font-mono">lib/env.js</code> so you only
            sign in with your email and password.
          </p>
        </div>
      </div>

      {/* Split File Browser + Code Viewer */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[280px_1fr]">
        <aside
          aria-label="Extension source files"
          className="m3-surface-low rounded-[28px] border p-3"
          style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
        >
          <div className="space-y-1">
            {EXTENSION_SOURCE_FILES.map((file) => {
              const isSelected = file.path === selectedFile.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => {
                    setSelectedPath(file.path);
                    setCopied(false);
                  }}
                  aria-current={isSelected ? 'true' : undefined}
                  className="flex min-h-11 w-full items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left text-xs font-medium transition-colors sm:min-h-0"
                  style={{
                    backgroundColor: isSelected
                      ? 'var(--md-sys-color-secondary-container)'
                      : 'transparent',
                    color: isSelected
                      ? 'var(--md-sys-color-on-secondary-container)'
                      : 'var(--md-sys-color-on-surface)',
                  }}
                >
                  <FileCode2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate font-mono">{file.path}</span>
                </button>
              );
            })}
          </div>
        </aside>

        <section
          aria-label={`Source code for ${selectedFile.path}`}
          className="m3-surface-low overflow-hidden rounded-[28px] border"
          style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5"
            style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
          >
            <div className="min-w-0">
              <div className="font-mono text-sm font-semibold">{selectedFile.path}</div>
              <div
                className="text-xs"
                style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
              >
                {selectedFile.role}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="m3-btn-outlined inline-flex min-h-11 shrink-0 items-center gap-1.5 px-3.5 text-xs font-semibold whitespace-nowrap sm:h-9 sm:min-h-0"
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

          <pre
            className="max-h-[540px] overflow-auto p-5 font-mono text-xs leading-relaxed"
            style={{ backgroundColor: 'var(--md-sys-color-surface)' }}
          >
            <code>{selectedFile.content}</code>
          </pre>
        </section>
      </div>
    </div>
  );
}
