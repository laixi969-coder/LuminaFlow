export type ModelKind = "text" | "image" | "video";
export type ModelPatch =
  | { op: "state"; state: "success" | "unknown" | "failed" }
  | { op: "usage"; input: number | null; output: number | null }
  | { op: "name"; model: string }
  | { op: "media"; images: number | null }
  | { op: "seconds"; seconds: number };
export type UsageEvent =
  | {
      type: "request";
      id: string;
      at: number;
      route: string;
      visitor: string | null;
      team: string | null;
      project: string | null;
    }
  | { type: "finish"; id: string; status: number; duration: number }
  | {
      type: "call";
      id: string;
      request: string;
      at: number;
      provider: string;
      model: string;
      kind: ModelKind;
      payer: string;
      feature: string | null;
    }
  | { type: "patch"; target: string; change: ModelPatch; at?: number }
  | { type: "bind"; id: string; job: string }
  | { type: "poll"; request: string; job: string }
  | {
      type: "activity";
      id: string;
      at: number;
      visitor: string;
      name: string;
      feature: string;
      project: string | null;
      team: string | null;
    };
export type UsageBatch = { source: string; first: number; events: UsageEvent[] };
