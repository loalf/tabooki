import { Info } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router'
import { useSignIn } from '@/api/admin'
import { ApiError } from '@/api/client'
import { Button, inputClass, Label, Sello } from '@/components/ui'

/** BO · Entrar. Accounts are made from the console (app:admin:create): there is no sign-up. */
export function SignInPage() {
  const signIn = useSignIn()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    signIn.mutate({ email, password }, { onSuccess: () => navigate('/', { replace: true }) })
  }
  const error = signIn.error instanceof ApiError ? (signIn.error.status === 429 ? 'Demasiados intentos. Prueba en unos minutos.' : 'Email o contraseña incorrectos.') : signIn.error ? 'No se ha podido entrar.' : null

  return (
    <div className="grid min-h-screen place-items-center p-6">
      <form onSubmit={submit} className="flex w-[420px] flex-col gap-[18px] rounded-3xl border-2 border-ink bg-surface p-8 shadow-lift">
        <div className="flex items-center gap-3.5">
          <Sello size={56} />
          <div>
            <p className="font-display text-[34px] leading-snug text-paprika">tabooki</p>
            <p className="text-[11px] font-bold tracking-[0.1em] text-muted">BACK OFFICE</p>
          </div>
        </div>
        <div>
          <Label htmlFor="email">Email</Label>
          <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputClass} h-[42px]`} />
        </div>
        <div>
          <Label htmlFor="password">Contraseña</Label>
          <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputClass} h-[42px]`} />
        </div>
        {error && <p className="rounded-xl bg-tint px-3 py-2 text-[13px] font-bold">{error}</p>}
        <Button kind="primary" type="submit" disabled={signIn.isPending} className="w-full">
          Entrar
        </Button>
        <p className="flex gap-1.5 text-xs text-muted">
          <Info size={13} className="mt-0.5 shrink-0" />
          Solo para el equipo de Tabooki. Las cuentas se crean desde la consola.
        </p>
      </form>
    </div>
  )
}
