export default function LevelBadge({ level, levelInfo, size = 'md', showName = true }) {
  const info = levelInfo || null
  const lv = info ? info.level : (level || 1)
  const color = info ? info.color : '#9499A0'
  const bg = info ? info.bg : '#F1F2F3'
  const name = info ? info.name : '新晋导师'

  const sizes = {
    sm: 'text-[11px] px-1.5 py-0.5',
    md: 'text-xs px-2 py-0.5',
    lg: 'text-sm px-3 py-1',
  }

  return (
    <span
      className={`inline-flex items-center rounded-full font-semibold ${sizes[size]}`}
      style={{ backgroundColor: bg, color }}
      title={`LV${lv} · ${name}`}
    >
      <span className="font-bold">LV{lv}</span>
      {showName && <span className="ml-1 opacity-90">{name}</span>}
    </span>
  )
}
