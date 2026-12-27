// A preview is a choice in the composer. Only persisted delivery records say what happened.
interface Receipt {
  readonly id: string;
  readonly status: string;
  readonly delivery?:
    | {
        readonly status: string;
        readonly omittedCount?: number | undefined;
      }
    | undefined;
}

export function handoffPreview(translated: string): string {
  return translated === "Context handoff pending" ? "Handoff on next message" : translated;
}

export function receiptFor(id: string) {
  return (thread: { readonly contextHandoffs: readonly Receipt[] } | null | undefined) => {
    const record = thread?.contextHandoffs.find((entry) => entry.id === id);
    if (record?.status === "failed") return "Handoff failed";
    if (record?.status === "superseded") return "Handoff superseded";
    const delivery = record?.delivery;
    if (delivery?.status === "pending") return "Handoff unconfirmed";
    if (delivery?.status !== "inline" && delivery?.status !== "injected") return undefined;
    const label = delivery.status === "inline" ? "Context sent" : "Context inserted";
    const count = delivery.omittedCount;
    if (!count) return label;
    return label + " · " + count + (count === 1 ? " item omitted" : " items omitted");
  };
}
