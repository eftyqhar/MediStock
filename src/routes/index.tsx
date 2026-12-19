import { createFileRoute, redirect } from "@tanstack/react-router";

// MediStock has no public pages: the home address opens the dashboard, and the
// sign-in gate sends signed-out visitors to /auth.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MediStock — Pharmacy Management System" },
      {
        name: "description",
        content: "Sign in to MediStock to manage sales, stock, suppliers and customers.",
      },
      { property: "og:title", content: "MediStock — Pharmacy Management System" },
      {
        property: "og:description",
        content: "Sign in to MediStock to manage sales, stock, suppliers and customers.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
});
