import Link from 'next/link'
import { CTA_PRIMARY, CTA_SECONDARY } from './home-phase'

interface FinalCtaProps {
  isAuthenticated: boolean
}

export default function FinalCta({ isAuthenticated }: FinalCtaProps) {
  return (
    <section className="pb-24" aria-labelledby="final-cta-title">
      <div className="container mx-auto max-w-4xl px-4 text-center">
        <span className="mb-4 inline-block text-5xl" aria-hidden="true">
          {isAuthenticated ? '📣' : '⚽'}
        </span>
        <h2
          id="final-cta-title"
          className="mb-4 text-3xl font-bold md:text-5xl"
        >
          {isAuthenticated ? 'Chame a galera pro bolão' : 'Bora pro jogo?'}
        </h2>
        <p className="mx-auto mb-8 max-w-xl text-lg text-gray-300">
          {isAuthenticated
            ? 'Crie um grupo privado, envie para os amigos e descubra quem realmente entende de Brasileirão.'
            : 'Crie sua conta grátis em menos de um minuto e faça suas previsões para o Brasileirão.'}
        </p>
        <div className="flex flex-col justify-center gap-3 sm:flex-row">
          {isAuthenticated ? (
            <>
              <Link href="/user/groups" className={CTA_PRIMARY}>
                Criar meu grupo
              </Link>
              <Link
                href="/user/groups?activeTab=find-groups"
                className={CTA_SECONDARY}
              >
                Encontrar grupos públicos
              </Link>
            </>
          ) : (
            <>
              <Link href="/register" className={CTA_PRIMARY}>
                Criar conta grátis
              </Link>
              <Link href="/login" className={CTA_SECONDARY}>
                Já tenho conta
              </Link>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
