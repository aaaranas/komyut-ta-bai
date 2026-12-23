import { persisted } from "@/lib/persisted";
import { STORAGE_KEYS } from "@/lib/storage";
import { TEXT_SIZES } from "@/lib/text-size-script";

export type TextSize = keyof typeof TEXT_SIZES;

export const textSize = persisted<TextSize>(STORAGE_KEYS.textSize, "normal", (raw) =>
  typeof raw === "string" && raw in TEXT_SIZES ? (raw as TextSize) : "normal"
);

export function setTextSize(size: TextSize): void {
  textSize.set(size);
  document.documentElement.style.fontSize = TEXT_SIZES[size];
}
