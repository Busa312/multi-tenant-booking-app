import type { ReactNode } from "react";
import { Button } from "./ui/index.js";

interface SetupRowActionsProps {
  /** The row's item, for screen readers ("Delete: Vake"). */
  name: string;
  editLabel: string;
  onEdit: () => void;
  deleteLabel: string;
  /** Left out when the item can't be deleted — it has been booked (R70, R80, R190). */
  onDelete?: () => void;
  /** Anything before Edit, e.g. "Invite to CMS". */
  children?: ReactNode;
}

/**
 * R420: a setup list row's actions — fix a typo or remove a test entry without
 * leaving the guide. Edit is written out; delete is a bin, asked about first by
 * the step that owns the row.
 */
export function SetupRowActions({ name, editLabel, onEdit, deleteLabel, onDelete, children }: SetupRowActionsProps) {
  return (
    <span className="flex flex-none items-center gap-1">
      {children}
      <Button variant="secondary" size="sm" icon="edit" onClick={onEdit}>
        {editLabel}
      </Button>
      {onDelete && (
        <Button
          variant="ghost"
          size="sm"
          danger
          iconOnly
          icon="delete"
          title={deleteLabel}
          aria-label={`${deleteLabel}: ${name}`}
          onClick={onDelete}
        />
      )}
    </span>
  );
}
