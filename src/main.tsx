import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from './App'
import './style.css'
import { Quick } from './pages/Quick'
import { Pet } from './pages/Pet'

const root = createRoot(document.getElementById('root')!)
if (window.engramDesktop && location.hash === '#/quick') root.render(<Quick/>)
else if (window.engramDesktop && location.hash === '#/pet') root.render(<Pet/>)
else root.render(<HashRouter><App/></HashRouter>)
