import { useNotifications } from "../adapters/notifications";
import { Card } from "../kit/Card";
import { LinkRow } from "../kit/LinkRow";

/** On Home until the person has answered iOS's question once. */
export function AskForNotifications() {
  const { permission, change } = useNotifications();
  if (permission !== "unasked") return null;
  return (
    <Card>
      <LinkRow icon="bell.badge" label="Turn on notifications" onPress={change} />
    </Card>
  );
}
