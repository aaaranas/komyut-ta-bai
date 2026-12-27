import { Check } from "lucide-react";

/** A checkbox drawn as a compact chip. `color` adds the line color it stands for. */
export function CheckChip({
  checked,
  onChange,
  color,
  children,
}: {
  checked: boolean;
  onChange: () => void;
  color?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="relative inline-flex min-h-11 cursor-pointer select-none items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium transition-colors hover:bg-accent has-checked:border-input has-checked:bg-card has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring not-has-checked:text-muted-foreground">
      <input type="checkbox" checked={checked} onChange={onChange} className="absolute inset-0 cursor-pointer opacity-0" />
      {color && <span className="size-2.5 rounded-full" style={{ backgroundColor: color, opacity: checked ? 1 : 0.35 }} aria-hidden="true" />}
      {children}
      <Check className={checked ? "size-3.5" : "invisible size-3.5"} strokeWidth={2.5} aria-hidden="true" />
    </label>
  );
}
