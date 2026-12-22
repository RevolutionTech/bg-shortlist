/** The colors a participant can get. The client maps each key to a CSS color. */
export const PARTICIPANT_COLORS = [
  "red",
  "orange",
  "yellow",
  "green",
  "cyan",
  "blue",
  "purple",
  "pink",
  "brown",
] as const;

export type ParticipantColor = (typeof PARTICIPANT_COLORS)[number];
