import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, ApiError } from './client';
import type { components } from './schema';

export type HouseholdInvite = components['schemas']['HouseholdInvite'];
export type InvitePreview = components['schemas']['Invite'];

const invitesKey = ['invites'] as const;

/** Invites not used and not expired yet, newest first (the invite sheet's "Pendientes"). */
export function useInvites(enabled: boolean) {
  return useQuery({
    queryKey: [...invitesKey, 'pending'],
    queryFn: async (): Promise<HouseholdInvite[]> => {
      const { data, response } = await api.GET('/api/household/invites');
      if (!data) throw new ApiError(response.status);
      return data;
    },
    enabled,
  });
}

/** The link the invite sheet shows: the same one until it's copied or shared, then a new one. */
export function useCurrentInvite(enabled: boolean) {
  return useQuery({
    queryKey: [...invitesKey, 'current'],
    queryFn: async (): Promise<HouseholdInvite> => {
      const { data, response } = await api.POST('/api/household/invites', { body: {} });
      if (!data) throw new ApiError(response.status);
      return data;
    },
    enabled,
    staleTime: Infinity,
  });
}

/** It was copied or shared: it moves to "Pendientes", and the sheet gets a new link next time. */
export function useMarkShared() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { response } = await api.POST('/api/household/invites/{id}/shared', { params: { path: { id } } });
      if (!response.ok) throw new ApiError(response.status);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...invitesKey, 'pending'] }),
  });
}

export function useEmailInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (email: string) => {
      const { data, response } = await api.POST('/api/household/invites', { body: { email } });
      if (!data) throw new ApiError(response.status);
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...invitesKey, 'pending'] }),
  });
}

export function useCancelInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { response } = await api.DELETE('/api/household/invites/{id}', { params: { path: { id } } });
      if (!response.ok) throw new ApiError(response.status);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: invitesKey }),
  });
}

/** An invite link opened by the person invited. A 404 means it no longer works. */
export function useInvitePreview(code: string, signedIn: boolean) {
  return useQuery({
    queryKey: ['invite', code, signedIn],
    queryFn: async (): Promise<InvitePreview> => {
      const { data, response } = await api.GET('/api/invites/{code}', { params: { path: { code } } });
      if (!data) throw new ApiError(response.status);
      return data;
    },
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });
}

/** Joins the household; everything on screen belongs to the new one now. */
export function useAcceptInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) => {
      const { response } = await api.POST('/api/invites/{code}/accept', { params: { path: { code } } });
      if (!response.ok) throw new ApiError(response.status);
    },
    // Not awaited: the screen moves on while everything reloads.
    onSuccess: () => void queryClient.resetQueries(),
  });
}
