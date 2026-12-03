import { ActionMenu, type ActionMenuItem } from "./ActionMenu.js";
import { Button } from "./Button.js";

interface RowActionsProps {
  /** The row's main action, always visible — what most people came to the row for. */
  editLabel: string;
  onEdit: () => void;
  /** The rest, in a ⋮ menu (left out when there's nothing else). */
  items: ActionMenuItem[];
  /** Names the menu for screen readers ("Actions for Nino"). */
  menuLabel: string;
}

// A table row's actions: Edit as a visible button — older users rarely open a
// ⋮ menu to look for it — and anything rarer behind the menu.
export function RowActions({ editLabel, onEdit, items, menuLabel }: RowActionsProps) {
  return (
    <div className="flex items-center justify-end gap-1">
      <Button variant="secondary" size="sm" icon="edit" onClick={onEdit}>
        {editLabel}
      </Button>
      {items.length > 0 && <ActionMenu ariaLabel={menuLabel} items={items} />}
    </div>
  );
}
