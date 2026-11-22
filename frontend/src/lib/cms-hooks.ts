import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { CMSPagePayload } from "./cms-types";

export function useCmsSites() {
  return useQuery({
    queryKey: ["cms-sites"],
    queryFn: async () => (await api.cms.sites()).results,
  });
}

export function useCmsSiteForMuseum(museumId: string | undefined) {
  const query = useCmsSites();
  return {
    ...query,
    data: query.data?.find((site) => site.museum === museumId) ?? null,
  };
}

export function useCmsDashboard(siteId: string | undefined) {
  return useQuery({
    queryKey: ["cms-dashboard", siteId],
    queryFn: () => api.cms.dashboard(siteId!),
    enabled: !!siteId,
  });
}

export function useCmsPages(
  siteId: string | undefined,
  filters: { search?: string; status?: string } = {},
) {
  return useQuery({
    queryKey: ["cms-pages", siteId, filters],
    queryFn: () => api.cms.pages(siteId!, filters),
    enabled: !!siteId,
  });
}

function useCmsMutationInvalidate(siteId: string) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ["cms-pages", siteId] });
    void queryClient.invalidateQueries({ queryKey: ["cms-dashboard", siteId] });
    void queryClient.invalidateQueries({ queryKey: ["cms-sites"] });
  };
}

export function useCreateCmsPage(siteId: string) {
  const invalidate = useCmsMutationInvalidate(siteId);
  return useMutation({
    mutationFn: (payload: CMSPagePayload) => api.cms.createPage(siteId, payload),
    onSuccess: invalidate,
  });
}

export function useUpdateCmsPage(siteId: string, pageId: string) {
  const invalidate = useCmsMutationInvalidate(siteId);
  return useMutation({
    mutationFn: (payload: Partial<CMSPagePayload>) =>
      api.cms.updatePage(pageId, payload),
    onSuccess: invalidate,
  });
}

export function useDeleteCmsPage(siteId: string) {
  const invalidate = useCmsMutationInvalidate(siteId);
  return useMutation({
    mutationFn: (pageId: string) => api.cms.deletePage(pageId),
    onSuccess: invalidate,
  });
}

export function useDuplicateCmsPage(siteId: string) {
  const invalidate = useCmsMutationInvalidate(siteId);
  return useMutation({
    mutationFn: (pageId: string) => api.cms.duplicatePage(pageId),
    onSuccess: invalidate,
  });
}

export function usePublishCmsPage(siteId: string) {
  const invalidate = useCmsMutationInvalidate(siteId);
  return useMutation({
    mutationFn: (pageId: string) => api.cms.publishPage(pageId),
    onSuccess: invalidate,
  });
}

export function useUnpublishCmsPage(siteId: string) {
  const invalidate = useCmsMutationInvalidate(siteId);
  return useMutation({
    mutationFn: (pageId: string) => api.cms.unpublishPage(pageId),
    onSuccess: invalidate,
  });
}
