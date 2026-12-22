import { type ReactNode, useEffect, useId, useRef } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Reads a whole number. Returns null for an empty or invalid text. */
export function parseWholeNumber(text: string): number | null {
  const trimmed = text.trim();
  return /^-?\d+$/.test(trimmed) ? Number(trimmed) : null;
}

/** The problem with a number field, or null when the text is a valid whole number. */
export function numberProblem(text: string, minimum: number, maximum = 1_000_000): string | null {
  if (text.trim() === "") return null;
  const value = parseWholeNumber(text);
  if (value === null) return "Enter a whole number.";
  if (value < minimum) return `Enter a number of ${minimum} or more.`;
  if (value > maximum) return `Enter a number of ${maximum} or less.`;
  return null;
}

export function NumberField({
  label,
  value,
  onChange,
  problem,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  problem: string | null;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="numeric"
        value={value}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-problem` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {problem && (
        <p id={`${id}-problem`} className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}

/** One choice out of a few, as radio buttons. */
export function ChoiceField<Value extends string>({
  legend,
  value,
  choices,
  onChange,
}: {
  legend: string;
  value: Value;
  choices: { value: Value; label: string }[];
  onChange: (value: Value) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {choices.map((choice) => (
        <label key={choice.value} className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name={name}
            className="size-4 accent-primary"
            checked={choice.value === value}
            onChange={() => onChange(choice.value)}
          />
          {choice.label}
        </label>
      ))}
    </fieldset>
  );
}

export function FormSection({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4">{children}</div>;
}

/** Tells the sheet about the criterion that the form has now. It is null while the form is not valid. */
export function useReportCriterion<Node>(node: Node | null, report: (node: Node | null) => void) {
  const key = JSON.stringify(node);
  const latestReport = useRef(report);
  latestReport.current = report;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the node.
  useEffect(() => {
    latestReport.current(node);
  }, [key]);
}
