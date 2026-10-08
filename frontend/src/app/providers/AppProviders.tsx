import type { ReactNode } from "react";
import { AuthProvider } from "../../features/auth/AuthContext";
import { I18nextProvider } from "react-i18next";
import { i18n } from "../../i18n";

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <AuthProvider>{children}</AuthProvider>
    </I18nextProvider>
  );
}
