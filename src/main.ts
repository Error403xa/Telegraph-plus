import './styles.css'
import { startApp } from './app'
import { installMathCopyHandler } from './math/copy'
import { initTheme } from './theme'

const root = document.querySelector('#app')
if (!(root instanceof HTMLElement)) throw new Error('Missing #app')
initTheme()
installMathCopyHandler(document)
startApp(root)
