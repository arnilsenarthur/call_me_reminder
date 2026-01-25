"use client";

/* Register route: renders the shared AuthScreen in registration mode. */
import { AuthScreen } from "@/app/ui";

export default function RegisterPage() {
  return <AuthScreen initialMode="register" initialEmail="" initialPassword="" />;
}
