import { useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import AdminLoginPage from './AdminLoginPage'
import AdminPage from './AdminPage'

export default function AdminRoute({ login = false }) {
  const { search, state } = useLocation()
  // undefined until Supabase delivers INITIAL_SESSION; null means signed out.
  const [userId, setUserId] = useState(supabase ? undefined : null)
  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [])

  if (userId === undefined) return <span className="sr-only" role="status">Checking sign-in…</span>
  if (login) {
    if (!userId) return <AdminLoginPage />
    const gallery = state?.gallery
    return <Navigate to={gallery ? `/admin?gallery=${encodeURIComponent(gallery)}` : '/admin'} replace />
  }
  if (!userId) return <Navigate to="/admin/login" state={{ gallery: new URLSearchParams(search).get('gallery') }} replace />
  return <AdminPage key={userId} />
}
