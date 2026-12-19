import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, MessageSquareText, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { formatDateRu, formatDateTime, todayLocal } from '../lib/date';
import ConfirmDialog from './ConfirmDialog';
import EmptyState from './EmptyState';
import { cn } from '../lib/utils';
import type { Note } from '../types';

interface NotesPanelProps {
  /** Show notes of one calendar day (and create notes for that day). */
  date?: string;
  /** Show notes linked to one intake (with an optional date picker in the form). */
  intakeId?: number;
  title?: string;
  subtitle?: string;
  /** Compact heading for embedding inside cards. */
  compact?: boolean;
  onChanged?: () => void;
}

function wasEdited(note: Note): boolean {
  if (!note.updatedAt || !note.createdAt) return false;
  return new Date(note.updatedAt).getTime() - new Date(note.createdAt).getTime() > 2000;
}

export default function NotesPanel({ date, intakeId, title, subtitle, compact = false, onChanged }: NotesPanelProps) {
  const { showToast } = useToast();
  const today = todayLocal();

  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [formDate, setFormDate] = useState(date || today);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);
  const [deleting, setDeleting] = useState(false);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Keep the form date in sync when the selected day changes on the Home screen.
  useEffect(() => {
    if (date) setFormDate(date);
  }, [date]);

  const query = date
    ? `date=${encodeURIComponent(date)}`
    : intakeId
      ? `intakeId=${encodeURIComponent(String(intakeId))}`
      : '';

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await api.get<{ items: Note[] }>(`/notes${query ? `?${query}` : ''}`);
      if (!mounted.current) return;
      setNotes(data.items);
    } catch (err) {
      if (!mounted.current) return;
      setLoadError(api.errorMessage(err));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    setLoading(true);
    setEditingId(null);
    setDeleteTarget(null);
    void load();
  }, [load]);

  const noteDate = date || formDate;

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) {
      setFormError('Напишите пару слов о самочувствии');
      return;
    }
    if (trimmed.length > 1000) {
      setFormError('Заметка не должна быть длиннее 1000 символов');
      return;
    }
    if (!date && formDate > today) {
      setFormError('Нельзя добавить заметку на будущую дату');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload: { text: string; date: string; intakeId?: number } = { text: trimmed, date: noteDate };
      if (intakeId) payload.intakeId = intakeId;
      const res = await api.post<{ note: Note }>('/notes', payload);
      if (!mounted.current) return;
      if (date) {
        // Notes for a fixed day: add to the list (the backend returns newest first).
        setNotes((prev) => [res.note, ...prev.filter((n) => n.id !== res.note.id)]);
      } else {
        await load();
      }
      setText('');
      showToast('Заметка сохранена');
      onChanged?.();
    } catch (err) {
      const message = api.errorMessage(err);
      setFormError(message);
    } finally {
      if (mounted.current) setSaving(false);
    }
  };

  const startEdit = (note: Note) => {
    setEditingId(note.id);
    setEditText(note.text);
    setEditError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText('');
    setEditError(null);
  };

  const saveEdit = async (note: Note) => {
    const trimmed = editText.trim();
    if (!trimmed) {
      setEditError('Текст заметки не может быть пустым');
      return;
    }
    if (trimmed.length > 1000) {
      setEditError('Заметка не должна быть длиннее 1000 символов');
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      const res = await api.patch<{ note: Note }>(`/notes/${note.id}`, { text: trimmed });
      if (!mounted.current) return;
      setNotes((prev) => prev.map((n) => (n.id === note.id ? { ...n, ...res.note } : n)));
      setEditingId(null);
      setEditText('');
      showToast('Заметка обновлена');
      onChanged?.();
    } catch (err) {
      setEditError(api.errorMessage(err));
    } finally {
      if (mounted.current) setEditSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/notes/${deleteTarget.id}`);
      if (!mounted.current) return;
      setNotes((prev) => prev.filter((n) => n.id !== deleteTarget.id));
      setDeleteTarget(null);
      showToast('Заметка удалена');
      onChanged?.();
    } catch (err) {
      showToast(api.errorMessage(err), 'error');
    } finally {
      if (mounted.current) setDeleting(false);
    }
  };

  const HeadingTag = compact ? 'h3' : 'h2';

  return (
    <section className={compact ? '' : 'card p-5 sm:p-6'} aria-label={title || 'Заметки о самочувствии'}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200">
          <MessageSquareText className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <HeadingTag className="font-display text-base font-bold text-ink sm:text-lg">
            {title || 'Заметки о самочувствии'}
          </HeadingTag>
          <p className="mt-0.5 text-[13px] leading-relaxed text-muted">
            {subtitle ||
              (date
                ? `Как вы себя чувствовали ${formatDateRu(date)}? Короткая запись поможет заметить закономерности.`
                : 'Записывайте наблюдения: как прошёл приём, как спали, что изменилось в самочувствии.')}
          </p>
        </div>
      </div>

      {/* Add note */}
      <form onSubmit={handleAdd} className="mt-4">
        <label htmlFor={`note-text-${date || intakeId || 'all'}`} className="sr-only">
          Текст заметки
        </label>
        <textarea
          id={`note-text-${date || intakeId || 'all'}`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (formError) setFormError(null);
          }}
          rows={2}
          maxLength={1000}
          placeholder="Например: «Спал хорошо, утром было больше энергии»"
          className={cn('input min-h-[84px] resize-y leading-relaxed', formError && 'input-error')}
        />
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-wrap items-end gap-2">
            {!date && (
              <div>
                <label htmlFor={`note-date-${intakeId || 'all'}`} className="label mb-1 text-xs">
                  Дата заметки
                </label>
                <input
                  id={`note-date-${intakeId || 'all'}`}
                  type="date"
                  value={formDate}
                  max={today}
                  onChange={(e) => {
                    setFormDate(e.target.value || today);
                    if (formError) setFormError(null);
                  }}
                  className="input min-h-[42px] w-[160px] px-3 py-2 text-sm"
                />
              </div>
            )}
            <span className="pb-2 text-[11px] text-muted">{text.length}/1000</span>
          </div>
          <button type="submit" disabled={saving || !text.trim()} className="btn btn-primary btn-sm sm:min-w-[130px]">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Добавить заметку
          </button>
        </div>
        {formError && (
          <p role="alert" className="mt-2 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]">
            {formError}
          </p>
        )}
      </form>

      {/* Notes list */}
      <div className="mt-5">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            Загружаем заметки…
          </div>
        ) : loadError ? (
          <div className="rounded-2xl border border-line bg-surface2/60 px-4 py-4 text-center text-sm text-muted">
            <p>{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void load();
              }}
              className="btn btn-outline btn-sm mt-3"
            >
              Повторить
            </button>
          </div>
        ) : notes.length === 0 ? (
          <EmptyState
            icon={MessageSquareText}
            title="Заметок пока нет"
            description="Добавьте первую запись — даже пара слов о сне и энергии помогает видеть картину целиком."
            className="!py-6"
          />
        ) : (
          <ul className="space-y-2.5">
            {notes.map((note) => {
              const isEditing = editingId === note.id;
              return (
                <li key={note.id} className="rounded-2xl border border-line/60 bg-surface2/50 p-3.5 sm:p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-ink">{note.authorName || 'Пользователь'}</p>
                      <p className="mt-0.5 text-[11.5px] text-muted">
                        {formatDateRu(note.date, { year: note.date.slice(0, 4) !== today.slice(0, 4) })}
                        {' · '}
                        {formatDateTime(note.createdAt)}
                        {wasEdited(note) && <span className="text-muted/80"> · изменено</span>}
                      </p>
                    </div>
                    {!isEditing && (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(note)}
                          aria-label="Редактировать заметку"
                          title="Редактировать"
                          className="icon-btn h-9 w-9 rounded-xl text-muted hover:text-forest dark:hover:text-mint-200"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(note)}
                          aria-label="Удалить заметку"
                          title="Удалить"
                          className="icon-btn h-9 w-9 rounded-xl text-muted hover:text-[#B0503B] dark:hover:text-[#F0A493]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {!intakeId && note.intakeName && (
                    <span className="mt-2 inline-flex items-center rounded-full border border-line/70 bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                      {note.intakeName}
                    </span>
                  )}

                  {isEditing ? (
                    <div className="mt-2.5">
                      <textarea
                        value={editText}
                        onChange={(e) => {
                          setEditText(e.target.value);
                          if (editError) setEditError(null);
                        }}
                        rows={3}
                        maxLength={1000}
                        autoFocus
                        className={cn('input min-h-[88px] resize-y py-2.5 text-sm leading-relaxed', editError && 'input-error')}
                        aria-label="Изменённый текст заметки"
                      />
                      {editError && (
                        <p role="alert" className="mt-1.5 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]">
                          {editError}
                        </p>
                      )}
                      <div className="mt-2 flex items-center justify-end gap-2">
                        <button type="button" onClick={cancelEdit} disabled={editSaving} className="btn btn-ghost btn-sm">
                          <X className="h-4 w-4" />
                          Отмена
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveEdit(note)}
                          disabled={editSaving || !editText.trim()}
                          className="btn btn-primary btn-sm"
                        >
                          {editSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                          Сохранить
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 whitespace-pre-line break-words text-[14px] leading-relaxed text-ink">{note.text}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Удалить заметку?"
        description="Заметка исчезнет из истории самочувствия. Это действие нельзя отменить."
        confirmLabel="Удалить"
        cancelLabel="Оставить"
        tone="danger"
        loading={deleting}
        onConfirm={() => void confirmDelete()}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </section>
  );
}
