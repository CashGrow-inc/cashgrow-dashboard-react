import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { PayslipsData, useAuth } from '../AuthContext';

/**
 * Payslips are documents, not figures, so they sit outside FINANCE_KEY: a
 * recategorization shouldn't refetch them, and an upload shouldn't refetch
 * every balance.
 */
const PAYSLIPS_KEY = ['payslips'];

export function usePayslipsQuery(enabled: boolean) {
  const { token, fetchPayslips } = useAuth();
  return useQuery({ queryKey: PAYSLIPS_KEY, queryFn: fetchPayslips, enabled: !!token && enabled });
}

/** Upload mutation plus `progress` (0-100) for the bytes sent so far. */
export function useUploadPayslip() {
  const { uploadPayslip } = useAuth();
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState(0);
  const mutation = useMutation({
    mutationFn: (file: File) => uploadPayslip(file, setProgress),
    onMutate: () => setProgress(0),
    onSuccess: (payslip) => {
      // Show it at the top right away; the refetch then confirms the list.
      queryClient.setQueryData<PayslipsData>(PAYSLIPS_KEY, (old) =>
        old && { payslips: [payslip, ...old.payslips.filter((p) => p.id !== payslip.id)] }
      );
      queryClient.invalidateQueries({ queryKey: PAYSLIPS_KEY });
    },
  });
  return { ...mutation, progress };
}

export function useDeletePayslip() {
  const { deletePayslip } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deletePayslip,
    onSuccess: (_result, id) => {
      queryClient.setQueryData<PayslipsData>(PAYSLIPS_KEY, (old) =>
        old && { payslips: old.payslips.filter((p) => p.id !== id) }
      );
    },
    // Also on failure: a 404 means it was already deleted somewhere else.
    onSettled: () => queryClient.invalidateQueries({ queryKey: PAYSLIPS_KEY }),
  });
}
