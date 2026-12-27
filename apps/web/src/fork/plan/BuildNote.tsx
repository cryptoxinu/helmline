import { useState } from "react";

import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../kit/dialog";
import { Textarea } from "../kit/menu";
import { Button } from "../kit/settings";

/** A last word for the builder. It goes below the plan and changes nothing in it. */
export function BuildNote(props: {
  readonly buildLabel: string;
  readonly disabled: boolean;
  readonly onClose: () => void;
  readonly onBuild: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  const { buildLabel, disabled, onClose, onBuild } = props;
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>Note for the builder</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <Textarea
            autoFocus
            aria-label="Note for the builder"
            placeholder="Anything to keep in mind, such as “only the first phase” or “use a crew”"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </DialogPanel>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={disabled} onClick={() => onBuild(note)}>
            {buildLabel}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
