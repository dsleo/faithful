import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import ErrorBoundary from './ErrorBoundary'
import './base.css'
import './review.css'
import './app.css'

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary fallback={<p role="alert">Something went wrong. Reload the page; your pairs and reviews are kept.</p>}><App /></ErrorBoundary></React.StrictMode>)
