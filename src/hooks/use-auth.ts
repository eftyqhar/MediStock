import { getRouteApi } from "@tanstack/react-router";

const authRoute = getRouteApi("/_authenticated");

/** The signed-in staff member and their role, resolved by the sign-in gate. */
export function useAuth() {
  const { user, role } = authRoute.useRouteContext();
  return { user, role };
}
