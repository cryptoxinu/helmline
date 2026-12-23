import { enterSelection } from "../adapters/selection";
import type { HomeScope } from "../adapters/scope";
import type { HomeProps } from "../adapters/threads";
import { MenuButton } from "../kit/MenuButton";

/** One quiet button for everything that narrows Home. */
export function ScopeMenu(props: { readonly scope: HomeScope; readonly home: HomeProps }) {
  const { scope, home } = props;
  const choices = [...scope.macs, ...scope.projects];
  const everything = !choices.some((choice) => choice.chosen);
  return (
    <MenuButton
      label={scope.label}
      hint="Choose what Home shows"
      menu={[
        { id: "all", title: "All projects", state: everything ? "on" : "off" },
        ...(scope.macs.length === 0
          ? []
          : [
              {
                id: "macs",
                title: "Macs",
                displayInline: true,
                subactions: scope.macs.map((one) => ({
                  id: one.key,
                  title: one.title,
                  state: one.chosen ? ("on" as const) : ("off" as const),
                })),
              },
            ]),
        {
          id: "projects",
          title: "",
          displayInline: true,
          subactions: scope.projects.map((one) => ({
            id: one.key,
            title: one.title,
            state: one.chosen ? ("on" as const) : ("off" as const),
          })),
        },
        { id: "select", title: "Choose Several Threads", image: "checkmark.circle" },
      ]}
      onMenu={(id) => {
        if (id === "select") return home.onSelectionChange(enterSelection());
        if (id !== "all") return choices.find((choice) => choice.key === id)?.choose();
        home.onProjectChange(null);
        home.onEnvironmentChange(null);
      }}
    />
  );
}
