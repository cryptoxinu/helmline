import { Button } from "../../components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../components/ui/menu";

/** A button that opens a short list. */
export function ChoiceMenu(props: {
  readonly label: string;
  readonly choices: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  readonly onChoose: (id: string) => void;
}) {
  return (
    <Menu>
      <MenuTrigger render={<Button type="button" size="sm" variant="outline" />}>
        {props.label}
      </MenuTrigger>
      <MenuPopup align="end">
        {props.choices.map(({ id, label }) => (
          <MenuItem key={id} onClick={() => props.onChoose(id)}>
            {label}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}
