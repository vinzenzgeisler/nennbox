/** Opens messages for one entry or an explicit selection of displayed entries. */
export type MessageSeed = {
  entryId?: string;
  entryIds?: string[];
  subject?: string;
  body?: string;
};

export const messageSeedIds = (seed?: MessageSeed): string[] =>
  seed?.entryIds ?? (seed?.entryId ? [seed.entryId] : []);
