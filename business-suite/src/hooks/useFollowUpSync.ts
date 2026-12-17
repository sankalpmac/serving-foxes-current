import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { connectFollowUpCache } from '@/lib/follow-up-sync';

export function useFollowUpSync() {
  const client = useQueryClient();
  useEffect(() => connectFollowUpCache(client), [client]);
}