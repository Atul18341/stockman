'use client';

import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

type BarcodeSvgProps = {
  value: string;
  width?: number;
  height?: number;
  fontSize?: number;
  className?: string;
};

export default function BarcodeSvg({
  value,
  width = 1.6,
  height = 36,
  fontSize = 11,
  className = 'max-w-full h-auto mx-auto',
}: BarcodeSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;

    const options = {
      width,
      height,
      displayValue: true,
      fontSize,
      margin: 2,
      background: '#ffffff',
      lineColor: '#0f172a',
    };

    try {
      JsBarcode(svgRef.current, value, {
        ...options,
        format: /^\d{13}$/.test(value) ? 'EAN13' : 'CODE128',
      });
    } catch {
      // Fallback to CODE128 if value isn't a valid EAN-13
      JsBarcode(svgRef.current, value, {
        ...options,
        format: 'CODE128',
      });
    }
  }, [value, width, height, fontSize]);

  return <svg ref={svgRef} className={className} />;
}
