import { cn } from "@/lib/utils";

// Tailwind needs whole class names, so each color is written out.
const COLOR_CLASSES: Record<string, string> = {
  red: "bg-red-500",
  orange: "bg-orange-500",
  amber: "bg-amber-400",
  lime: "bg-lime-500",
  green: "bg-green-600",
  teal: "bg-teal-500",
  cyan: "bg-cyan-500",
  blue: "bg-blue-500",
  indigo: "bg-indigo-500",
  violet: "bg-violet-500",
  pink: "bg-pink-500",
  brown: "bg-amber-800",
};

/** A person and the color that they have. The name is text, so color is never the only cue. */
export function ParticipantTag({
  name,
  color,
  className,
}: {
  name: string;
  color: string;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5 text-sm", className)}>
      <span
        aria-hidden="true"
        className={cn(
          "size-2.5 shrink-0 rounded-full",
          COLOR_CLASSES[color] ?? "bg-muted-foreground",
        )}
      />
      <span className="min-w-0 break-words">{name}</span>
    </span>
  );
}
