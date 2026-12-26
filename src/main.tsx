import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

// Take the splash down once React has painted its first frame, so the handover
// is a cross-fade rather than a flash of empty page.
const splash = document.getElementById('splash')
if (splash) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    splash.classList.add('gone')
    splash.addEventListener('transitionend', () => splash.remove(), { once: true })
    setTimeout(() => splash.remove(), 800)   // in case the transition never fires
  }))
}
