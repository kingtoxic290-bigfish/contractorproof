import { Outlet } from "react-router-dom";
import { BrandLogoHorizontal } from "../brand";
import { Building, ShieldCheck, HardHat } from "lucide-react";
import { useTranslation } from "react-i18next";

export function LoginLayout() {
  const { t } = useTranslation();

  return (
    <div className="login-layout min-h-screen">
      <aside className="login-brand-panel" aria-hidden="true">
        <div className="login-brand-content">
          <div className="login-brand-header">
            <BrandLogoHorizontal variant="horizontal" size="xl" white showTagline />
          </div>
          <div className="login-brand-imagery">
            <div className="login-brand-illustration" aria-hidden="true">
              <div className="login-illustration-layer">
                <Building className="login-illustration-icon" />
              </div>
              <div className="login-illustration-layer login-illustration-layer-2">
                <HardHat className="login-illustration-icon" />
              </div>
              <div className="login-illustration-layer login-illustration-layer-3">
                <ShieldCheck className="login-illustration-icon" />
              </div>
            </div>
          </div>
          <div className="login-brand-messaging">
            <p className="login-brand-tagline">
              {t("common.tagline")}
            </p>
            <p className="login-brand-description">
              {t("login.brandDescription")}
            </p>
          </div>
        </div>
      </aside>
      <main className="login-form-panel">
        <div className="login-form-wrapper">
          <Outlet />
        </div>
      </main>
    </div>
  );
}