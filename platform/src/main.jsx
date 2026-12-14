// The platform's studio (docs/18, plan SU.1), built by scripts/platform-build.mjs with esbuild into studio.js.
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope/wght.css';
import './studio.css';
import { Studio } from './Studio.jsx';

createRoot(document.getElementById('root')).render(<Studio />);
