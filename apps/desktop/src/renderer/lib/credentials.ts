import { useQuery } from '@tanstack/react-query';
import { call } from './ipc';

export const useCredentials = () =>
  useQuery({ queryKey: ['credentials.list'], queryFn: () => call('credentials.list', {}) });
