import { encodeCode128B } from '../lib/code128';

// Compact Code 128 barcode for the Rx ID in the prescription header.
// SVG so it stays sharp in print; human-readable ID sits under the bars.
export default function RxBarcode({ value, height = 15, className = '' }) {
  const encoded = encodeCode128B(value);
  if (!encoded) {
    return <span className="font-mono font-semibold text-slate-500 text-[8.5px] tracking-tight whitespace-nowrap">{value}</span>;
  }
  const quiet = 10; // standard quiet zone, modules each side
  const totalWidth = encoded.modules + quiet * 2;
  return (
    <span className={`inline-flex flex-col items-center leading-none ${className}`}>
      <svg
        viewBox={`0 0 ${totalWidth} 30`}
        preserveAspectRatio="none"
        style={{ height: `${height}px`, width: `${Math.round(totalWidth * 0.5)}px`, maxWidth: '100%' }}
        role="img"
        aria-label={`Barcode ${value}`}
        shapeRendering="crispEdges"
      >
        <rect x="0" y="0" width={totalWidth} height="30" fill="#ffffff" />
        {encoded.bars.map((bar, i) => (
          <rect key={i} x={bar.x + quiet} y="0" width={bar.width} height="30" fill="#334155" />
        ))}
      </svg>
      <span className="font-mono font-semibold text-slate-600 text-[6.5px] tracking-[0.04em] whitespace-nowrap">{value}</span>
    </span>
  );
}
