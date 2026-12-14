import { LEGEND_ZONES } from '@/components/betting/zones'

export default function ZoneLegend() {
  return (
    <ul
      aria-label="Legenda das zonas da tabela"
      className="flex flex-wrap gap-x-3 gap-y-1.5"
    >
      {LEGEND_ZONES.map((zone) => (
        <li
          key={zone.id}
          className="flex items-center gap-1.5 text-[11px] font-medium text-gray-400 sm:text-xs"
        >
          <span className={`h-2.5 w-2.5 rounded-full ${zone.dot}`} />
          {zone.label}
        </li>
      ))}
    </ul>
  )
}
