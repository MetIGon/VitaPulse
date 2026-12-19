import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  ChevronRight,
  Download,
  Eye,
  FileText,
  FileUp,
  Info,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import Modal from '../components/Modal';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { MAX_PDF_SIZE } from '../lib/constants';
import { formatDateRu, formatFileSize, todayLocal } from '../lib/date';
import { cn } from '../lib/utils';
import type { AnalysisItem } from '../types';

/* ------------------------------ Upload modal ------------------------------ */

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: (item: AnalysisItem) => void;
}

function UploadAnalysisModal({ open, onClose, onUploaded }: UploadModalProps) {
  const today = todayLocal();
  const [title, setTitle] = useState('');
  const [analysisDate, setAnalysisDate] = useState(today);
  const [comment, setComment] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; date?: string; file?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const pickFile = (candidate: File | null | undefined) => {
    if (!candidate) return;
    const isPdfName = candidate.name.toLowerCase().endsWith('.pdf');
    const isPdfMime = candidate.type === 'application/pdf' || candidate.type === 'application/x-pdf';
    if (!isPdfName && !isPdfMime) {
      setFile(null);
      setErrors((prev) => ({ ...prev, file: 'Можно загрузить только PDF-файл. Выберите документ с расширением .pdf', form: undefined }));
      return;
    }
    if (candidate.size > MAX_PDF_SIZE) {
      setFile(null);
      setErrors((prev) => ({ ...prev, file: 'Файл больше 10 МБ. Загрузите, пожалуйста, PDF до 10 МБ.', form: undefined }));
      return;
    }
    if (candidate.size === 0) {
      setFile(null);
      setErrors((prev) => ({ ...prev, file: 'Файл пустой — выберите другой документ.', form: undefined }));
      return;
    }
    setFile(candidate);
    setErrors((prev) => ({ ...prev, file: undefined, form: undefined }));
    if (!title.trim()) {
      setTitle(candidate.name.replace(/\.pdf$/i, '').slice(0, 120));
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer?.files?.[0];
    pickFile(dropped);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: typeof errors = {};
    const cleanTitle = title.trim();
    if (!cleanTitle) next.title = 'Укажите название анализа — например, «Общий анализ крови»';
    else if (cleanTitle.length > 120) next.title = 'Название должно быть не длиннее 120 символов';
    if (!analysisDate) next.date = 'Укажите дату анализа';
    else if (analysisDate > today) next.date = 'Дата анализа не может быть в будущем';
    if (!file) next.file = 'Выберите PDF-файл для загрузки';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      const form = new FormData();
      form.append('title', cleanTitle);
      form.append('analysisDate', analysisDate);
      form.append('comment', comment.trim());
      form.append('file', file as File);
      const res = await api.upload<{ item: AnalysisItem }>('/analyses', form);
      onUploaded(res.item);
    } catch (err) {
      setErrors({ form: api.errorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Загрузить PDF-анализ"
      description="Только PDF до 10 МБ. Распознавание текста не выполняется — вы сохраняете и просматриваете оригинальный документ."
      size="md"
      dismissible={!saving}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.form && (
          <div
            role="alert"
            className="rounded-2xl border border-[#C46A55]/40 bg-[#C46A55]/10 px-4 py-3 text-sm font-medium leading-relaxed text-[#9A4433] dark:text-[#F0A493]"
          >
            {errors.form}
          </div>
        )}

        {/* File picker */}
        <div>
          <span className="label">
            PDF-файл <span className="text-[#B0503B]">*</span>
          </span>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-6 text-center transition',
              dragging
                ? 'border-forest bg-forest-50/70 dark:bg-forest-400/10'
                : errors.file
                  ? 'border-[#C46A55]/60 bg-[#C46A55]/[0.04]'
                  : 'border-line bg-surface2/40 hover:border-forest/40 hover:bg-surface2/70',
            )}
          >
            {file ? (
              <>
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200">
                  <FileText className="h-6 w-6" aria-hidden="true" />
                </span>
                <p className="mt-3 max-w-full break-all text-sm font-bold text-ink">{file.name}</p>
                <p className="mt-1 text-xs text-muted">
                  {formatFileSize(file.size)} · PDF
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <button type="button" onClick={() => inputRef.current?.click()} className="btn btn-outline btn-sm">
                    Выбрать другой файл
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFile(null);
                      if (inputRef.current) inputRef.current.value = '';
                    }}
                    className="btn btn-ghost btn-sm"
                  >
                    <X className="h-4 w-4" />
                    Убрать
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface text-forest shadow-card dark:text-mint-200">
                  <UploadCloud className="h-6 w-6" aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm font-semibold text-ink">Перетащите PDF сюда или выберите на устройстве</p>
                <p className="mt-1 text-xs text-muted">Только PDF · не больше 10 МБ · без OCR</p>
                <button type="button" onClick={() => inputRef.current?.click()} className="btn btn-primary btn-sm mt-3">
                  <FileUp className="h-4 w-4" />
                  Выбрать файл
                </button>
              </>
            )}
            <input
              ref={inputRef}
              id="analysis-file"
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              onChange={(e) => {
                pickFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>
          {errors.file && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]">
              {errors.file}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="analysis-title" className="label">
            Название анализа <span className="text-[#B0503B]">*</span>
          </label>
          <input
            id="analysis-title"
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (errors.title || errors.form) setErrors((prev) => ({ ...prev, title: undefined, form: undefined }));
            }}
            maxLength={120}
            placeholder="Например, Общий анализ крови"
            className={cn('input', errors.title && 'input-error')}
            autoComplete="off"
          />
          {errors.title && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]">
              {errors.title}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="analysis-date" className="label">
            Дата анализа <span className="text-[#B0503B]">*</span>
          </label>
          <input
            id="analysis-date"
            type="date"
            value={analysisDate}
            max={today}
            onChange={(e) => {
              setAnalysisDate(e.target.value);
              if (errors.date || errors.form) setErrors((prev) => ({ ...prev, date: undefined, form: undefined }));
            }}
            className={cn('input', errors.date && 'input-error')}
          />
          {errors.date && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-[#B0503B] dark:text-[#F0A493]">
              {errors.date}
            </p>
          )}
          {!errors.date && <p className="hint mt-1.5">Дата, когда был сдан анализ — по ней удобно искать в списке.</p>}
        </div>

        <div>
          <label htmlFor="analysis-comment" className="label">
            Комментарий <span className="font-normal text-muted">— необязательно</span>
          </label>
          <textarea
            id="analysis-comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Например: сдавала натощак, направление от терапевта"
            className="input min-h-[76px] resize-y py-2.5 text-sm leading-relaxed"
          />
          <p className="hint mt-1">До 500 символов. {comment.length}/500</p>
        </div>

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={saving} className="btn btn-outline">
            Отмена
          </button>
          <button type="submit" disabled={saving} className="btn btn-primary">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
            {saving ? 'Загружаем…' : 'Загрузить PDF'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* --------------------------------- Page --------------------------------- */

export default function AnalysesPage() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const openParam = searchParams.get('open');
  const selectedId = openParam && /^\d+$/.test(openParam) ? Number(openParam) : null;
  const isViewing = selectedId !== null;

  const [items, setItems] = useState<AnalysisItem[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const [uploadOpen, setUploadOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AnalysisItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const [preview, setPreview] = useState<AnalysisItem | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [blobLoading, setBlobLoading] = useState(false);
  const [blobError, setBlobError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const listSeq = useRef(0);
  const blobSeq = useRef(0);
  const blobUrlRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(q.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [q]);

  const loadList = useCallback(
    async (silent = false) => {
      const seq = ++listSeq.current;
      if (!silent) setListLoading(true);
      try {
        const query = new URLSearchParams();
        if (debouncedQ) query.set('q', debouncedQ);
        if (from) query.set('from', from);
        if (to) query.set('to', to);
        const qs = query.toString();
        const data = await api.get<{ items: AnalysisItem[] }>(`/analyses${qs ? `?${qs}` : ''}`);
        if (seq !== listSeq.current || !mountedRef.current) return;
        setItems(data.items);
        setListError(null);
      } catch (err) {
        if (seq !== listSeq.current || !mountedRef.current) return;
        setListError(api.errorMessage(err));
      } finally {
        if (seq === listSeq.current && mountedRef.current) setListLoading(false);
      }
    },
    [debouncedQ, from, to],
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const setOpenId = useCallback(
    (id: number | null) => {
      const next = new URLSearchParams(searchParams);
      if (id === null) next.delete('open');
      else next.set('open', String(id));
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  // Resolve metadata for the selected analysis (even if filters hide it from the list).
  useEffect(() => {
    if (selectedId === null) {
      setPreview(null);
      return;
    }
    const fromList = items.find((item) => item.id === selectedId) || null;
    if (fromList) {
      setPreview(fromList);
      return;
    }
    let cancelled = false;
    api
      .get<{ item: AnalysisItem }>(`/analyses/${selectedId}`)
      .then((res) => {
        if (!cancelled) setPreview(res.item);
      })
      .catch(() => {
        /* the blob loader below reports the error */
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, items]);

  // Load the PDF blob for the built-in viewer. Using a blob keeps the httpOnly-cookie
  // authenticated request working and lets the Service Worker serve cached PDFs offline.
  useEffect(() => {
    const seq = ++blobSeq.current;
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    setBlobUrl(null);
    setBlobError(null);
    if (selectedId === null) {
      setBlobLoading(false);
      return;
    }
    setBlobLoading(true);
    api
      .blob(`/analyses/${selectedId}/file`)
      .then((blob) => {
        if (seq !== blobSeq.current || !mountedRef.current) return;
        const pdfBlob = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
        const url = URL.createObjectURL(pdfBlob);
        blobUrlRef.current = url;
        setBlobUrl(url);
      })
      .catch((err) => {
        if (seq !== blobSeq.current || !mountedRef.current) return;
        setBlobError(api.errorMessage(err));
      })
      .finally(() => {
        if (seq === blobSeq.current && mountedRef.current) setBlobLoading(false);
      });
  }, [selectedId, reloadTick]);

  const hasFilters = debouncedQ !== '' || from !== '' || to !== '';
  const resetFilters = () => {
    setQ('');
    setDebouncedQ('');
    setFrom('');
    setTo('');
  };

  const handleUploaded = (item: AnalysisItem) => {
    setUploadOpen(false);
    showToast(`«${item.title}» загружен и сохранён в профиле`);
    window.dispatchEvent(new CustomEvent('vp:notifications-refresh'));
    void loadList(true);
    setOpenId(item.id);
  };

  const handleDownload = async (item: AnalysisItem) => {
    if (downloading) return;
    setDownloading(true);
    try {
      await api.download(`/analyses/${item.id}/file?download=1`, item.originalName || `${item.title}.pdf`);
    } catch (err) {
      showToast(api.errorMessage(err), 'error');
    } finally {
      if (mountedRef.current) setDownloading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const target = deleteTarget;
      await api.delete(`/analyses/${target.id}`);
      showToast(`Анализ «${target.title}» удалён`, 'info');
      setDeleteTarget(null);
      if (selectedId === target.id) setOpenId(null);
      setPreview((prev) => (prev?.id === target.id ? null : prev));
      setItems((prev) => prev.filter((i) => i.id !== target.id));
      void loadList(true);
    } catch (err) {
      showToast(api.errorMessage(err), 'error');
    } finally {
      if (mountedRef.current) setDeleting(false);
    }
  };

  const viewer = useMemo(() => {
    if (selectedId === null) return null;
    const meta = preview && preview.id === selectedId ? preview : null;
    return { meta };
  }, [preview, selectedId]);

  const viewerBody = (
    <div className="flex min-w-0 flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line/60 p-4 sm:p-5">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <button
            type="button"
            onClick={() => setOpenId(null)}
            aria-label="Вернуться к списку"
            className="icon-btn -ml-1 h-10 w-10 rounded-xl text-muted hover:text-ink lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
          <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-forest-50 text-forest dark:bg-forest-400/20 dark:text-mint-200 sm:flex">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="break-words font-display text-[17px] font-bold leading-snug text-ink sm:text-lg">
              {viewer?.meta?.title || 'Просмотр анализа'}
            </h2>
            {viewer?.meta && (
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                <span className="inline-flex items-center gap-1 font-semibold text-ink/80">
                  <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatDateRu(viewer.meta.analysisDate, { year: true })}
                </span>
                <span className="text-line">•</span>
                <span>{formatFileSize(viewer.meta.size)}</span>
                <span className="text-line">•</span>
                <span className="break-all">{viewer.meta.originalName}</span>
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {viewer?.meta && (
            <>
              <button
                type="button"
                onClick={() => void handleDownload(viewer.meta as AnalysisItem)}
                disabled={downloading}
                className="btn btn-outline btn-sm min-h-[42px]"
                title="Скачать PDF"
              >
                {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                <span className="hidden sm:inline">Скачать</span>
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(viewer.meta as AnalysisItem)}
                className="btn btn-outline btn-sm min-h-[42px] !px-3 !text-[#9A4433] hover:!border-[#C46A55]/50 hover:!bg-[#C46A55]/10 dark:!text-[#F0A493]"
                title="Удалить анализ"
                aria-label="Удалить анализ"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {viewer?.meta?.comment && (
        <div className="flex items-start gap-2 border-b border-line/60 bg-surface2/40 px-4 py-3 text-[13px] leading-relaxed text-muted sm:px-5">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-pre-line break-words">{viewer.meta.comment}</span>
        </div>
      )}

      {/* PDF frame */}
      <div className="relative p-3 sm:p-4">
        <div className="relative h-[68dvh] min-h-[420px] w-full overflow-hidden rounded-2xl border border-line/70 bg-surface2/50 lg:h-[calc(100vh-292px)] lg:min-h-[520px]">
          {blobLoading && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-surface/85 text-muted backdrop-blur-sm">
              <Loader2 className="h-7 w-7 animate-spin text-forest dark:text-mint-200" />
              <p className="text-sm">Открываем PDF…</p>
            </div>
          )}
          {blobError && !blobLoading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
              <FileText className="h-10 w-10 text-muted/50" aria-hidden="true" />
              <p className="text-sm font-semibold text-ink">Не удалось открыть PDF</p>
              <p className="max-w-sm text-sm leading-relaxed text-muted">{blobError}</p>
              <button type="button" onClick={() => setReloadTick((v) => v + 1)} className="btn btn-primary btn-sm mt-2">
                <RefreshCw className="h-4 w-4" />
                Попробовать снова
              </button>
            </div>
          )}
          {blobUrl && !blobError && (
            <iframe
              key={blobUrl}
              src={`${blobUrl}#view=FitH`}
              title={viewer?.meta ? `PDF: ${viewer.meta.title}` : 'PDF-анализ'}
              className="h-full w-full border-0 bg-white"
            />
          )}
        </div>
        <p className="mt-2.5 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-muted">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Текст не распознаётся — вы видите оригинал документа. Если встроенный просмотрщик не отображается, скачайте файл и откройте его в приложении для PDF.
          </span>
        </p>
      </div>
    </div>
  );

  return (
    <div>
      {!isViewing && (
        <PageIntro
          title="PDF-анализы"
          subtitle="Храните результаты анализов в одном месте: загружайте PDF до 10 МБ, ищите по названию и дате и просматривайте оригиналы. Текст не распознаётся — только просмотр документа."
          actions={
            <button type="button" onClick={() => setUploadOpen(true)} className="btn btn-cta">
              <UploadCloud className="h-4 w-4" />
              Загрузить PDF
            </button>
          }
        />
      )}

      <div
        className={cn(
          'grid grid-cols-1 items-start gap-5',
          isViewing && 'lg:grid-cols-[minmax(320px,370px)_minmax(0,1fr)] lg:gap-6',
        )}
      >
        {/* List column: hidden on mobile while viewing a document */}
        <section aria-label="Список анализов" className={cn('min-w-0', isViewing && 'hidden lg:block')}>
          <div className={cn('card p-4 sm:p-5', isViewing && 'lg:sticky lg:top-[84px]')}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-ink sm:text-lg">Мои анализы</h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void loadList(true)}
                  aria-label="Обновить список"
                  title="Обновить"
                  className="icon-btn h-10 w-10 rounded-xl border border-line bg-surface text-muted hover:text-ink"
                >
                  <RefreshCw className={cn('h-4 w-4', listLoading && 'animate-spin')} />
                </button>
                {isViewing && (
                  <button type="button" onClick={() => setUploadOpen(true)} className="btn btn-primary btn-sm min-h-[40px]">
                    <UploadCloud className="h-4 w-4" />
                    Загрузить
                  </button>
                )}
              </div>
            </div>

            {/* Filters */}
            <div className="mt-3 space-y-2.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted/70"
                  aria-hidden="true"
                />
                <label htmlFor="analyses-search" className="sr-only">
                  Поиск по названию анализа
                </label>
                <input
                  id="analyses-search"
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Поиск по названию…"
                  className="input !pl-10 !pr-10"
                />
                {q && (
                  <button
                    type="button"
                    onClick={() => setQ('')}
                    aria-label="Очистить поиск"
                    className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-muted hover:bg-surface2 hover:text-ink"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="analyses-from" className="mb-1 block text-[11px] font-semibold text-muted">
                    Дата с
                  </label>
                  <input
                    id="analyses-from"
                    type="date"
                    value={from}
                    max={to || todayLocal()}
                    onChange={(e) => setFrom(e.target.value)}
                    className="input min-h-[42px] px-3 py-2 text-[13px]"
                  />
                </div>
                <div>
                  <label htmlFor="analyses-to" className="mb-1 block text-[11px] font-semibold text-muted">
                    Дата по
                  </label>
                  <input
                    id="analyses-to"
                    type="date"
                    value={to}
                    min={from || undefined}
                    onChange={(e) => setTo(e.target.value)}
                    className="input min-h-[42px] px-3 py-2 text-[13px]"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-muted">
                <span>
                  {listLoading && items.length === 0
                    ? 'Загружаем…'
                    : `Найдено: ${items.length}${hasFilters ? ' (фильтры)' : ''}`}
                </span>
                {hasFilters && (
                  <button type="button" onClick={resetFilters} className="font-semibold text-forest hover:underline dark:text-mint-200">
                    Сбросить фильтры
                  </button>
                )}
              </div>
            </div>

            {/* List */}
            <div className="mt-3">
              {listLoading && items.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-sm text-muted">
                  <Loader2 className="h-6 w-6 animate-spin text-forest dark:text-mint-200" />
                  Загружаем анализы…
                </div>
              ) : listError && items.length === 0 ? (
                <div className="rounded-2xl border border-line bg-surface2/50 px-4 py-6 text-center text-sm text-muted">
                  <p>{listError}</p>
                  <button type="button" onClick={() => void loadList()} className="btn btn-outline btn-sm mt-3">
                    Повторить
                  </button>
                </div>
              ) : items.length === 0 ? (
                hasFilters ? (
                  <EmptyState
                    icon={Search}
                    title="Ничего не нашлось"
                    description="Попробуйте изменить запрос или расширить диапазон дат."
                    action={
                      <button type="button" onClick={resetFilters} className="btn btn-outline btn-sm">
                        Сбросить фильтры
                      </button>
                    }
                    className="!py-7"
                  />
                ) : (
                  <EmptyState
                    icon={FileText}
                    title="Пока нет загруженных анализов"
                    description="Загрузите PDF с результатами — он сохранится в профиле, и вы сможете открыть его с любого устройства."
                    action={
                      <button type="button" onClick={() => setUploadOpen(true)} className="btn btn-primary btn-sm">
                        <UploadCloud className="h-4 w-4" />
                        Загрузить первый PDF
                      </button>
                    }
                    className="!py-7"
                  />
                )
              ) : (
                <ul className="space-y-2.5">
                  {listError && (
                    <li className="rounded-xl bg-citrus-50 px-3 py-2 text-xs font-medium text-[#7A4E00] dark:bg-citrus-400/10 dark:text-citrus-200">
                      {listError}
                    </li>
                  )}
                  {items.map((item) => {
                    const active = item.id === selectedId;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => setOpenId(item.id)}
                          aria-current={active ? 'true' : undefined}
                          className={cn(
                            'flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint',
                            active
                              ? 'border-forest bg-forest-50/70 shadow-card dark:bg-forest-400/10'
                              : 'border-line/60 bg-surface hover:border-forest/35 hover:bg-surface2/40 hover:shadow-card',
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
                              active
                                ? 'bg-forest text-white'
                                : 'bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200',
                            )}
                          >
                            <FileText className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-[14.5px] font-bold leading-snug text-ink">{item.title}</span>
                            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted">
                              <span className="inline-flex items-center gap-1 font-semibold text-ink/75">
                                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                                {formatDateRu(item.analysisDate, { year: item.analysisDate.slice(0, 4) !== todayLocal().slice(0, 4) })}
                              </span>
                              <span className="text-line">•</span>
                              <span>{formatFileSize(item.size)}</span>
                            </span>
                            <span className="mt-0.5 block truncate text-[11.5px] text-muted/80">{item.originalName}</span>
                            {item.comment && <span className="mt-1 line-clamp-2 block text-[12px] leading-snug text-muted">{item.comment}</span>}
                          </span>
                          <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-muted/60" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </section>

        {/* Viewer column */}
        <div className={cn('min-w-0', !isViewing && 'hidden lg:block')}>
          {isViewing ? (
            <div className="card overflow-hidden">{viewerBody}</div>
          ) : (
            <div className="card flex min-h-[440px] flex-col items-center justify-center p-8 text-center">
              <span className="flex h-20 w-20 items-center justify-center rounded-[28px] bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200">
                <Eye className="h-9 w-9" strokeWidth={1.7} aria-hidden="true" />
              </span>
              <h2 className="mt-5 font-display text-xl font-bold tracking-tight text-ink">Встроенный просмотр PDF</h2>
              <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
                Выберите анализ из списка — документ откроется здесь, рядом со списком. На смартфоне просмотрщик займёт весь экран.
              </p>
              <button type="button" onClick={() => setUploadOpen(true)} className="btn btn-primary mt-5">
                <UploadCloud className="h-4 w-4" />
                Загрузить PDF
              </button>
              <p className="mt-4 max-w-sm text-xs leading-relaxed text-muted">
                Поддерживаются только PDF-файлы до 10 МБ. Приложение не распознаёт текст и не интерпретирует результаты — это оригинал вашего документа.
              </p>
            </div>
          )}
        </div>
      </div>

      {uploadOpen && <UploadAnalysisModal open={uploadOpen} onClose={() => setUploadOpen(false)} onUploaded={handleUploaded} />}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Удалить анализ?"
        description={deleteTarget ? `«${deleteTarget.title}» и PDF-файл будут удалены без возможности восстановления.` : undefined}
        confirmLabel="Удалить"
        cancelLabel="Оставить"
        tone="danger"
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}
