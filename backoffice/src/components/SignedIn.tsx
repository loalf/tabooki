import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Navigate, Outlet, useNavigate } from 'react-router'
import { useMe } from '@/api/admin'

/** Every screen but sign-in needs an admin signed in; a 401 anywhere sends back to sign in. */
export function SignedIn() {
  const me = useMe()
  const navigate = useNavigate()
  const client = useQueryClient()
  useEffect(() => {
    const out = () => {
      client.clear()
      navigate('/entrar', { replace: true })
    }
    window.addEventListener('admin:signed-out', out)
    return () => window.removeEventListener('admin:signed-out', out)
  }, [navigate, client])
  if (me.isPending) return null
  if (me.isError) return <Navigate to="/entrar" replace />
  return <Outlet />
}
