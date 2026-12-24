import { cn } from "@/lib/utils";

/** The page title, painted like a jeepney's destination board. */
export default function Board({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <h1 className={cn("board", className)}>
      <span className="roll">{children}</span>
    </h1>
  );
}
