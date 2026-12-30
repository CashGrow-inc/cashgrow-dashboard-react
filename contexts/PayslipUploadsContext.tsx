import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { PayslipsData, useAuth } from '../AuthContext';
import { PAYSLIPS_KEY, payslipErrorMessage } from '../hooks/payslipQueries';

export interface PayslipUpload {
  key: number;
  file: File;
  status: 'waiting' | 'uploading' | 'done' | 'failed';
  /** 0-100, bytes sent so far. */
  progress: number;
  error?: string;
  /** False when the file itself is the problem, so sending it again can't help. */
  canRetry?: boolean;
}

interface PayslipUploadsContextType {
  /** The current batch. Finished files drop out once the whole queue is done; failed ones stay until dismissed. */
  uploads: PayslipUpload[];
  isUploading: boolean;
  /** Payslips uploaded since the sheet was last closed. */
  newIds: string[];
  addFiles: (files: File[]) => void;
  retry: (keys: number[]) => void;
  dismiss: (key: number) => void;
  clearNew: () => void;
}

const PayslipUploadsContext = createContext<PayslipUploadsContextType | null>(null);

// Mirrors the backend's checks (routes/payslips.py) only to fail fast without
// uploading 10 MB first; the server is what enforces them.
const MAX_PAYSLIP_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_PAYSLIP_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
// 409 is a payslip that's already uploaded.
const BAD_FILE_STATUSES = [400, 409, 413, 415];
// 403: too many payslips stored. 429: too many this hour. Neither is about the
// file, so everything still waiting would be refused too.
const LIMIT_STATUSES = [403, 429];

const localProblem = (file: File): string | null => {
  if (file.size === 0) return 'This file is empty';
  if (file.size > MAX_PAYSLIP_BYTES) return 'Payslip must be 10 MB or smaller';
  // Some systems report no type at all; let the server judge those.
  if (file.type && !ACCEPTED_PAYSLIP_TYPES.includes(file.type)) return 'Payslip must be a PDF, JPEG or PNG';
  return null;
};

/**
 * Queue of payslip uploads. The endpoint takes one file per request, so files
 * go up one at a time, and one bad file doesn't stop the rest.
 *
 * It lives in a provider rather than in the sheet because App.tsx unmounts the
 * header on the Accounts and Settings screens, which would drop the queue's
 * progress and hide any failures.
 */
export const PayslipUploadsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, uploadPayslip } = useAuth();
  const queryClient = useQueryClient();
  const [uploads, setUploads] = useState<PayslipUpload[]>([]);
  const [newIds, setNewIds] = useState<string[]>([]);

  // The upload loop outlives renders, so it reads the queue from a ref.
  const uploadsRef = useRef<PayslipUpload[]>([]);
  const uploadPayslipRef = useRef(uploadPayslip);
  uploadPayslipRef.current = uploadPayslip;
  const isRunningRef = useRef(false);
  const sessionRef = useRef(0);
  const nextKeyRef = useRef(0);

  const update = useCallback((change: (uploads: PayslipUpload[]) => PayslipUpload[]) => {
    uploadsRef.current = change(uploadsRef.current);
    setUploads(uploadsRef.current);
  }, []);

  const patch = useCallback(
    (key: number, fields: Partial<PayslipUpload>) =>
      update((all) => all.map((u) => (u.key === key ? { ...u, ...fields } : u))),
    [update]
  );

  // Signing out drops the queue, so nothing carries over to the next user.
  useEffect(
    () => () => {
      sessionRef.current += 1;
      isRunningRef.current = false;
      update(() => []);
      setNewIds([]);
    },
    [token, update]
  );

  const run = useCallback(async () => {
    if (isRunningRef.current) return;
    isRunningRef.current = true;
    const session = sessionRef.current;
    const isCurrent = () => session === sessionRef.current;

    let next: PayslipUpload | undefined;
    while ((next = uploadsRef.current.find((u) => u.status === 'waiting'))) {
      const { key, file } = next;
      patch(key, { status: 'uploading', progress: 0 });
      try {
        const payslip = await uploadPayslipRef.current(file, (progress) => {
          if (isCurrent()) patch(key, { progress });
        });
        if (!isCurrent()) return;
        patch(key, { status: 'done', progress: 100 });
        setNewIds((ids) => [...ids, payslip.id]);
        // Show it at the top right away; the refetch then confirms the list.
        queryClient.setQueryData<PayslipsData>(PAYSLIPS_KEY, (old) =>
          old && { payslips: [payslip, ...old.payslips.filter((p) => p.id !== payslip.id)] }
        );
        queryClient.invalidateQueries({ queryKey: PAYSLIPS_KEY });
      } catch (e: any) {
        const error = await payslipErrorMessage(e, "Couldn't upload. Please try again.");
        if (!isCurrent()) return;
        const status = e?.response?.status;
        patch(key, { status: 'failed', error, canRetry: !BAD_FILE_STATUSES.includes(status) });
        if (LIMIT_STATUSES.includes(status)) {
          update((all) => all.map((u) => (u.status === 'waiting' ? { ...u, status: 'failed', error, canRetry: true } : u)));
        }
      }
    }

    update((all) => all.filter((u) => u.status !== 'done'));
    isRunningRef.current = false;
  }, [patch, update, queryClient]);

  const addFiles = useCallback((files: File[]) => {
    const added = files.map((file): PayslipUpload => {
      const error = localProblem(file);
      const key = nextKeyRef.current++;
      return error
        ? { key, file, status: 'failed', progress: 0, error, canRetry: false }
        : { key, file, status: 'waiting', progress: 0 };
    });
    update((all) => [...all, ...added]);
    run();
  }, [update, run]);

  const retry = useCallback((keys: number[]) => {
    update((all) => all.map((u) => (keys.includes(u.key) ? { ...u, status: 'waiting', progress: 0, error: undefined } : u)));
    run();
  }, [update, run]);

  const dismiss = useCallback((key: number) => update((all) => all.filter((u) => u.key !== key)), [update]);
  const clearNew = useCallback(() => setNewIds([]), []);

  const isUploading = uploads.some((u) => u.status === 'waiting' || u.status === 'uploading');

  // Closing the page would silently lose the files still waiting.
  useEffect(() => {
    if (!isUploading) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isUploading]);

  const value = useMemo(
    () => ({ uploads, isUploading, newIds, addFiles, retry, dismiss, clearNew }),
    [uploads, isUploading, newIds, addFiles, retry, dismiss, clearNew]
  );
  return <PayslipUploadsContext.Provider value={value}>{children}</PayslipUploadsContext.Provider>;
};

export const usePayslipUploads = (): PayslipUploadsContextType => {
  const context = useContext(PayslipUploadsContext);
  if (!context) throw new Error('usePayslipUploads must be used within a PayslipUploadsProvider');
  return context;
};
