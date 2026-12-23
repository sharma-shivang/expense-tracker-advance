/**
 * Brand mark mirroring the dark-mode app icon / favicon.
 */
export default function BrandMark({ className = "" }: { className?: string }) {
  return (
    <img
      src="/favicon.svg"
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`brand-mark${className ? ` ${className}` : ""}`}
    />
  );
}
