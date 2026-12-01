import { ShieldCheck } from "lucide-react";
import { Outlet } from "react-router-dom";
import { PageContainer } from "../ui/PageContainer";

export function PublicLayout() {
  return (
    <div className="min-h-screen bg-stone-100">
      <header className="border-b border-stone-200 bg-white">
        <PageContainer className="flex max-w-4xl items-center justify-between gap-4 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-ms-primary/10 bg-ms-primary/5 text-ms-primary">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="font-serif text-xl leading-none text-stone-900">ContractorProof</p>
              <p className="mt-1 text-xs text-stone-500">
                Evidence verification · Blockchain integrity layer
              </p>
            </div>
          </div>
        </PageContainer>
      </header>
      <PageContainer className="max-w-4xl py-8">
        <Outlet />
      </PageContainer>
    </div>
  );
}
