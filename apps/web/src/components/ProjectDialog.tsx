import { useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import {
  PROJECT_NAME_MAX_LENGTH,
  PROJECT_QUESTION_MAX_LENGTH,
  type Project,
} from '@strato/shared';
import type { CreateProjectInput } from '../types/ui';
import { useMountedRef } from '../hooks/useMountedRef';
import { ModalDialog } from './ModalDialog';

interface ProjectDialogProps {
  /** Null creates a project. */
  project: Project | null;
  onClose: () => void;
  onSubmit: (input: CreateProjectInput) => Promise<void>;
}

export function ProjectDialog({ project, onClose, onSubmit }: ProjectDialogProps) {
  const [initial] = useState(() => ({
    name: project?.name ?? '',
    question: project?.question ?? '',
  }));
  const [name, setName] = useState(initial.name);
  const [question, setQuestion] = useState(initial.question);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [nameInvalid, setNameInvalid] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const mounted = useMountedRef();

  const title = project ? 'Edit project' : 'New project';
  const dirty = name !== initial.name || question !== initial.question;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setNameInvalid(false);

    if (!name.trim()) {
      setErrorMessage('Enter a project name.');
      setNameInvalid(true);
      nameRef.current?.focus();
      return;
    }

    setSaving(true);
    try {
      await onSubmit({ name: name.trim(), question: question.trim() || null });
      if (mounted.current) onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save the project.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog
      onClose={onClose}
      dirty={dirty}
      labelledBy="project-dialog-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)] border border-[var(--border-subtle)] max-h-[90dvh] overflow-y-auto"
    >
      <div className="p-6 sm:p-7">
        <div className="flex items-center justify-between gap-3 mb-5">
          <h2 id="project-dialog-title" className="studio-heading-md">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title.toLowerCase()} dialog`}
            className="w-11 h-11 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="project-name" className="block text-sm font-medium text-[var(--text-primary)]">
              Project name
            </label>
            <input
              ref={nameRef}
              id="project-name"
              type="text"
              required
              data-autofocus
              autoComplete="off"
              maxLength={PROJECT_NAME_MAX_LENGTH}
              aria-invalid={nameInvalid ? true : undefined}
              aria-describedby={nameInvalid ? 'project-error' : undefined}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Billing settings redesign"
              className="w-full h-11 sm:h-10 px-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-sm focus:border-[var(--accent)] ui-transition"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="project-question" className="block text-sm font-medium text-[var(--text-primary)]">
              What are you trying to answer? (optional)
            </label>
            <textarea
              id="project-question"
              rows={3}
              maxLength={PROJECT_QUESTION_MAX_LENGTH}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. How might we make changing a plan feel safe?"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-sm focus:border-[var(--accent)] resize-y ui-transition"
            />
          </div>

          {errorMessage && (
            <div
              id="project-error"
              role="alert"
              className="rounded-lg px-3.5 py-2.5 bg-[var(--danger-bg)] border border-[var(--danger-fg)]/35 text-[var(--danger-text)] text-sm"
            >
              {errorMessage}
            </div>
          )}

          <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-[38px] px-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] text-sm font-medium ui-transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] sm:min-h-[38px] px-5 rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] text-sm font-medium disabled:opacity-55 ui-transition"
            >
              {project ? (saving ? 'Saving...' : 'Save changes') : saving ? 'Creating...' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </ModalDialog>
  );
}
