/**
 * Brand mark mirroring the dark-mode app icon / favicon.
 */
export default function BrandMark({ className = "" }: { className?: string }) {
  return (
    <img
      src="/favicon-dark.svg"
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`brand-mark${className ? ` ${className}` : ""}`}
    />
  );
}
