import { StrictMode, Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { Gate } from './app/App'
import { AuthProvider } from './app/auth'
import { ToastProvider } from './components/ui'

class Boundary extends Component<{ children: ReactNode }, { err?: Error }> {
  state: { err?: Error } = {}
  static getDerivedStateFromError(err: Error) { return { err } }
  render() { return this.state.err ? <div className="p-8"><h1 className="text-xl font-semibold">Something went wrong</h1><p className="text-mute mt-2">{this.state.err.message}</p><button className="mt-4 underline" onClick={() => location.reload()}>Reload</button></div> : this.props.children }
}
createRoot(document.getElementById('root')!).render(<StrictMode><Boundary><ToastProvider><AuthProvider><Gate /></AuthProvider></ToastProvider></Boundary></StrictMode>)
