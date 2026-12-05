import { createRoot } from 'react-dom/client'
import App from './App'
import '@fontsource-variable/inter'
import '@fontsource-variable/montserrat'
import './workbench.css'

createRoot(document.getElementById('app')!).render(<App />)
