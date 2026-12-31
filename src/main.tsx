import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from './App'
import './style.css'
import { Quick } from './pages/Quick'

createRoot(document.getElementById('root')!).render(window.engramDesktop && location.hash==='#/quick'?<Quick/>:<HashRouter><App/></HashRouter>)
