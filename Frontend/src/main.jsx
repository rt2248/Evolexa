import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { initScrollVisibility } from './utils/scrollVisibility'
// import('https://cdn.jsdelivr.net/npm/eruda').then(() => window.eruda.init());

initScrollVisibility()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
