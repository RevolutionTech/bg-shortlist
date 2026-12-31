import {
  COLLECTION_STATUSES,
  type CollectionStatus,
  type CriterionNode,
  type FilterDefinition,
} from "@bg-shortlist/server/filters/definition";
import { type ReactNode, useId, useMemo, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GAME_TYPE_LABELS, STATUS_LABELS } from "@/filters/criteria";
import { tagLabel } from "@/filters/tags";
import type { FilterOptions } from "@/lib/queries";
import {
  ChoiceField,
  FormSection,
  NumberField,
  numberProblem,
  parseWholeNumber,
  useReportCriterion,
} from "./fields";
import { type PickerItem, ValuePicker } from "./value-picker";

export type FormContext = {
  options: FilterOptions | undefined;
  /** The whole filter, without the criterion that the form edits. */
  otherFilter: FilterDefinition | undefined;
  searchText: string | undefined;
};

type FormProps<Name extends CriterionNode["criterion"]> = {
  initial: Extract<CriterionNode, { criterion: Name }> | undefined;
  context: FormContext;
  onChange: (node: CriterionNode | null) => void;
};

const textOf = (value: number | undefined) => (value === undefined ? "" : String(value));
const isNegated = (node: { not: boolean } | undefined) => node?.not ?? false;

/** Checks a range. `from` must not be more than `to`. */
function rangeProblem(from: string, to: string) {
  const first = parseWholeNumber(from);
  const last = parseWholeNumber(to);
  if (first !== null && last !== null && first > last) {
    return "“From” must not be more than “to”.";
  }
  return null;
}

function CheckboxList<Value extends string>({
  legend,
  values,
  labels,
  selected,
  onChange,
}: {
  legend: string;
  values: readonly Value[];
  labels: Record<Value, string>;
  selected: Value[];
  onChange: (selected: Value[]) => void;
}) {
  const idPrefix = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {values.map((value) => (
        <div key={value} className="flex items-center gap-2">
          <Checkbox
            id={`${idPrefix}-${value}`}
            checked={selected.includes(value)}
            onCheckedChange={(checked) =>
              onChange(
                checked === true ? [...selected, value] : selected.filter((v) => v !== value),
              )
            }
          />
          <Label htmlFor={`${idPrefix}-${value}`} className="font-normal">
            {labels[value]}
          </Label>
        </div>
      ))}
    </fieldset>
  );
}

export function GameTypeForm({ initial, onChange }: FormProps<"gameType">) {
  const [values, setValues] = useState<("base_game" | "expansion")[]>(initial?.match.values ?? []);
  useReportCriterion<CriterionNode>(
    values.length === 0
      ? null
      : {
          kind: "criterion",
          not: isNegated(initial),
          criterion: "gameType",
          match: { type: "isOneOf", values },
        },
    onChange,
  );
  return (
    <FormSection>
      <CheckboxList
        legend="Game type is one of"
        values={["base_game", "expansion"] as const}
        labels={GAME_TYPE_LABELS}
        selected={values}
        onChange={setValues}
      />
    </FormSection>
  );
}

export function CollectionStatusForm({ initial, onChange }: FormProps<"collectionStatus">) {
  const [matchType, setMatchType] = useState(initial?.match.type ?? "isOneOf");
  const [values, setValues] = useState<CollectionStatus[]>(initial?.match.values ?? []);
  useReportCriterion<CriterionNode>(
    values.length === 0
      ? null
      : {
          kind: "criterion",
          not: isNegated(initial),
          criterion: "collectionStatus",
          match: { type: matchType, values },
        },
    onChange,
  );
  return (
    <FormSection>
      <ChoiceField
        legend="A game matches when it has"
        value={matchType}
        onChange={setMatchType}
        choices={[
          { value: "isOneOf", label: "Any of these statuses" },
          { value: "hasAllOf", label: "All of these statuses" },
        ]}
      />
      <CheckboxList
        legend="Statuses"
        values={COLLECTION_STATUSES}
        labels={STATUS_LABELS}
        selected={values}
        onChange={setValues}
      />
    </FormSection>
  );
}

