import { Component, lazy, Suspense } from 'react'
import HeroPage from './pages/HeroPage'
import { Routes, Route, useLocation } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import { projects } from './data/portfolio'

const GalleryPage = lazy(() => import('./pages/GalleryPage'))
const ProjectPage = lazy(() => import('./pages/ProjectPage'))
const AdminRoute = lazy(() => import('./pages/AdminRoute'))

class PageBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return <main role="alert" className="p-8 text-center">
        <p>This page could not be loaded.</p>
        <button type="button" className="min-h-11 underline" onClick={() => window.location.reload()}>Reload page</button>
      </main>
    }
    return <Suspense fallback={<span role="status" className="sr-only">Loading page…</span>}>{this.props.children}</Suspense>
  }
}

export default function App() {
  const location = useLocation()

  return (
    <AnimatePresence mode="wait">
      <PageBoundary key={location.pathname}>
        <Routes location={location}>
          <Route path="/" element={<HeroPage />} />
          <Route path="/gallery" element={<GalleryPage />} />
          <Route path="/project/:slug" element={<ProjectPage />} />
          <Route path="/admin/login" element={<AdminRoute login />} />
          <Route path="/admin" element={<AdminRoute />} />
          {projects.map((project) => (
            <Route
              key={project.id}
              path={`/project-${project.id}`}
              element={<ProjectPage projectId={String(project.id)} />}
            />
          ))}
        </Routes>
      </PageBoundary>
    </AnimatePresence>
  )
}
