import type { MuseumMember, MuseumRole } from "./types";

export const ROLE_LABELS: Record<string, string> = {
  OWNER: "Propriétaire",
  ADMIN: "Administrateur",
  EDITOR: "Éditeur de contenu",
  CURATOR: "Conservateur",
  TICKETING: "Responsable billetterie",
  VIEWER: "Lecteur",
};

export function roleLabel(role: string | null | undefined): string {
  return ROLE_LABELS[role ?? ""] ?? role ?? "";
}

export function hasPermission(permissions: string[] | undefined, code: string): boolean {
  return Boolean(permissions?.includes(code));
}

export function assignableRoles(callerRole: MuseumRole | undefined): MuseumRole[] {
  if (callerRole === "OWNER") {
    return ["ADMIN", "EDITOR", "CURATOR", "TICKETING", "VIEWER"];
  }
  if (callerRole === "ADMIN") {
    return ["EDITOR", "CURATOR", "TICKETING", "VIEWER"];
  }
  return [];
}

export function canManageMember({
  member,
  currentUserId,
  currentRole,
  canManageRoles,
}: {
  member: MuseumMember;
  currentUserId: string | undefined;
  currentRole: MuseumRole | undefined;
  canManageRoles: boolean;
}): boolean {
  if (member.is_owner) return false;
  if (currentUserId && member.user === currentUserId) return false;
  if (!canManageRoles) return false;
  if (currentRole === "OWNER") return true;
  if (currentRole === "ADMIN") {
    return ["EDITOR", "CURATOR", "TICKETING", "VIEWER"].includes(member.role);
  }
  return false;
}
