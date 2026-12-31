import { NavLink } from "react-router-dom";
import { CalendarDays, Home, Search, User } from "lucide-react";

const items = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/events", label: "Events", icon: CalendarDays, end: false },
  { to: "/search", label: "Search", icon: Search, end: false },
  { to: "/profile", label: "Profile", icon: User, end: false },
];

export function BottomNav() {
  return (
    <nav
      aria-label="Bottom navigation"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-[#3b1518] bg-[#160809]/95 backdrop-blur-md lg:hidden"
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-4 items-center px-2">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center gap-1 py-1.5 text-[11px] font-medium transition-colors ${
                  isActive ? "text-[#FF171F]" : "text-[#A0A0A0] hover:text-white"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-2 h-0.5 w-8 rounded-full bg-[#FF171F]"
                    />
                  )}
                  <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 1.9} />
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
