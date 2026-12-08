import { useEffect, useState } from "react";

const GAP = 12;

// Picks the column count that gives the largest tiles that all fit without scrolling.
export default function useTileGrid(ref, count, active) {
    const [size, setSize] = useState({ width: 0, height: 0 });

    useEffect(() => {
        const element = ref.current;
        if (!element) return undefined;
        const measure = () => {
            const { clientWidth: width, clientHeight: height } = element;
            const ratio = width < height ? 4 / 3 : 16 / 9;
            let best = { width: 0, height: 0 };
            for (let columns = 1; columns <= count; columns += 1) {
                const rows = Math.ceil(count / columns);
                const tile = Math.floor(Math.min((width - GAP * (columns - 1)) / columns, ((height - GAP * (rows - 1)) / rows) * ratio));
                if (tile > best.width) best = { width: tile, height: Math.floor(tile / ratio) };
            }
            setSize(best);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, [ref, count, active]);

    return size;
}
