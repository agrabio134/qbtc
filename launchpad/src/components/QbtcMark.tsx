const MAP = ['ttttttttttttttttt','ttgggggggggggggtt','tggggggllllgggggt','ggggglloooollgggg','gggglollllllllggg','ggglooowowoooolgg','gglooowwwwwoooogg','ggooooowoowwooolg','glloooowoowwooolg','glloooowwwwoooolg','glloooowoowwooolg','ggooooowoowwooolg','ggoooowwwwwooolgg','ggglloowowooollgg','ggggooooooooolggg','tgggglloooollgggt','ttgggggllolggggtt','tttgggggggggggttt'];
const COL: Record<string, string> = { o: '#fe8002', l: '#fd8d01', w: '#ececec' };

/** The QBTC pixel coin, drawn from the logo's own tile map. */
export function QbtcMark({ size = 28, rings = false, className = '' }: { size?: number; rings?: boolean; className?: string }) {
  const cells: JSX.Element[] = [];
  MAP.forEach((row, y) =>
    [...row].forEach((k, x) => {
      const fill = COL[k] || (rings ? (k === 't' ? '#018946' : '#4e8b02') : '');
      if (fill) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width={0.92} height={0.92} fill={fill} />);
    })
  );
  return (
    <svg viewBox="0 0 17 18" width={size} height={(size * 18) / 17} className={className} aria-hidden="true" shapeRendering="crispEdges">
      {cells}
    </svg>
  );
}
