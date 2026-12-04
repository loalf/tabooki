import '@fontsource/mochiy-pop-one/latin-400.css'
import '@fontsource/zen-maru-gothic/latin-500.css'
import '@fontsource/zen-maru-gothic/latin-700.css'
import '@/index.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { ApiError } from '@/api/client'
import { Layout } from '@/components/Layout'
import { SignedIn } from '@/components/SignedIn'
import { CostsPage } from '@/pages/CostsPage'
import { PackPage } from '@/pages/PackPage'
import { PacksPage } from '@/pages/PacksPage'
import { RecipePage } from '@/pages/RecipePage'
import { ReportsPage } from '@/pages/ReportsPage'
import { SignInPage } from '@/pages/SignInPage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2, refetchOnWindowFocus: true },
  },
})

const router = createBrowserRouter([
  { path: '/entrar', element: <SignInPage /> },
  {
    element: <SignedIn />,
    children: [
      {
        element: <Layout />,
        children: [
          { path: '/', element: <PacksPage /> },
          { path: '/packs/:id', element: <PackPage /> },
          { path: '/recetas/:id', element: <RecipePage /> },
          { path: '/avisos', element: <ReportsPage /> },
          { path: '/costes', element: <CostsPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
