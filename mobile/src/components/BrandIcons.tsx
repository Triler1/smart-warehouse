export function WaveIcon({ size = 24 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 49 32" fill="currentColor" aria-hidden="true">{[12, 22, 32, 22, 12].map((height, index) => <rect key={index} x={4 + index * 9} y={(32 - height) / 2} width="5" height={height} rx="2.5"/>)}</svg>
}

export function TaskIcon() {
  return <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h8M8 18h5"/></svg>
}
