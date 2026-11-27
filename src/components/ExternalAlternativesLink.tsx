import { cn } from "@/lib/utils";

interface ExternalAlternativesLinkProps {
  href: string;
  label: string;
  source: string;
  description: string;
  className?: string;
}

export function ExternalAlternativesLink({
  href,
  label,
  source,
  description,
  className,
}: ExternalAlternativesLinkProps) {
  const title = `${description} for ${label} on ${source}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
      aria-label={`${title} (opens in a new tab)`}
      className={cn(
        "rounded-sm underline decoration-dotted underline-offset-4 transition-colors hover:text-primary hover:decoration-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <span>{label}</span>
    </a>
  );
}
