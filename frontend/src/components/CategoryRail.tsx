import {
  BookOpen,
  Cake,
  Drama,
  Film,
  Heart,
  Laugh,
  Music,
  PartyPopper,
  Sparkles,
  Trophy,
} from "lucide-react";
import type { Category } from "../lib/api";

export interface CategoryDisplayItem {
  id: string;
  label: string;
  paramKey: "categoryId" | "search";
  paramValue: string;
  icon: typeof Music;
  ringClass: string;
  iconClass: string;
}

const REFERENCE_CATEGORIES: CategoryDisplayItem[] = [
  {
    id: "ref-music",
    label: "Music",
    paramKey: "search",
    paramValue: "music",
    icon: Music,
    ringClass: "bg-[#1a1829] border-[#2e2a4a]",
    iconClass: "text-[#7C72FF]",
  },
  {
    id: "ref-education",
    label: "Education",
    paramKey: "search",
    paramValue: "education",
    icon: BookOpen,
    ringClass: "bg-[#221728] border-[#3d2647]",
    iconClass: "text-[#C56CFF]",
  },
  {
    id: "ref-sports",
    label: "Sports",
    paramKey: "search",
    paramValue: "sports",
    icon: Trophy,
    ringClass: "bg-[#252113] border-[#42391e]",
    iconClass: "text-[#EAB308]",
  },
  {
    id: "ref-birthday",
    label: "Birthday",
    paramKey: "search",
    paramValue: "birthday",
    icon: Cake,
    ringClass: "bg-[#132519] border-[#21422c]",
    iconClass: "text-[#4ADE80]",
  },
  {
    id: "ref-marriage",
    label: "Marriage",
    paramKey: "search",
    paramValue: "marriage",
    icon: Heart,
    ringClass: "bg-[#291416] border-[#4a2024]",
    iconClass: "text-[#FF4D55]",
  },
];

function styleForCategory(name: string): Pick<CategoryDisplayItem, "icon" | "ringClass" | "iconClass"> {
  const lower = name.toLowerCase();
  if (/music|concert/.test(lower)) {
    return { icon: Music, ringClass: "bg-[#1a1829] border-[#2e2a4a]", iconClass: "text-[#7C72FF]" };
  }
  if (/movie|film|cinema/.test(lower)) {
    return { icon: Film, ringClass: "bg-[#291416] border-[#4a2024]", iconClass: "text-[#FF4D55]" };
  }
  if (/educat|workshop|talk|seminar/.test(lower)) {
    return { icon: BookOpen, ringClass: "bg-[#221728] border-[#3d2647]", iconClass: "text-[#C56CFF]" };
  }
  if (/sport|cricket|football/.test(lower)) {
    return { icon: Trophy, ringClass: "bg-[#252113] border-[#42391e]", iconClass: "text-[#EAB308]" };
  }
  if (/birthday|party/.test(lower)) {
    return { icon: Cake, ringClass: "bg-[#132519] border-[#21422c]", iconClass: "text-[#4ADE80]" };
  }
  if (/marriage|wedding/.test(lower)) {
    return { icon: Heart, ringClass: "bg-[#291416] border-[#4a2024]", iconClass: "text-[#FF4D55]" };
  }
  if (/comedy|stand/.test(lower)) {
    return { icon: Laugh, ringClass: "bg-[#252113] border-[#42391e]", iconClass: "text-[#FACC15]" };
  }
  if (/theatre|drama|play/.test(lower)) {
    return { icon: Drama, ringClass: "bg-[#221728] border-[#3d2647]", iconClass: "text-[#C56CFF]" };
  }
  if (/festival|arts|food/.test(lower)) {
    return { icon: PartyPopper, ringClass: "bg-[#132519] border-[#21422c]", iconClass: "text-[#4ADE80]" };
  }
  return { icon: Sparkles, ringClass: "bg-[#242424] border-[#292929]", iconClass: "text-[#FF171F]" };
}

export function mapCategories(categories: Category[]): CategoryDisplayItem[] {
  if (!categories.length) return REFERENCE_CATEGORIES;
  return categories.map((category) => ({
    id: category.id,
    label: category.name,
    paramKey: "categoryId" as const,
    paramValue: category.id,
    ...styleForCategory(category.name),
  }));
}

export function CategoryRail({
  categories,
  activeId,
  onSelect,
}: {
  categories: Category[];
  activeId?: string;
  onSelect: (item: CategoryDisplayItem) => void;
}) {
  const items = mapCategories(categories);

  return (
    <div className="no-scrollbar -mx-4 flex items-start gap-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0 md:gap-6">
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeId === item.paramValue;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item)}
            className="group flex shrink-0 flex-col items-center gap-2 focus:outline-none"
          >
            <span
              className={`flex h-14 w-14 items-center justify-center rounded-full border transition-colors md:h-16 md:w-16 ${
                active
                  ? "border-[#FF171F] bg-[#FF171F]/15"
                  : `${item.ringClass} group-hover:border-[#FF171F]/50`
              }`}
            >
              <Icon className={`h-6 w-6 md:h-7 md:w-7 ${active ? "text-[#FF171F]" : item.iconClass}`} />
            </span>
            <span
              className={`max-w-[72px] truncate text-center text-xs font-medium transition-colors md:text-[13px] ${
                active ? "text-[#FF171F]" : "text-[#A0A0A0] group-hover:text-white"
              }`}
            >
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
