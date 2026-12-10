import { Car, Ellipsis, Gift, Heart, House, Plane, ShoppingBag, Star, User, Utensils, type LucideIcon } from "lucide-react";
import type { Category, CategoryIcon } from "@/lib/types";

const ICONS: Record<CategoryIcon, LucideIcon> = {
  bag: ShoppingBag,
  utensils: Utensils,
  car: Car,
  home: House,
  user: User,
  dots: Ellipsis,
  gift: Gift,
  star: Star,
  heart: Heart,
  plane: Plane,
};

export function CategoryMark({ category, size = 36 }: { category: Category; size?: number }) {
  const Icon = ICONS[category.icon] ?? Ellipsis;
  return (
    <span
      className="grid shrink-0 place-items-center"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.32),
        background: category.tint,
        color: category.color,
      }}
    >
      <Icon size={Math.round(size * 0.5)} strokeWidth={2.1} />
    </span>
  );
}
