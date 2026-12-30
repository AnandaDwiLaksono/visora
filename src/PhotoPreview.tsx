import { useLayoutEffect, useRef } from 'react';
import { releasePhoto } from './photo';

export function PhotoPreview({ source, label, className }: { source: HTMLCanvasElement; label: string; className: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current!;
    const scale = Math.min(1, 640 / Math.max(source.width, source.height));
    canvas.width = Math.round(source.width * scale);
    canvas.height = Math.round(source.height * scale);
    canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
    return () => releasePhoto(canvas);
  }, [source]);
  return <canvas ref={ref} className={className} role="img" aria-label={label}/>;
}