function pickerItems<Id extends number>(entries: { id: Id; name: string }[] | undefined) {
  return (entries ?? []).map((entry): PickerItem<Id> => ({ id: entry.id, label: entry.name }));
}

export function PrimaryPublisherForm({
  initial,
  context,
  onChange,
}: FormProps<"primaryPublisher">) {
  const [values, setValues] = useState<number[]>(initial?.match.values ?? []);
  const items = useMemo(() => pickerItems(context.options?.publishers), [context.options]);
  useReportCriterion<CriterionNode>(
    values.length === 0
      ? null
      : {
          kind: "criterion",
          not: isNegated(initial),
          criterion: "primaryPublisher",
          match: { type: "isOneOf", values },
        },
    onChange,
  );
  return (
    <FormSection>
      <ValuePicker
        noun="publishers"
        items={items}
        selected={values}
        onChange={setValues}
        availableOption="primaryPublisher"
        otherFilter={context.otherFilter}
        searchText={context.searchText}
      />
    </FormSection>
  );
}

export function CategoryForm({ initial, context, onChange }: FormProps<"category">) {
  const [matchType, setMatchType] = useState(initial?.match.type ?? "hasAnyOf");
  const [values, setValues] = useState<number[]>(initial?.match.values ?? []);
  const items = useMemo(() => pickerItems(context.options?.categories), [context.options]);
  useReportCriterion<CriterionNode>(
    values.length === 0
      ? null
      : {
          kind: "criterion",
          not: isNegated(initial),
          criterion: "category",
          match: { type: matchType, values },
        },
    onChange,
  );
  return (
    <FormSection>
      <ChoiceField
        legend="A game matches when it has"
        value={matchType}
        onChange={setMatchType}
        choices={[
          { value: "hasAnyOf", label: "Any of these categories" },
          { value: "hasAllOf", label: "All of these categories" },
        ]}
      />
      <ValuePicker
        noun="categories"
        items={items}
        selected={values}
        onChange={setValues}
        availableOption="category"
        otherFilter={context.otherFilter}
        searchText={context.searchText}
      />
    </FormSection>
  );
}

export function MechanicForm({ initial, context, onChange }: FormProps<"mechanic">) {
  const [matchType, setMatchType] = useState(initial?.match.type ?? "hasAnyOf");
  const [values, setValues] = useState<number[]>(initial?.match.values ?? []);
  const items = useMemo(() => pickerItems(context.options?.mechanics), [context.options]);
  useReportCriterion<CriterionNode>(
    values.length === 0
      ? null
      : {
          kind: "criterion",
          not: isNegated(initial),
          criterion: "mechanic",
          match: { type: matchType, values },
        },
    onChange,
  );
  return (
    <FormSection>
      <ChoiceField
        legend="A game matches when it has"
        value={matchType}
        onChange={setMatchType}
        choices={[
          { value: "hasAnyOf", label: "Any of these mechanics" },
          { value: "hasAllOf", label: "All of these mechanics" },
        ]}
      />
      <ValuePicker
        noun="mechanics"
        items={items}
        selected={values}
        onChange={setValues}
        availableOption="mechanic"
        otherFilter={context.otherFilter}
        searchText={context.searchText}
      />
    </FormSection>
  );
}

export function FamilyForm({ initial, context, onChange }: FormProps<"family">) {
  const [matchType, setMatchType] = useState(initial?.match.type ?? "hasAnyOf");
  const [values, setValues] = useState<number[]>(initial?.match.values ?? []);
  const items = useMemo(() => pickerItems(context.options?.families), [context.options]);
  useReportCriterion<CriterionNode>(
    values.length === 0
      ? null
      : {
          kind: "criterion",
          not: isNegated(initial),
          criterion: "family",
          match: { type: matchType, values },
        },
    onChange,
  );
  return (
    <FormSection>
      <ChoiceField
        legend="A game matches when it has"
        value={matchType}
        onChange={setMatchType}
        choices={[
          { value: "hasAnyOf", label: "Any of these families" },
          { value: "hasAllOf", label: "All of these families" },
        ]}
      />
      <ValuePicker
        noun="families"
        items={items}
        selected={values}
        onChange={setValues}
        grouped
        availableOption="family"
        otherFilter={context.otherFilter}
        searchText={context.searchText}
      />
    </FormSection>
  );
}

