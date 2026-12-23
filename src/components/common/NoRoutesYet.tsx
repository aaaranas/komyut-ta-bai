/** Shown wherever trips or routes would be while the dataset has no routes. */
export default function NoRoutesYet({ className }: { className?: string }) {
  return (
    <p className={className}>
      Routes are still being added, so trips can&apos;t be planned yet. You can already report floods and road problems and
      see alerts.
    </p>
  );
}
