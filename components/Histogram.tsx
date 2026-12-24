import React, { useEffect, useRef } from 'react';
import { calculateHistogram } from '../utils/imageProcessor';

interface HistogramProps {
    imageUrl: string | null;
}

const Histogram: React.FC<HistogramProps> = ({ imageUrl }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        if (!imageUrl || !canvasRef.current) return;
        let cancelled = false;

        const render = async () => {
            try {
                const { r, g, b, l } = await calculateHistogram(imageUrl);
                const canvas = canvasRef.current;
                if (cancelled || !canvas) return;
                const ctx = canvas.getContext('2d');
                if (!ctx) return;

                const w = canvas.width;
                const h = canvas.height;
                ctx.clearRect(0, 0, w, h);

                // Find max value to normalize height
                const max = Math.max(
                    ...r, ...g, ...b, ...l
                );

                const drawChannel = (data: number[], color: string, fill: boolean = false) => {
                    ctx.beginPath();
                    ctx.moveTo(0, h);
                    for (let i = 0; i < 256; i++) {
                        const x = (i / 255) * w;
                        const y = h - (data[i] / max) * h;
                        ctx.lineTo(x, y);
                    }
                    if (fill) {
                        ctx.lineTo(w, h);
                        ctx.closePath();
                        ctx.fillStyle = color;
                        ctx.fill();
                    } else {
                        ctx.strokeStyle = color;
                        ctx.lineWidth = 1.5;
                        ctx.stroke();
                    }
                };

                // Blend mode for overlapping colors
                ctx.globalCompositeOperation = 'screen';
                
                drawChannel(r, 'rgba(239, 68, 68, 0.6)', true); // Red
                drawChannel(g, 'rgba(34, 197, 94, 0.6)', true); // Green
                drawChannel(b, 'rgba(59, 130, 246, 0.6)', true); // Blue
                
                ctx.globalCompositeOperation = 'source-over';
                drawChannel(l, 'rgba(255, 255, 255, 0.8)', false); // Luma (Line only)
            } catch (e) {
                if (!cancelled) console.error("Histogram error", e);
            }
        };

        // Simple debounce to prevent crashing on rapid slider moves
        const t = setTimeout(render, 100);
        return () => { cancelled = true; clearTimeout(t); };

    }, [imageUrl]);

    if (!imageUrl) return null;

    return (
        <canvas ref={canvasRef} width={280} height={100} className="block h-[72px] w-full rounded bg-black/40" role="img" aria-label="Histogram" />
    );
};

export default Histogram;

