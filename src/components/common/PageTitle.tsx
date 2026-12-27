import { cn } from "@/lib/utils";

export default function PageTitle({ className, ...props }: React.ComponentProps<"h1">) {
  return <h1 className={cn("text-balance text-2xl font-bold leading-tight tracking-tight md:text-[1.75rem]", className)} {...props} />;
}
