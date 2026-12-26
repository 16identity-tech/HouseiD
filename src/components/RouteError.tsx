import * as React from 'react'
import { Button, Card } from '@/components/ui'

type Props = { children: React.ReactNode; resetKey?: string }
type State = { error: Error | null }

/**
 * A crash in one screen used to take the whole page down to a blank screen,
 * which says nothing about what happened. This keeps the shell and the
 * navigation up, shows what broke, and lets you move to another tab.
 */
export default class RouteError extends React.Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidUpdate(prev: Props) {
    // leaving the broken screen clears it, so the app is usable again
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="p-4 sm:p-5">
        <Card className="p-5 border-danger/40">
          <div className="text-sm font-medium text-danger">This screen hit an error</div>
          <p className="text-sm text-muted mt-1.5">
            The rest of the app still works — try another tab, or reload.
          </p>
          <pre className="mt-3 text-[11px] text-muted whitespace-pre-wrap break-words font-mono">
            {error.message}
          </pre>
          <Button variant="secondary" size="sm" className="mt-3.5"
            onClick={() => window.location.reload()}>Reload</Button>
        </Card>
      </div>
    )
  }
}
