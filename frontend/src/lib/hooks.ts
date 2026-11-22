import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { MuseumPayload } from "./types";

export function useMuseums() {
  return useQuery({
    queryKey: ["museums"],
    queryFn: async () => (await api.museums.list()).results,
  });
}

export function useMuseum(id: string | undefined) {
  return useQuery({
    queryKey: ["museum", id],
    queryFn: () => api.museums.get(id!),
    enabled: !!id,
  });
}

export function useMuseumOverview(id: string | undefined) {
  return useQuery({
    queryKey: ["museum-overview", id],
    queryFn: () => api.museums.overview(id!),
    enabled: !!id,
  });
}

export function useCreateMuseum() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: MuseumPayload) => api.museums.create(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["museums"] });
    },
  });
}

export function useUpdateMuseum(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: Partial<MuseumPayload>) => api.museums.update(id, payload),
    onSuccess: (museum) => {
      queryClient.setQueryData(["museum", id], museum);
      void queryClient.invalidateQueries({ queryKey: ["museums"] });
      void queryClient.invalidateQueries({ queryKey: ["museum-overview", id] });
    },
  });
}

export function useCollections(museumId: string | undefined) {
  return useQuery({
    queryKey: ["collections", museumId],
    queryFn: async () => (await api.collections.list(museumId!)).results,
    enabled: !!museumId,
  });
}

export function useArtworks(
  museumId: string | undefined,
  filters: { search?: string; collection?: string; status?: string } = {},
) {
  return useQuery({
    queryKey: ["artworks", museumId, filters],
    queryFn: async () => api.artworks.list(museumId!, filters),
    enabled: !!museumId,
  });
}

export function useArtwork(id: string | undefined) {
  return useQuery({
    queryKey: ["artwork", id],
    queryFn: () => api.artworks.get(id!),
    enabled: !!id,
  });
}

export function useArtworkAnalytics(id: string | undefined) {
  return useQuery({
    queryKey: ["artwork-analytics", id],
    queryFn: () => api.artworks.analytics(id!),
    enabled: !!id,
  });
}

export function usePublicBookingInfo(slug: string | undefined) {
  return useQuery({
    queryKey: ["public-booking-info", slug],
    queryFn: () => api.public.bookingInfo(slug!),
    enabled: !!slug,
  });
}

export function useAvailability(slug: string | undefined, date: string) {
  return useQuery({
    queryKey: ["availability", slug, date],
    queryFn: () => api.public.availability(slug!, date),
    enabled: !!slug && !!date,
  });
}

export function usePublicBooking(reference: string | undefined, token: string | null) {
  return useQuery({
    queryKey: ["public-booking", reference, token],
    queryFn: () => api.public.bookingDetail(reference!, token!),
    enabled: !!reference && !!token,
  });
}

export function useAccessPolicy(museumId: string | undefined) {
  return useQuery({
    queryKey: ["access-policy", museumId],
    queryFn: () => api.booking.accessPolicy(museumId!),
    enabled: !!museumId,
  });
}

export function useOpeningHours(museumId: string | undefined) {
  return useQuery({
    queryKey: ["opening-hours", museumId],
    queryFn: async () => (await api.booking.openingHours(museumId!)).results,
    enabled: !!museumId,
  });
}

export function useVisitRequests(museumId: string | undefined) {
  return useQuery({
    queryKey: ["visit-requests", museumId],
    queryFn: async () => (await api.booking.visitRequests(museumId!)).results,
    enabled: !!museumId,
  });
}

export function useActivities(museumId: string | undefined) {
  return useQuery({
    queryKey: ["activities", museumId],
    queryFn: async () => (await api.booking.activities(museumId!)).results,
    enabled: !!museumId,
  });
}

export function useTicketTypes(museumId: string | undefined) {
  return useQuery({
    queryKey: ["ticket-types", museumId],
    queryFn: async () => (await api.booking.ticketTypes(museumId!)).results,
    enabled: !!museumId,
  });
}

export function useTicketCategories(museumId: string | undefined) {
  return useQuery({
    queryKey: ["ticket-categories", museumId],
    queryFn: async () => (await api.booking.ticketCategories(museumId!)).results,
    enabled: !!museumId,
  });
}

export function useBookings(museumId: string | undefined, status = "") {
  return useQuery({
    queryKey: ["bookings", museumId, status],
    queryFn: async () => (await api.booking.bookings(museumId!, status)).results,
    enabled: !!museumId,
  });
}

export function useBookingDashboard(museumId: string | undefined) {
  return useQuery({
    queryKey: ["booking-dashboard", museumId],
    queryFn: () => api.booking.dashboard(museumId!),
    enabled: !!museumId,
  });
}

// ── Équipe & RBAC ─────────────────────────────────────────────────────
export function useMuseumMembers(museumId: string | undefined) {
  return useQuery({
    queryKey: ["museum-members", museumId],
    queryFn: () => api.museums.members(museumId!),
    enabled: !!museumId,
  });
}

export function useMuseumInvitations(museumId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["museum-invitations", museumId],
    queryFn: () => api.museums.invitations(museumId!),
    enabled: !!museumId && enabled,
  });
}

export function useMuseumRoles(museumId: string | undefined) {
  return useQuery({
    queryKey: ["museum-roles", museumId],
    queryFn: () => api.museums.roles(museumId!),
    enabled: !!museumId,
  });
}

export function useInviteMuseumMember(museumId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { email: string; role: string }) =>
      api.museums.invite(museumId!, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["museum-invitations", museumId] });
    },
  });
}

export function useResendMuseumInvitation(museumId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) =>
      api.museums.resendInvitation(museumId!, invitationId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["museum-invitations", museumId] });
    },
  });
}

export function useRevokeMuseumInvitation(museumId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) =>
      api.museums.revokeInvitation(museumId!, invitationId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["museum-invitations", museumId] });
    },
  });
}

export function useUpdateMuseumMember(museumId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: string }) =>
      api.museums.updateMember(museumId!, memberId, role),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["museum-members", museumId] });
      void qc.invalidateQueries({ queryKey: ["museum", museumId] });
    },
  });
}

export function useRemoveMuseumMember(museumId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (memberId: string) => api.museums.removeMember(museumId!, memberId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["museum-members", museumId] });
    },
  });
}

export function useUpdateMuseumRolePermissions(museumId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ role, permissions }: { role: string; permissions: string[] }) =>
      api.museums.updateRolePermissions(museumId!, role, permissions),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["museum-roles", museumId] });
      void qc.invalidateQueries({ queryKey: ["museum-members", museumId] });
      void qc.invalidateQueries({ queryKey: ["museum", museumId] });
    },
  });
}

export function usePublicInvitation(token: string | undefined) {
  return useQuery({
    queryKey: ["public-invitation", token],
    queryFn: () => api.public.invitation(token!),
    enabled: !!token,
    retry: false,
  });
}

export function useAcceptInvitation(token: string | undefined) {
  return useMutation({
    mutationFn: (payload: { password?: string; display_name?: string }) =>
      api.public.acceptInvitation(token!, payload),
  });
}
