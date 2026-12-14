import CopyButton from "~/components/stacks-ui/CopyButton";

export default function CopyableValue({
  value,
  label,
  copyLabel,
}: {
  value: string;
  label: string;
  copyLabel: string;
}) {
  return (
    <span className="inline-flex items-center gap-1 wrap-anywhere">
      {label}
      <CopyButton
        text={value}
        size="sm"
        intent="secondary"
        pill={false}
        className="size-6 shrink-0 border-transparent px-0 text-carbon-400 hover:bg-carbon-100 hover:text-foreground"
        aria-label={copyLabel}
        title={copyLabel}
      >
        {null}
      </CopyButton>
    </span>
  );
}