export function YearForm({ initial, onChange }: FormProps<"yearPublished">) {
  const [matchType, setMatchType] = useState(initial?.match.type ?? "between");
  const initialMatch = initial?.match;
  const [year, setYear] = useState(
    initialMatch && initialMatch.type !== "between" ? textOf(initialMatch.year) : "",
  );
  const [from, setFrom] = useState(
    initialMatch?.type === "between" ? textOf(initialMatch.from) : "",
  );
  const [to, setTo] = useState(initialMatch?.type === "between" ? textOf(initialMatch.to) : "");

  const yearValue = parseWholeNumber(year);
  const fromValue = parseWholeNumber(from);
  const toValue = parseWholeNumber(to);
  const yearProblem = numberProblem(year, -10_000, 10_000);
  const fromProblem = numberProblem(from, -10_000, 10_000);
  const toProblem = numberProblem(to, -10_000, 10_000) ?? rangeProblem(from, to);

  let match: Extract<CriterionNode, { criterion: "yearPublished" }>["match"] | null = null;
  if (matchType === "between") {
    if (fromValue !== null && toValue !== null && !fromProblem && !toProblem) {
      match = { type: "between", from: fromValue, to: toValue };
    }
  } else if (yearValue !== null && !yearProblem) {
    match = { type: matchType, year: yearValue };
  }
  useReportCriterion<CriterionNode>(
    match && { kind: "criterion", not: isNegated(initial), criterion: "yearPublished", match },
    onChange,
  );

  return (
    <FormSection>
      <ChoiceField
        legend="Year published is"
        value={matchType}
        onChange={setMatchType}
        choices={[
          { value: "between", label: "Between two years" },
          { value: "equals", label: "Exactly" },
          { value: "before", label: "Before" },
          { value: "after", label: "After" },
        ]}
      />
      {matchType === "between" ? (
        <div className="flex gap-3">
          <NumberField label="From year" value={from} onChange={setFrom} problem={fromProblem} />
          <NumberField label="To year" value={to} onChange={setTo} problem={toProblem} />
        </div>
      ) : (
        <NumberField label="Year" value={year} onChange={setYear} problem={yearProblem} />
      )}
    </FormSection>
  );
}

