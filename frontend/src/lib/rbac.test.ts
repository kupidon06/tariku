import { describe, expect, it } from "vitest";
import { assignableRoles, canManageMember, hasPermission, roleLabel } from "./rbac";
import type { MuseumMember, MuseumRole } from "./types";

function member(role: MuseumRole, overrides: Partial<MuseumMember> = {}): MuseumMember {
  return {
    id: "member-1",
    user: "user-1",
    user_name: "Test",
    email: "test@example.com",
    role,
    role_label: roleLabel(role),
    permissions: [],
    is_owner: false,
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("RBAC TARIKU", () => {
  it("limite les rôles attribuables selon la hiérarchie", () => {
    expect(assignableRoles("OWNER")).toEqual([
      "ADMIN",
      "EDITOR",
      "CURATOR",
      "TICKETING",
      "VIEWER",
    ]);
    expect(assignableRoles("ADMIN")).toEqual(["EDITOR", "CURATOR", "TICKETING", "VIEWER"]);
    expect(assignableRoles("EDITOR")).toEqual([]);
    expect(assignableRoles("VIEWER")).toEqual([]);
  });

  it("protège le propriétaire et les administrateurs", () => {
    const editor = member("EDITOR");
    const admin = member("ADMIN", { id: "member-admin", user: "user-admin" });
    const owner = member("OWNER", { id: "member-owner", user: "user-owner", is_owner: true });

    expect(
      canManageMember({
        member: editor,
        currentUserId: "owner-user",
        currentRole: "OWNER",
        canManageRoles: true,
      }),
    ).toBe(true);

    expect(
      canManageMember({
        member: editor,
        currentUserId: "owner-user",
        currentRole: "ADMIN",
        canManageRoles: true,
      }),
    ).toBe(true);

    expect(
      canManageMember({
        member: admin,
        currentUserId: "owner-user",
        currentRole: "ADMIN",
        canManageRoles: true,
      }),
    ).toBe(false);

    expect(
      canManageMember({
        member: owner,
        currentUserId: "owner-user",
        currentRole: "OWNER",
        canManageRoles: true,
      }),
    ).toBe(false);

    expect(
      canManageMember({
        member: editor,
        currentUserId: "user-1",
        currentRole: "OWNER",
        canManageRoles: true,
      }),
    ).toBe(false);

    expect(
      canManageMember({
        member: editor,
        currentUserId: "owner-user",
        currentRole: "EDITOR",
        canManageRoles: false,
      }),
    ).toBe(false);
  });

  it("centralise les libellés et les vérifications de permission", () => {
    expect(roleLabel("CURATOR")).toBe("Conservateur");
    expect(roleLabel("UNKNOWN")).toBe("UNKNOWN");
    expect(hasPermission(["members.invite"], "members.invite")).toBe(true);
    expect(hasPermission(["members.view"], "members.invite")).toBe(false);
    expect(hasPermission(undefined, "museum.view")).toBe(false);
  });
});
