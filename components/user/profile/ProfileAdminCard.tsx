import {
  BookOpenCheck,
  ChevronRight,
  Shield,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'

interface AdminTool {
  href: string
  label: string
  description: string
  icon: LucideIcon
}

/** Add future admin pages here. */
const ADMIN_TOOLS: AdminTool[] = [
  {
    href: '/admin/rules',
    label: 'Catálogo de regras',
    description: 'Criar, editar e excluir regras sem afetar apostas feitas.',
    icon: BookOpenCheck,
  },
  {
    href: '/admin/teams',
    label: 'Times e apelidos',
    description: 'Cadastrar as grafias de cada time, sem precisar de deploy.',
    icon: Shield,
  },
]

/** Shown on the profile only to site admins (User.isSiteAdmin). */
export default function ProfileAdminCard() {
  return (
    <section
      aria-label="Administração do site"
      className="relative overflow-hidden rounded-3xl border border-purple-500/30 bg-gradient-to-br from-purple-600/[0.12] via-[#17141c] to-[#141414] shadow-xl"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -top-12 -right-12 h-32 w-32 rounded-full bg-purple-500/15 blur-2xl"
      />

      <div className="relative p-5 pb-3">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.18em] text-purple-300 uppercase">
          <ShieldCheck className="h-3.5 w-3.5" />
          Administração do site
        </p>
        <p className="mt-2 text-sm text-gray-300">
          Você tem acesso às ferramentas de administração do Brazuerão.
        </p>
      </div>

      <ul className="relative space-y-1 p-2 pt-0">
        {ADMIN_TOOLS.map(({ href, label, description, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="group flex items-center gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-white/5"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-purple-500/30 bg-purple-500/15 text-purple-200">
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-white">
                  {label}
                </span>
                <span className="block text-xs text-gray-400">
                  {description}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-gray-500 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
