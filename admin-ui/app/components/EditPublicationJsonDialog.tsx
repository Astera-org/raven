import type {
  AdminPublicationResponse,
  AdminUpdatePublicationBody,
} from "@raven/backend-ts/types";
import { type RefObject, useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { ApiValidationError, safe } from "~/api/api-error";
import { apiV1 } from "~/api/hono-client";
import { FormField } from "~/components/FormField";
import Button from "~/components/stacks-ui/Button";
import Dialog from "~/components/stacks-ui/Dialog";
import { applyApiErrorToForm } from "~/lib/apply-api-error-to-form";
import { formatJson } from "~/lib/utils";

/** The publication's JSON fields the admin PATCH replaces whole. */
export type EditableJsonField = "doiMetadata" | "socialPreview";

interface FormValues {
  json: string;
}

function toFormValues(value: unknown): FormValues {
  return { json: formatJson(value) };
}

/**
 * The API reports each schema issue at its path inside the body, e.g.
 * `doiMetadata.content.language`. They all belong to the one textarea, so
 * each is labelled with its path below the field.
 */
function issueMessage(
  error: ApiValidationError,
  field: EditableJsonField
): string {
  return error.issues
    .map(({ path, message }) => {
      const subPath = (path[0] === field ? path.slice(1) : path).join(".");
      return subPath ? `${subPath}: ${message}` : message;
    })
    .join(" ");
}

interface EditPublicationJsonDialogProps {
  open: boolean;
  publication: AdminPublicationResponse;
  field: EditableJsonField;
  title: string;
  description: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
  /**
   * Gets focus back when the dialog closes. It opens from a menu item, which
   * is gone by then, rather than from a Radix trigger Radix could return to.
   */
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}

export default function EditPublicationJsonDialog({
  open,
  publication,
  field,
  title,
  description,
  onClose,
  onSaved,
  returnFocusRef,
}: EditPublicationJsonDialogProps) {
  const value = publication[field];
  const {
    control,
    handleSubmit,
    reset: resetForm,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormValues>({
    defaultValues: toFormValues(value),
  });

  useEffect(() => {
    resetForm(toFormValues(value));
  }, [value, resetForm]);

  // Every way of closing the dialog lands here, so returning early keeps it
  // open until the in-flight PATCH settles.
  function handleClose() {
    if (isSubmitting) return;
    resetForm(toFormValues(value));
    onClose();
  }

  const onSubmit = handleSubmit(async (values) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(values.json);
    } catch (error) {
      setError("json", {
        type: "validate",
        message:
          error instanceof SyntaxError
            ? `Not valid JSON: ${error.message}`
            : "Not valid JSON.",
      });
      return;
    }

    // Only the API knows the field's schema; it rejects a value that
    // doesn't match with a 422, which lands on this field below.
    const body = { [field]: parsed } as AdminUpdatePublicationBody;
    const r = await safe(
      apiV1.admin.publications[":idOrSlug"].$patch({
        param: { idOrSlug: publication.id },
        json: body,
      })
    );
    if (!r.ok) {
      if (r.error instanceof ApiValidationError) {
        setError("json", {
          type: "server",
          message: issueMessage(r.error, field),
        });
      } else {
        applyApiErrorToForm(r.error, setError, { [field]: "json" });
      }
      return;
    }

    try {
      await onSaved();
    } catch {
      // The PATCH succeeded, so only refreshing the page failed.
      setError("root.server", {
        type: "server",
        message:
          "Saved, but the page couldn't refresh. Reload it to see the change.",
      });
    }
  });

  const formError = errors.root?.server?.message;
  const canSubmit = isDirty && !isSubmitting;

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => !isOpen && handleClose()}
      title={title}
      description={description}
      isDirty={isDirty}
      className="max-w-2xl"
      onCloseAutoFocus={(event) => {
        if (!returnFocusRef.current) return;
        event.preventDefault();
        returnFocusRef.current.focus();
      }}
      footer={
        <>
          <Button
            size="sm"
            intent="secondary"
            disabled={isSubmitting}
            onClick={handleClose}
          >
            Cancel
          </Button>
          <Button size="sm" disabled={!canSubmit} onClick={onSubmit}>
            {isSubmitting ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <Controller
        control={control}
        name="json"
        render={({ field: formField }) => (
          <FormField
            id={`edit-${field}`}
            label="Configuration"
            field={formField}
            multiline
            rows={16}
            monospace
            errorMessage={errors.json?.message}
            disabled={isSubmitting}
          />
        )}
      />
      {formError && (
        <p role="alert" className="text-caption-20 text-error-900">
          {formError}
        </p>
      )}
    </Dialog>
  );
}
