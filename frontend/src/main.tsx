import '@fontsource-variable/eb-garamond/wght.css'
import '@fontsource-variable/eb-garamond/wght-italic.css'
import '@fontsource-variable/source-sans-3/wght.css'
import '@fontsource-variable/source-sans-3/wght-italic.css'
import './ui/tokens.css'
import './ui/base.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import { ApiError } from './api/client'
import { startOffline } from './offline'
import { router } from './router'
import { applyTheme } from './ui/theme'

applyTheme()

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      // Erro do pedido (4xx) não melhora repetindo, nem o que o aparelho já sabe que falta; queda de rede ou 5xx, talvez.
      retry: (count, error) =>
        count < 2 && !(error instanceof ApiError && (error.status < 500 || error.code !== undefined)),
      // Sem internet o pedido também sai: com o app baixado, quem responde é o próprio aparelho.
      networkMode: 'always',
      refetchOnReconnect: true,
    },
    mutations: { networkMode: 'always' },
  },
})
startOffline(queryClient)

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
