import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Input } from '@daybreak/contracts';
import { call } from './ipc';

export function useActivity() {
  return useQuery({
    queryKey: ['activity.snapshot'],
    queryFn: () => call('activity.snapshot', {}),
    refetchInterval: 5000,
    retry: false,
  });
}
export function useActivityAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { jobId: string } | Input<'activity.check'>) =>
      'jobId' in input ? call('activity.retry', input) : call('activity.check', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activity.snapshot'] }),
  });
}
