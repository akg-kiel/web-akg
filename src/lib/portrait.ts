export type Portrait = {
  key: string;
  name: string;
  photo: string | null;
  task: string;
};
export type RosterEntry = Portrait & { hidden: boolean; office?: boolean };
export type Roster = {
  version: number;
  employees: RosterEntry[];
  council: RosterEntry[];
  unlisted?: Record<'employees' | 'council', { missingConsent: string[]; incomplete: number }>;
};

// The task line is for duties, not contact details, links or markup.
export const taskLimit = 100;
export function validTask(task: unknown): task is string {
  return (
    typeof task === 'string' &&
    task.length <= taskLimit &&
    !/[<>@\p{C}]|https?:|www\.|(?:\d[\s()+./-]*){5}/iu.test(task)
  );
}
