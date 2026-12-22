/** The colors a participant can get. The client maps each key to a CSS color. */
export const PARTICIPANT_COLORS = [
  "red",
  "orange",
  "amber",
  "lime",
  "green",
  "teal",
  "cyan",
  "blue",
  "indigo",
  "violet",
  "pink",
  "brown",
] as const;

export type ParticipantColor = (typeof PARTICIPANT_COLORS)[number];
