import { createRoot } from 'react-dom/client'
import App from './App'
import '@fontsource-variable/inter'
import '@fontsource-variable/montserrat'
import './app.css'

createRoot(document.getElementById('app')!).render(<App/>)
