import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import '@fontsource-variable/inter';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import 'leaflet/dist/leaflet.css';
import './styles.css';
import App from './App';

const node = document.getElementById('root');
if (!node) throw new Error('Application container is missing.');

createRoot(node).render(<MotionConfig reducedMotion="user"><App /></MotionConfig>);
