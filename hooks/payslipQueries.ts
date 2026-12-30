import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PayslipsData, useAuth } from '../AuthContext';

/**
 * Payslips are documents, not figures, so they sit outside FINANCE_KEY: a
 * recategorization shouldn't refetch them, and an upload shouldn't refetch
 * every balance. Uploads are in contexts/PayslipUploadsContext.tsx.
 */
export const PAYSLIPS_KEY = ['payslips'];

/** The backend's `detail` text when there is one, otherwise `fallback`. */
export const payslipErrorMessage = async (error: any, fallback: string): Promise<string> => {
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

export function usePayslipsQuery(enabled: boolean) {
  const { token, fetchPayslips } = useAuth();
  return useQuery({ queryKey: PAYSLIPS_KEY, queryFn: fetchPayslips, enabled: !!token && enabled });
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
