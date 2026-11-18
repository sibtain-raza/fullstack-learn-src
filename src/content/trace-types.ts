export interface TraceStep {
  /** 1-based line of the displayed code that is about to run. */
  line: number;
  /** Variable values before that line runs, as Python printed them. */
  vars: Record<string, string>;
  /** Names whose value changed since the previous step. */
  changed: string[];
  /** Variable values when the function returned, on the last step only. */
  after?: Record<string, string>;
}

/** A small program, recorded as it really ran, to be stepped through line by line. */
export interface CodeTrace {
  title: string;
  intro: string;
  code: string[];
  /** The call that was traced. */
  call: string;
  /** Plain-language note for each line number, shown when that line is current. */
  notes: Record<string, string>;
  steps: TraceStep[];
  /** What the function returned. */
  result: string;
}
