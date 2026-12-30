import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Payslip, useAuth } from '../AuthContext';
import { ACCEPTED_PAYSLIP_TYPES, usePayslipUploads } from '../contexts/PayslipUploadsContext';
import { payslipErrorMessage, useDeletePayslip, usePayslipsQuery } from '../hooks/payslipQueries';
import { TrashIcon, UploadIcon } from './Icons';

interface PayslipsSheetProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** The hidden file input, so the menu's Upload button can open the picker directly. */
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

const TYPE_BADGES: Record<string, { label: string; tone: string }> = {
  'application/pdf': { label: 'PDF', tone: 'bg-red-50 text-red-600' },
  'image/jpeg': { label: 'JPG', tone: 'bg-blue-50 text-blue-600' },
  'image/png': { label: 'PNG', tone: 'bg-blue-50 text-blue-600' },
};

const formatSize = (bytes: number): string =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

/**
 * Payslip upload and the list of what's already uploaded, on the same bottom
 * sheet shell as MonthPickerSheet.
 *
 * Header keeps this mounted while closed: the file input has to outlive the
 * menu that triggers it. The uploads themselves live in PayslipUploadsContext.
 */
const PayslipsSheet: React.FC<PayslipsSheetProps> = ({ isOpen, onOpen, onClose, fileInputRef }) => {
  const { fetchPayslipFile } = useAuth();
  const { data, isLoading, isError, refetch } = usePayslipsQuery(isOpen);
  const { uploads, isUploading, newIds, addFiles, retry, dismiss, clearNew } = usePayslipUploads();
  const remove = useDeletePayslip();
  const panelRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const payslips = data?.payslips ?? [];
  const failed = uploads.filter((u) => u.status === 'failed');
  const retryable = failed.filter((u) => u.canRetry);
  // Failed files are listed on their own, so the progress covers the rest.
  const batch = uploads.filter((u) => u.status !== 'failed');
  const doneCount = batch.filter((u) => u.status === 'done').length;
  const current = batch.find((u) => u.status === 'uploading');
  const batchPercent = batch.length ? batch.reduce((sum, u) => sum + u.progress, 0) / batch.length : 0;

  const close = useCallback(() => {
    setError(null);
    setConfirmingId(null);
    clearNew();
    setIsDragging(false);
    onClose();
  }, [onClose, clearNew]);

  useEffect(() => {
    if (!isOpen) return;
    panelRef.current?.focus();
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Back out of the delete question first, then the sheet.
      if (confirmingId) setConfirmingId(null);
      else close();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, confirmingId, close]);

  const uploadFiles = (files: File[]) => {
    if (files.length === 0) return;
    setError(null);
    onOpen();
    addFiles(files);
  };

  const handleFilesChosen = (event: React.ChangeEvent<HTMLInputElement>) => {
    // Copy first: clearing the input empties its live FileList.
    const files = Array.from(event.target.files ?? []);
    event.target.value = ''; // so choosing the same files again still fires onChange
    uploadFiles(files);
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setIsDragging(false);
    uploadFiles(Array.from(event.dataTransfer.files));
  };

  const handleView = async (payslip: Payslip) => {
    setError(null);
    // Open the tab before awaiting: mobile browsers block window.open calls
    // that don't happen directly in the tap.
    const tab = window.open('', '_blank');
    if (tab) {
      tab.document.title = payslip.original_filename;
      tab.document.body.textContent = 'Opening payslip…';
      tab.document.body.style.cssText = 'font:16px system-ui,sans-serif;color:#64748b;padding:24px';
    }
    setOpeningId(payslip.id);
    try {
      const url = URL.createObjectURL(await fetchPayslipFile(payslip.id));
      if (tab) {
        tab.location.href = url;
      } else {
        // Tab blocked anyway: download, rather than navigate away from the app.
        const link = document.createElement('a');
        link.href = url;
        link.download = payslip.original_filename;
        link.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      tab?.close();
      setError(await payslipErrorMessage(e, "Couldn't open the payslip. Please try again."));
    } finally {
      setOpeningId(null);
    }
  };

  const handleDelete = async (payslip: Payslip) => {
    setError(null);
    try {
      await remove.mutateAsync(payslip.id);
    } catch (e) {
      setError(await payslipErrorMessage(e, "Couldn't delete the payslip. Please try again."));
    } finally {
      setConfirmingId(null);
    }
  };

  const fileInput = (
    <input
      ref={fileInputRef}
      type="file"
      multiple
      accept={ACCEPTED_PAYSLIP_TYPES.join(',')}
      onChange={handleFilesChosen}
      className="hidden"
      aria-label="Payslip files"
    />
  );

  if (!isOpen) return fileInput;

  return (
    <>
      {fileInput}
      <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
        <style>{`
          @keyframes slideUp {
            from { opacity: 0; transform: translateY(100%); }
            to { opacity: 1; transform: translateY(0); }
          }
          @keyframes scaleIn {
            from { opacity: 0; transform: scale(0.95); }
            to { opacity: 1; transform: scale(1); }
          }
          @media (min-width: 640px) {
            .payslips-sheet { animation: scaleIn 0.2s ease-out; }
          }
          @media (max-width: 639px) {
            .payslips-sheet { animation: slideUp 0.3s ease-out; }
          }
        `}</style>

        <div className="absolute inset-0" onClick={close} />

        <div
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="payslips-sheet-title"
          className="payslips-sheet relative bg-white rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-md max-h-[90vh] flex flex-col focus:outline-none"
        >
          {/* Grab handle (mobile) */}
          <div className="sm:hidden flex justify-center pt-2">
            <div className="w-10 h-1 rounded-full bg-slate-200" />
          </div>

          <div className="px-4 pt-3 pb-3 sm:pt-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 id="payslips-sheet-title" className="text-lg font-bold text-slate-900">Payslips</h2>
              <p className="text-sm text-slate-500">Upload and review your payslips</p>
            </div>
            <button
              onClick={close}
              className="p-2 hover:bg-slate-100 rounded-full transition-colors"
              aria-label="Close"
            >
              <svg className="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`w-full flex items-center gap-3 rounded-xl border border-dashed px-4 py-4 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  isDragging ? 'border-blue-500 bg-blue-50' : 'border-slate-300 hover:border-blue-400 hover:bg-blue-50/50'
                }`}
              >
                <span className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center flex-shrink-0">
                  <UploadIcon className="w-5 h-5" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-slate-900">
                    {isUploading ? 'Add more payslips' : 'Upload payslips'}
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5">PDF, JPEG or PNG, up to 10 MB each</span>
                </span>
              </button>

              {isUploading && (
                <div className="rounded-xl bg-slate-50 px-4 py-3">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium text-slate-800" role="status">
                      Uploading {Math.min(doneCount + 1, batch.length)} of {batch.length}
                    </span>
                    <span className="text-slate-500 whitespace-nowrap tabular-nums">
                      {current && current.progress >= 100 ? 'Saving…' : `${Math.round(batchPercent)}%`}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-[width] duration-200"
                      style={{ width: `${batchPercent}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-500 truncate">{current?.file.name}</p>
                </div>
              )}

              {failed.length > 0 && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-red-700">
                      {failed.length === 1 ? "1 file wasn't uploaded" : `${failed.length} files weren't uploaded`}
                    </p>
                    {retryable.length > 1 && (
                      <button
                        onClick={() => retry(retryable.map((u) => u.key))}
                        className="text-sm font-semibold text-red-700 hover:text-red-800 whitespace-nowrap"
                      >
                        Retry all
                      </button>
                    )}
                  </div>
                  <ul className="mt-1 divide-y divide-red-100">
                    {failed.map((u) => (
                      <li key={u.key} className="flex items-center gap-2 py-2">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-slate-900 truncate">{u.file.name}</p>
                          <p className="text-xs text-red-700">{u.error}</p>
                        </div>
                        {u.canRetry && (
                          <button
                            onClick={() => retry([u.key])}
                            aria-label={`Retry ${u.file.name}`}
                            className="px-2 py-1.5 text-sm font-semibold text-blue-600 hover:text-blue-700"
                          >
                            Retry
                          </button>
                        )}
                        <button
                          onClick={() => dismiss(u.key)}
                          aria-label={`Dismiss ${u.file.name}`}
                          className="p-2 -mr-2 rounded-lg text-slate-400 hover:text-slate-600"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {error && (
                <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3">
                  {error}
                </div>
              )}
            </div>

            <section>
              <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2 px-1">
                Uploaded{payslips.length > 0 && ` (${payslips.length})`}
              </h3>

              {isLoading ? (
                <div className="space-y-2" role="status" aria-label="Loading payslips">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-16 rounded-xl bg-slate-100 animate-pulse" />
                  ))}
                </div>
              ) : isError && !data ? (
                <div className="py-6 text-center">
                  <p className="text-sm text-slate-500">Couldn't load your payslips.</p>
                  <button
                    onClick={() => refetch()}
                    className="mt-2 text-sm font-semibold text-blue-600 hover:text-blue-700"
                  >
                    Try again
                  </button>
                </div>
              ) : payslips.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">Payslips you upload will be listed here.</p>
              ) : (
                <ul className="space-y-2">
                  {payslips.map((payslip) => {
                    const badge = TYPE_BADGES[payslip.content_type] ?? { label: 'FILE', tone: 'bg-slate-200 text-slate-600' };

                    if (payslip.id === confirmingId) {
                      return (
                        <li key={payslip.id} className="rounded-xl bg-red-50 px-4 py-3">
                          <p className="text-sm text-slate-800 break-words">
                            Delete <span className="font-semibold">{payslip.original_filename}</span>? This can't be undone.
                          </p>
                          <div className="mt-3 flex gap-2">
                            <button
                              autoFocus
                              onClick={() => setConfirmingId(null)}
                              disabled={remove.isPending}
                              className="flex-1 py-2.5 rounded-xl text-sm font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50"
                            >
                              Cancel
                            </button>
                            <button
                              onClick={() => handleDelete(payslip)}
                              disabled={remove.isPending}
                              className="flex-1 py-2.5 rounded-xl text-sm font-medium bg-red-600 text-white hover:bg-red-700 transition-colors disabled:opacity-50"
                            >
                              {remove.isPending ? 'Deleting…' : 'Delete'}
                            </button>
                          </div>
                        </li>
                      );
                    }

                    return (
                      <li key={payslip.id} className="flex items-center rounded-xl bg-slate-50 hover:bg-slate-100 transition-colors">
                        <button
                          onClick={() => handleView(payslip)}
                          disabled={openingId !== null}
                          aria-label={`View ${payslip.original_filename}`}
                          className="flex-1 min-w-0 flex items-center gap-3 pl-3 py-3 text-left rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        >
                          <span className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 text-[11px] font-bold ${badge.tone}`}>
                            {badge.label}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-medium text-slate-900 truncate">{payslip.original_filename}</span>
                            <span className="block text-xs text-slate-500 mt-0.5">
                              {openingId === payslip.id ? (
                                'Opening…'
                              ) : (
                                <>
                                  {newIds.includes(payslip.id) && <span className="font-semibold text-emerald-600">Just uploaded · </span>}
                                  {formatDate(payslip.uploaded_at)} · {formatSize(payslip.size_bytes)}
                                </>
                              )}
                            </span>
                          </span>
                        </button>
                        <button
                          onClick={() => { setError(null); setConfirmingId(payslip.id); }}
                          disabled={remove.isPending}
                          aria-label={`Delete ${payslip.original_filename}`}
                          className="p-3 mx-1 rounded-lg text-slate-400 hover:text-red-600 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                        >
                          <TrashIcon className="w-5 h-5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>
    </>
  );
};

export default PayslipsSheet;
