export type Drafts = Map<number, string>;
export const pretty = (value: unknown) => JSON.stringify(value, null, 2);
