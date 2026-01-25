"use client";

/* Login route: renders the shared AuthScreen in sign-in mode. */
import { AuthScreen } from "@/app/ui";

export default function LoginPage() {
  return <AuthScreen initialMode="signin" initialEmail="admin@admin.com" initialPassword="admin" />;
}
