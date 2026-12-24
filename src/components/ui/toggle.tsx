"use client";

/** A labelled on/off switch with a large touch target. */
export function Toggle({
  checked,
  onChange,
  title,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  title: string;
  description: string;
  disabled?: boolean;
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-start justify-between gap-5 py-3 has-disabled:cursor-default has-disabled:opacity-60">
      <span>
        <span className="block text-base font-semibold">{title}</span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{description}</span>
      </span>
      <span className="relative mt-0.5 inline-flex h-7 w-12 shrink-0">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          className="peer absolute inset-0 size-full cursor-pointer appearance-none rounded-full border-2 border-muted-foreground bg-background checked:border-foreground checked:bg-foreground"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1.5 top-1.5 size-4 rounded-full bg-muted-foreground transition-transform duration-300 ease-[var(--spring)] peer-checked:translate-x-5 peer-checked:bg-background"
        />
      </span>
    </label>
  );
}
