export function ProfileSkeleton() {
  return (
    <div className="animate-pulse space-y-6" aria-label="Carregando perfil">
      {/* Header */}
      <div className="flex flex-col gap-6 rounded-3xl border border-white/10 bg-white/[0.03] p-5 sm:p-8 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <div className="h-[72px] w-[72px] rounded-full bg-white/10 sm:h-[88px] sm:w-[88px]" />
          <div className="space-y-2">
            <div className="h-3 w-24 rounded bg-white/10" />
            <div className="h-7 w-48 rounded bg-white/10" />
            <div className="h-4 w-56 rounded bg-white/5" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 md:min-w-[320px]">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 rounded-xl bg-white/5" />
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <div className="h-64 rounded-3xl bg-white/[0.04]" />
          <div className="h-48 rounded-3xl bg-white/[0.04]" />
        </div>
        <div className="space-y-6">
          <div className="h-56 rounded-3xl bg-white/[0.04]" />
          <div className="h-60 rounded-3xl bg-white/[0.04]" />
        </div>
      </div>
    </div>
  )
}
