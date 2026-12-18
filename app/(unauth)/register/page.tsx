'use client'

import { AuthAlert } from '@/components/auth/AuthAlert'
import { AuthField } from '@/components/auth/AuthField'
import AuthShell from '@/components/auth/AuthShell'
import PasswordStrength from '@/components/auth/PasswordStrength'
import { useRegister } from '@/lib/hooks/useRegister'
import {
  type RegisterFormData,
  registerSchema,
} from '@/lib/validations/auth.schema'
import { zodResolver } from '@hookform/resolvers/zod'
import { Check, Loader2, Lock, Mail, ShieldCheck, User } from 'lucide-react'
import Link from 'next/link'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'

const BENEFITS = [
  'Compita entre amigos',
  'Defina as prendas para o perdedor',
  'Edite seus palpites até o prazo do grupo',
]

function BenefitsList() {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <p className="text-primary-300 mb-2 text-[11px] font-semibold tracking-[0.18em] uppercase">
        Entre e aproveite
      </p>
      <ul className="space-y-1.5 text-sm text-gray-300">
        {BENEFITS.map((benefit) => (
          <li key={benefit} className="flex items-center gap-2">
            <Check className="text-primary-300 h-4 w-4 shrink-0" />
            {benefit}
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function RegisterPage() {
  const { register: registerUser, isLoading, error, clearError } = useRegister()

  const {
    register,
    handleSubmit,
    watch,
    setFocus,
    trigger,
    formState: { errors, touchedFields, dirtyFields },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    mode: 'onTouched',
  })

  const password = watch('password') ?? ''
  const confirmPassword = watch('confirmPassword') ?? ''

  useEffect(() => {
    setFocus('name')
  }, [setFocus])

  // Re-check the confirmation live once the user started typing it.
  useEffect(() => {
    if (dirtyFields.confirmPassword) trigger('confirmPassword')
  }, [password, confirmPassword, dirtyFields.confirmPassword, trigger])

  const onSubmit = async (data: RegisterFormData) => {
    await registerUser(data)
  }

  const isValid = (field: keyof RegisterFormData) =>
    !!touchedFields[field] && !errors[field]

  return (
    <AuthShell
      eyebrow="Criar conta"
      title="Junte-se à liga"
      subtitle="Crie sua conta e comece a palpitar o Brasileirão."
      aside={<BenefitsList />}
      footer={
        <>
          Já tem uma conta?{' '}
          <Link
            href="/login"
            className="text-primary-200 hover:text-primary-100 font-semibold transition-colors"
          >
            Entrar
          </Link>
        </>
      }
    >
      <form
        onSubmit={handleSubmit(onSubmit, (formErrors) => {
          const first = (
            ['name', 'email', 'password', 'confirmPassword'] as const
          ).find((field) => formErrors[field])
          if (first) setFocus(first)
        })}
        className="space-y-5"
        noValidate
      >
        {error && <AuthAlert message={error} onDismiss={clearError} />}

        <AuthField
          id="name"
          type="text"
          label="Nome completo"
          icon={User}
          placeholder="João Silva"
          autoComplete="name"
          maxLength={50}
          error={errors.name?.message}
          success={isValid('name')}
          helperText="Exibido nos rankings dos seus grupos."
          disabled={isLoading}
          {...register('name')}
        />

        <AuthField
          id="email"
          type="email"
          label="E-mail"
          icon={Mail}
          placeholder="seu@email.com"
          autoComplete="email"
          inputMode="email"
          error={errors.email?.message}
          success={isValid('email')}
          disabled={isLoading}
          {...register('email')}
        />

        <div className="space-y-2">
          <AuthField
            id="password"
            type="password"
            label="Senha"
            icon={Lock}
            placeholder="Crie uma senha segura"
            autoComplete="new-password"
            revealable
            maxLength={100}
            error={errors.password?.message}
            success={isValid('password')}
            disabled={isLoading}
            {...register('password')}
          />
          <PasswordStrength value={password} />
        </div>

        <AuthField
          id="confirmPassword"
          type="password"
          label="Confirmar senha"
          icon={ShieldCheck}
          placeholder="Digite a senha novamente"
          autoComplete="new-password"
          revealable
          maxLength={100}
          error={errors.confirmPassword?.message}
          success={
            !!confirmPassword &&
            confirmPassword === password &&
            !errors.confirmPassword
          }
          disabled={isLoading}
          {...register('confirmPassword')}
        />

        <button
          type="submit"
          disabled={isLoading}
          className="btn-primary w-full rounded-xl py-3 text-base"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Criando conta...
            </>
          ) : (
            'Criar conta'
          )}
        </button>

        <div className="lg:hidden">
          <BenefitsList />
        </div>
      </form>
    </AuthShell>
  )
}