export function PlayingTimeForm({ initial, onChange }: FormProps<"playingTime">) {
  const initialMatch = initial?.match;
  const [matchType, setMatchType] = useState(initialMatch?.type ?? "fitsWithin");
  const [minutes, setMinutes] = useState(
    initialMatch && initialMatch.type !== "between" ? textOf(initialMatch.minutes) : "",
  );
  const [from, setFrom] = useState(
    initialMatch?.type === "between" ? textOf(initialMatch.from) : "",
  );
  const [to, setTo] = useState(initialMatch?.type === "between" ? textOf(initialMatch.to) : "");

  const minutesProblem = numberProblem(minutes, 0);
  const fromProblem = numberProblem(from, 0);
  const toProblem = numberProblem(to, 0) ?? rangeProblem(from, to);
  const minutesValue = parseWholeNumber(minutes);
  const fromValue = parseWholeNumber(from);
  const toValue = parseWholeNumber(to);

  let match: Extract<CriterionNode, { criterion: "playingTime" }>["match"] | null = null;
  if (matchType === "between") {
    if (fromValue !== null && toValue !== null && !fromProblem && !toProblem)
      match = { type: "between", from: fromValue, to: toValue };
  } else if (minutesValue !== null && !minutesProblem) {
    match = { type: matchType, minutes: minutesValue };
  }
  useReportCriterion<CriterionNode>(
    match && { kind: "criterion", not: isNegated(initial), criterion: "playingTime", match },
    onChange,
  );

  return (
    <FormSection>
      <ChoiceField
        legend="Playing time"
        value={matchType}
        onChange={setMatchType}
        choices={[
          { value: "fitsWithin", label: "Fits in X minutes" },
          { value: "atLeast", label: "Takes at least X minutes" },
          { value: "between", label: "Fits in a range" },
        ]}
      />
      {matchType !== "between" ? (
        <NumberField
          label="Minutes"
          value={minutes}
          onChange={setMinutes}
          problem={minutesProblem}
        />
      ) : (
        <div className="flex gap-3">
          <NumberField label="From minutes" value={from} onChange={setFrom} problem={fromProblem} />
          <NumberField label="To minutes" value={to} onChange={setTo} problem={toProblem} />
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        {playingTimeExample(matchType, minutesValue, fromValue, toValue)}
      </p>
    </FormSection>
  );
}

function playingTimeExample(
  matchType: "fitsWithin" | "atLeast" | "between",
  minutes: number | null,
  from: number | null,
  to: number | null,
): string {
  if (matchType === "between") {
    if (from === null || to === null)
      return "The shortest time is at least FROM and the longest at most TO.";
    return `A game listed as ${from}–${to + 30} min does not fit: it can take more than ${to} min.`;
  }
  if (matchType === "fitsWithin") {
    if (minutes === null) return "The longest listed time is at most X.";
    return `A game listed as 5–${minutes + 270} min does not fit in ${minutes} min.`;
  }
  if (minutes === null) return "The shortest listed time is at least X.";
  return `A game listed as ${minutes}–${minutes + 60} min takes at least ${minutes} min.`;
}

export function InventoryLocationForm({
  initial,
  context,
  onChange,
}: FormProps<"inventoryLocation">) {
  const initialMatch = initial?.match;
  const [matchType, setMatchType] = useState(initialMatch?.type ?? "isOneOf");
  const [values, setValues] = useState<string[]>(
    initialMatch?.type === "isOneOf" ? initialMatch.values : [],
  );
  const items = useMemo(
    () => (context.options?.inventoryLocations ?? []).map((name) => ({ id: name, label: name })),
    [context.options],
  );
  let match: Extract<CriterionNode, { criterion: "inventoryLocation" }>["match"] | null = null;
  if (matchType === "hasNone") match = { type: "hasNone" };
  else if (values.length > 0) match = { type: "isOneOf", values };
  useReportCriterion<CriterionNode>(
    match && { kind: "criterion", not: isNegated(initial), criterion: "inventoryLocation", match },
    onChange,
  );
  return (
    <FormSection>
      <ChoiceField
        legend="A game matches when"
        value={matchType}
        onChange={setMatchType}
        choices={[
          { value: "isOneOf", label: "A copy is at one of these locations" },
          { value: "hasNone", label: "It is in the collection with no location" },
        ]}
      />
      {matchType === "isOneOf" && (
        <ValuePicker
          noun="locations"
          items={items}
          selected={values}
          onChange={setValues}
          availableOption="inventoryLocation"
          otherFilter={context.otherFilter}
          searchText={context.searchText}
        />
      )}
    </FormSection>
  );
}

type PlayCountMatch = Extract<CriterionNode, { criterion: "playCount" }>["match"];

function PlayCountFields({
  initial,
  onChange,
}: {
  initial: PlayCountMatch | undefined;
  onChange: (match: PlayCountMatch | null) => void;
}) {
  const [matchType, setMatchType] = useState<PlayCountMatch["type"]>(initial?.type ?? "atLeast");
  const [count, setCount] = useState(initial && "count" in initial ? textOf(initial.count) : "");
  const [from, setFrom] = useState(initial?.type === "between" ? textOf(initial.from) : "");
  const [to, setTo] = useState(initial?.type === "between" ? textOf(initial.to) : "");

  const countProblem = numberProblem(count, 0);
  const fromProblem = numberProblem(from, 0);
  const toProblem = numberProblem(to, 0) ?? rangeProblem(from, to);
  const countValue = parseWholeNumber(count);
  const fromValue = parseWholeNumber(from);
  const toValue = parseWholeNumber(to);

  let match: PlayCountMatch | null = null;
  if (matchType === "played" || matchType === "notPlayed") match = { type: matchType };
  else if (matchType === "between") {
    if (fromValue !== null && toValue !== null && !fromProblem && !toProblem) {
      match = { type: "between", from: fromValue, to: toValue };
    }
  } else if (countValue !== null && !countProblem) match = { type: matchType, count: countValue };

  useReportCriterion<PlayCountMatch>(match, onChange);

  return (
    <>
      <ChoiceField
        legend="Play count is"
        value={matchType}
        onChange={setMatchType}
        choices={[
          { value: "atLeast", label: "At least" },
          { value: "atMost", label: "At most" },
          { value: "equals", label: "Exactly" },
          { value: "between", label: "Between two numbers" },
          { value: "played", label: "Played at least once" },
          { value: "notPlayed", label: "Never played" },
        ]}
      />
      {(matchType === "atLeast" || matchType === "atMost" || matchType === "equals") && (
        <NumberField label="Plays" value={count} onChange={setCount} problem={countProblem} />
      )}
      {matchType === "between" && (
        <div className="flex gap-3">
          <NumberField label="From plays" value={from} onChange={setFrom} problem={fromProblem} />
          <NumberField label="To plays" value={to} onChange={setTo} problem={toProblem} />
        </div>
      )}
    </>
  );
}

type PlayCountNode = Extract<CriterionNode, { criterion: "playCount" }>;
type PlayedOnRange = NonNullable<PlayCountNode["playedOn"]>;
type PlayersMatch = NonNullable<PlayCountNode["players"]>;

/** One optional part of "Only count plays…". The part reports null while it is not valid. */
function OptionalPart({
  label,
  isOn,
  onToggle,
  children,
}: {
  label: string;
  isOn: boolean;
  onToggle: (isOn: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Checkbox
          id={id}
          checked={isOn}
          onCheckedChange={(checked) => onToggle(checked === true)}
        />
        <Label htmlFor={id}>{label}</Label>
      </div>
      {isOn && <div className="flex flex-col gap-3 pl-6">{children}</div>}
    </div>
  );
}

function PlayLocationFields({
  initial,
  options,
  onChange,
}: {
  initial: string[];
  options: FilterOptions | undefined;
  onChange: (values: string[] | null) => void;
}) {
  const [values, setValues] = useState(initial);
  const items = useMemo(() => {
    const names = options?.playLocations ?? [];
    // A location that the server no longer lists stays a choice, so an old filter can be edited.
    const kept = initial.filter((name) => !names.includes(name));
    return [...kept, ...names].map((name) => ({ id: name, label: name }));
  }, [options, initial]);
  useReportCriterion(values.length > 0 ? values : null, onChange);
  return <ValuePicker noun="play locations" items={items} selected={values} onChange={setValues} />;
}

const RELATIVE_DAY_PRESETS = [7, 30, 90, 365];
const DEFAULT_RELATIVE_DAYS = 30;

function PlayedOnFields({
  initial,
  onChange,
}: {
  initial: PlayedOnRange | undefined;
  onChange: (range: PlayedOnRange | null) => void;
}) {
  const initialAbsolute = initial && !("type" in initial) ? initial : undefined;
  const [mode, setMode] = useState<"relative" | "absolute">(
    initialAbsolute ? "absolute" : "relative",
  );
  const initialDays = initial && "type" in initial ? initial.days : DEFAULT_RELATIVE_DAYS;
  const [days, setDays] = useState(initialDays);
  const [from, setFrom] = useState(initialAbsolute?.from ?? "");
  const [to, setTo] = useState(initialAbsolute?.to ?? "");
  const fromId = useId();
  const toId = useId();
  const isBackwards = from !== "" && to !== "" && from > to;
  const problem =
    mode === "relative"
      ? null
      : isBackwards
        ? "“From” must not be after “to”."
        : from === "" && to === ""
          ? "Choose a “from” date, a “to” date, or both."
          : null;
  const dayOptions = RELATIVE_DAY_PRESETS.includes(initialDays)
    ? RELATIVE_DAY_PRESETS
    : [...RELATIVE_DAY_PRESETS, initialDays].sort((first, second) => first - second);
  useReportCriterion<PlayedOnRange>(
    mode === "relative"
      ? { type: "last", days }
      : problem
        ? null
        : { ...(from && { from }), ...(to && { to }) },
    onChange,
  );
  return (
    <>
      <ChoiceField
        legend="Dates"
        value={mode}
        onChange={setMode}
        choices={[
          { value: "relative", label: "Relative" },
          { value: "absolute", label: "Between dates" },
        ]}
      />
      {mode === "relative" ? (
        <ChoiceField
          legend="Period"
          value={String(days)}
          onChange={(value) => setDays(Number(value))}
          choices={dayOptions.map((option) => ({
            value: String(option),
            label: option === 1 ? "Last day" : `Last ${option} days`,
          }))}
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Label htmlFor={fromId}>From date</Label>
              <Input
                id={fromId}
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Label htmlFor={toId}>To date</Label>
              <Input id={toId} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          {problem && <p className="text-sm text-destructive">{problem}</p>}
        </>
      )}
    </>
  );
}

function PlayersFields({
  initial,
  onChange,
}: {
  initial: PlayersMatch | undefined;
  onChange: (match: PlayersMatch | null) => void;
}) {
  const [matchType, setMatchType] = useState<PlayersMatch["type"]>(initial?.type ?? "equals");
  const [players, setPlayers] = useState(
    initial && "players" in initial ? textOf(initial.players) : "",
  );
  const [from, setFrom] = useState(initial?.type === "between" ? textOf(initial.from) : "");
  const [to, setTo] = useState(initial?.type === "between" ? textOf(initial.to) : "");

  const playersProblem = numberProblem(players, 1);
  const fromProblem = numberProblem(from, 1);
  const toProblem = numberProblem(to, 1) ?? rangeProblem(from, to);
  const playersValue = parseWholeNumber(players);
  const fromValue = parseWholeNumber(from);
  const toValue = parseWholeNumber(to);

  let match: PlayersMatch | null = null;
  if (matchType === "between") {
    if (fromValue !== null && toValue !== null && !fromProblem && !toProblem) {
      match = { type: "between", from: fromValue, to: toValue };
    }
  } else if (playersValue !== null && !playersProblem) {
    match = { type: matchType, players: playersValue };
  }
  useReportCriterion<PlayersMatch>(match, onChange);

  return (
    <>
      <ChoiceField
        legend="Players in the play"
        value={matchType}
        onChange={setMatchType}
        choices={[
          { value: "equals", label: "Exactly" },
          { value: "atLeast", label: "At least" },
          { value: "atMost", label: "At most" },
          { value: "between", label: "Between" },
        ]}
      />
      {matchType === "between" ? (
        <div className="flex gap-3">
          <NumberField label="From players" value={from} onChange={setFrom} problem={fromProblem} />
          <NumberField label="To players" value={to} onChange={setTo} problem={toProblem} />
        </div>
      ) : (
        <NumberField
          label="Players"
          value={players}
          onChange={setPlayers}
          problem={playersProblem}
        />
      )}
    </>
  );
}

export function PlayCountForm({ initial, context, onChange }: FormProps<"playCount">) {
  const [match, setMatch] = useState<PlayCountMatch | null>(initial?.match ?? null);
  const [locationIsOn, setLocationIsOn] = useState(initial?.location !== undefined);
  const [location, setLocation] = useState<string[] | null>(initial?.location?.values ?? null);
  const [playedOnIsOn, setPlayedOnIsOn] = useState(initial?.playedOn !== undefined);
  const [playedOn, setPlayedOn] = useState<PlayedOnRange | null>(initial?.playedOn ?? null);
  const [playersIsOn, setPlayersIsOn] = useState(initial?.players !== undefined);
  const [players, setPlayers] = useState<PlayersMatch | null>(initial?.players ?? null);

  const isValid =
    match !== null &&
    (!locationIsOn || location !== null) &&
    (!playedOnIsOn || playedOn !== null) &&
    (!playersIsOn || players !== null);
  useReportCriterion<CriterionNode>(
    isValid
      ? {
          kind: "criterion",
          not: isNegated(initial),
          criterion: "playCount",
          match,
          ...(locationIsOn && location && { location: { type: "isOneOf", values: location } }),
          ...(playedOnIsOn && playedOn && { playedOn }),
          ...(playersIsOn && players && { players }),
        }
      : null,
    onChange,
  );

  return (
    <FormSection>
      <PlayCountFields initial={initial?.match} onChange={setMatch} />
      <fieldset className="flex flex-col gap-4 border-t pt-4">
        <legend className="mb-1 text-sm font-medium">Only count plays…</legend>
        <OptionalPart label="At some locations" isOn={locationIsOn} onToggle={setLocationIsOn}>
          <PlayLocationFields
            initial={initial?.location?.values ?? []}
            options={context.options}
            onChange={setLocation}
          />
        </OptionalPart>
        <OptionalPart label="On some dates" isOn={playedOnIsOn} onToggle={setPlayedOnIsOn}>
          <PlayedOnFields initial={initial?.playedOn} onChange={setPlayedOn} />
        </OptionalPart>
        <OptionalPart label="With some players" isOn={playersIsOn} onToggle={setPlayersIsOn}>
          <PlayersFields initial={initial?.players} onChange={setPlayers} />
        </OptionalPart>
      </fieldset>
    </FormSection>
  );
}

export function OfficialPlayerCountForm({ initial, onChange }: FormProps<"officialPlayerCount">) {
  const initialMatch = initial?.match;
  const [matchType, setMatchType] = useState(initialMatch?.type ?? "supports");
  const [players, setPlayers] = useState(
    initialMatch?.type === "supports" ? textOf(initialMatch.players) : "",
  );
  const [from, setFrom] = useState(
    initialMatch && initialMatch.type !== "supports" ? textOf(initialMatch.from) : "",
  );
  const [to, setTo] = useState(
    initialMatch && initialMatch.type !== "supports" ? textOf(initialMatch.to) : "",
  );

  const playersProblem = numberProblem(players, 1);
  const fromProblem = numberProblem(from, 1);
  const toProblem = numberProblem(to, 1) ?? rangeProblem(from, to);
  const playersValue = parseWholeNumber(players);
  const fromValue = parseWholeNumber(from);
  const toValue = parseWholeNumber(to);

  let match: Extract<CriterionNode, { criterion: "officialPlayerCount" }>["match"] | null = null;
  if (matchType === "supports") {
    if (playersValue !== null && !playersProblem)
      match = { type: "supports", players: playersValue };
  } else if (fromValue !== null && toValue !== null && !fromProblem && !toProblem) {
    match = { type: matchType, from: fromValue, to: toValue };
  }
  useReportCriterion<CriterionNode>(
    match && {
      kind: "criterion",
      not: isNegated(initial),
      criterion: "officialPlayerCount",
      match,
    },
    onChange,
  );

  return (
    <FormSection>
      <ChoiceField
        legend="The box says the game"
        value={matchType}
        onChange={setMatchType}
        choices={[
          { value: "supports", label: "Supports this many players" },
          { value: "supportsAllOf", label: "Supports every player count in a range" },
          { value: "exactly", label: "Has exactly this range of players" },
        ]}
      />
      {matchType === "supports" ? (
        <NumberField
          label="Players"
          value={players}
          onChange={setPlayers}
          problem={playersProblem}
        />
      ) : (
        <div className="flex gap-3">
          <NumberField label="From players" value={from} onChange={setFrom} problem={fromProblem} />
          <NumberField label="To players" value={to} onChange={setTo} problem={toProblem} />
        </div>
      )}
    </FormSection>
  );
}

function PlayerVoteForm({
  criterion,
  initial,
  onChange,
}: {
  criterion: "recommendedPlayerCount" | "bestPlayerCount";
  initial: { players: number; insufficientData: "include" | "exclude"; not: boolean } | undefined;
  onChange: (node: CriterionNode | null) => void;
}) {
  const [players, setPlayers] = useState(textOf(initial?.players));
  const [insufficientData, setInsufficientData] = useState(initial?.insufficientData ?? "exclude");
  const playersProblem = numberProblem(players, 1);
  const playersValue = parseWholeNumber(players);
  useReportCriterion<CriterionNode>(
    playersValue !== null && !playersProblem
      ? {
          kind: "criterion",
          not: isNegated(initial),
          criterion,
          players: playersValue,
          insufficientData,
        }
      : null,
    onChange,
  );
  return (
    <FormSection>
      <NumberField label="Players" value={players} onChange={setPlayers} problem={playersProblem} />
      <ChoiceField
        legend="Games without enough votes"
        value={insufficientData}
        onChange={setInsufficientData}
        choices={[
          { value: "exclude", label: "Exclude" },
          { value: "include", label: "Include" },
        ]}
      />
    </FormSection>
  );
}

export function RecommendedPlayerCountForm({
  initial,
  onChange,
}: FormProps<"recommendedPlayerCount">) {
  return (
    <PlayerVoteForm criterion="recommendedPlayerCount" initial={initial} onChange={onChange} />
  );
}

export function BestPlayerCountForm({ initial, onChange }: FormProps<"bestPlayerCount">) {
  return <PlayerVoteForm criterion="bestPlayerCount" initial={initial} onChange={onChange} />;
}

export function TagsForm({ initial, context, onChange }: FormProps<"tags">) {
  const [matchType, setMatchType] = useState(initial?.match.type ?? "hasAnyOf");
  const [values, setValues] = useState<string[]>(initial?.match.values ?? []);
  const items = useMemo(
    () => (context.options?.tags ?? []).map((name) => ({ id: name, label: tagLabel(name) })),
    [context.options],
  );
  useReportCriterion<CriterionNode>(
    values.length === 0
      ? null
      : {
          kind: "criterion",
          not: isNegated(initial),
          criterion: "tags",
          match: { type: matchType, values },
        },
    onChange,
  );
  return (
    <FormSection>
      <ChoiceField
        legend="A game matches when it has"
        value={matchType}
        onChange={setMatchType}
        choices={[
          { value: "hasAnyOf", label: "Any of these tags" },
          { value: "hasAllOf", label: "All of these tags" },
          { value: "hasNone", label: "None of these tags" },
        ]}
      />
      <ValuePicker
        noun="tags"
        items={items}
        selected={values}
        onChange={setValues}
        availableOption="tag"
        otherFilter={context.otherFilter}
        searchText={context.searchText}
      />
    </FormSection>
  );
}

export function CollectionForm({ initial, context, onChange }: FormProps<"collection">) {
  const [matchType, setMatchType] = useState(initial?.match.type ?? "isInAnyOf");
  const [values, setValues] = useState<number[]>(initial?.match.values ?? []);
  const items = useMemo(
    () =>
      (context.options?.collections ?? []).map((collection) => ({
        id: collection.id,
        label: collection.location
          ? `${collection.name} (${collection.location})`
          : collection.name,
      })),
    [context.options],
  );
  useReportCriterion<CriterionNode>(
    values.length === 0
      ? null
      : {
          kind: "criterion",
          not: isNegated(initial),
          criterion: "collection",
          match: { type: matchType, values },
        },
    onChange,
  );
  return (
    <FormSection>
      <ChoiceField
        legend="A game matches when it is in"
        value={matchType}
        onChange={setMatchType}
        choices={[
          { value: "isInAnyOf", label: "Any of these collections" },
          { value: "isInAllOf", label: "All of these collections" },
        ]}
      />
      <ValuePicker
        noun="collections"
        items={items}
        selected={values}
        onChange={setValues}
        availableOption="collection"
        otherFilter={context.otherFilter}
        searchText={context.searchText}
      />
    </FormSection>
  );
}
