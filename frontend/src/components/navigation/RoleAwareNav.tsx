import { NavLink } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { cn } from "../../utils/cn";
import { visibleNavItems } from "./navConfig";
import { useTranslatedNav } from "./useTranslatedNav";

/**
 * Role-aware primary navigation.
 *
 * The visible items are filtered by role for usability only; the service remains
 * authoritative and every screen it does not permit is refused server-side. The
 * active route is marked with colour, weight and an icon fill so it is obvious
 * without relying on colour alone.
 */
export function RoleAwareNav({
  onNavigate,
  id,
}: {
  onNavigate?: () => void;
  id?: string;
}) {
  const { user } = useAuth();
  const { translateItems } = useTranslatedNav();
  const rawItems = visibleNavItems(user?.role);
  const items = translateItems(rawItems);

  return (
    <nav id={id} aria-label="Application" className="flex flex-col gap-1.5">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              "group flex items-center gap-3 rounded-lg border px-3 py-2.5 text-base transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ms-primary)]",
              isActive
                ? "border-ms-primary bg-ms-primary text-white"
                : "border-transparent text-stone-700 hover:border-stone-200 hover:bg-stone-100",
            )
          }
        >
          {({ isActive }) => (
            <>
              <span
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-md border",
                  isActive
                    ? "border-white/25 bg-white/10 text-white"
                    : "border-stone-200 bg-stone-100 text-stone-700 group-hover:border-stone-300 group-hover:bg-stone-200",
                )}
              >
                <item.icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 font-medium">{item.label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
