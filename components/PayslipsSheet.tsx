import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Payslip, useAuth } from '../AuthContext';
import { useDeletePayslip, usePayslipsQuery, useUploadPayslip } from '../hooks/payslipQueries';
import { TrashIcon, UploadIcon } from './Icons';

interface PayslipsSheetProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** The hidden file input, so the menu's Upload button can open the picker directly. */
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

// Mirrors the backend's checks (routes/payslips.py) only to fail fast without
// uploading 10 MB first; the server is what enforces them.
const MAX_PAYSLIP_BYTES = 10 * 1024 * 1024;
const ACCEPTED_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

const TYPE_BADGES: Record<string, { label: string; tone: string }> = {
  'application/pdf': { label: 'PDF', tone: 'bg-red-50 text-red-600' },
  'image/jpeg': { label: 'JPG', tone: 'bg-blue-50 text-blue-600' },
  'image/png': { label: 'PNG', tone: 'bg-blue-50 text-blue-600' },
};

const formatSize = (bytes: number): string =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

const localProblem = (file: File): string | null => {
  if (file.size === 0) return 'This file is empty';
  if (file.size > MAX_PAYSLIP_BYTES) return 'Payslip must be 10 MB or smaller';
  // Some systems report no type at all; let the server judge those.
  if (file.type && !ACCEPTED_TYPES.includes(file.type)) return 'Payslip must be a PDF, JPEG or PNG';
  return null;
};

/** The backend's `detail` text when there is one, otherwise `fallback`. */
const errorMessage = async (error: any, fallback: string): Promise<string> => {
  if (error?.code === 'ERR_NETWORK') return "Can't reach CashGrow. Check your connection and try again.";
  let data = error?.response?.data;
  // With responseType 'blob' the JSON error body arrives as a Blob too.
  if (data instanceof Blob) {
    try {
      data = JSON.parse(await data.text());
    } catch {
      return fallback;
    }
  }
  return typeof data?.detail === 'string' ? data.detail : fallback;
};

/**
 * Payslip upload and the list of what's already uploaded, on the same bottom
 * sheet shell as MonthPickerSheet.
 *
 * Header keeps this mounted while closed: the file input has to outlive the
 * menu that triggers it, and an upload carries on if the sheet is dismissed.
 */
const PayslipsSheet: React.FC<PayslipsSheetProps> = ({ isOpen, onOpen, onClose, fileInputRef }) => {
  const { fetchPayslipFile } = useAuth();
  const { data, isLoading, isError, refetch } = usePayslipsQuery(isOpen);
  const upload = useUploadPayslip();
  const remove = useDeletePayslip();
  const panelRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [newId, setNewId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const payslips = data?.payslips ?? [];

  const close = useCallback(() => {
    setError(null);
    setConfirmingId(null);
    setNewId(null);
    setIsDragging(false);
    onClose();
  }, [onClose]);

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

  const uploadFile = async (file: File) => {
    onOpen();
    setNewId(null);
    if (upload.isPending) {
      setError('Wait for the current upload to finish, then add the next one.');
      return;
    }
    const problem = localProblem(file);
    setError(problem);
    if (problem) return;
    try {
      const payslip = await upload.mutateAsync(file);
      setNewId(payslip.id);
    } catch (e) {
      setError(await errorMessage(e, "Couldn't upload the payslip. Please try again."));
    }
  };

  const handleFileChosen = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // so choosing the same file again still fires onChange
    if (file) uploadFile(file);
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) uploadFile(file);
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
      setError(await errorMessage(e, "Couldn't open the payslip. Please try again."));
    } finally {
      setOpeningId(null);
    }
  };

  const handleDelete = async (payslip: Payslip) => {
    setError(null);
    try {
      await remove.mutateAsync(payslip.id);
    } catch (e) {
      setError(await errorMessage(e, "Couldn't delete the payslip. Please try again."));
    } finally {
      setConfirmingId(null);
    }
  };

  const fileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept={ACCEPTED_TYPES.join(',')}
      onChange={handleFileChosen}
      className="hidden"
      aria-label="Payslip file"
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
              {upload.isPending ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-5" role="status">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium text-slate-800 truncate">{upload.variables?.name}</span>
                    <span className="text-slate-500 whitespace-nowrap tabular-nums">
                      {upload.progress < 100 ? `${upload.progress}%` : 'Saving…'}
                    </span>
                  </div>
                  <div className="mt-3 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-[width] duration-200"
                      style={{ width: `${upload.progress}%` }}
                    />
                  </div>
                </div>
              ) : (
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
                    <span className="block text-sm font-semibold text-slate-900">Upload a payslip</span>
                    <span className="block text-xs text-slate-500 mt-0.5">PDF, JPEG or PNG, up to 10 MB</span>
                  </span>
                </button>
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
                                  {payslip.id === newId && <span className="font-semibold text-emerald-600">Just uploaded · </span>}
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
