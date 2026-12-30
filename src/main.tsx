import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/plus-jakarta-sans/wght.css';
import './styles.css';
import './experience.css';
import './baseline.css';
import { App } from './App';

const root = createRoot(document.getElementById('root')!);
if (import.meta.env.VISORA_G1_LAB && location.pathname === '/uat/g1' && location.hostname === '127.0.0.1') {
  void import('./G1Lab').then(({ G1Lab }) => root.render(<G1Lab />));
} else if (import.meta.env.VISORA_G0_LAB && location.pathname === '/uat/g0' && location.hostname === '127.0.0.1') {
  void import('./G0Lab').then(({ G0Lab }) => root.render(<G0Lab />));
} else if (import.meta.env.VISORA_HYBRID_EXPERIMENT && location.pathname === '/uat/hybrid' && location.hostname === '127.0.0.1') {
  void import('./HybridLab').then(({ HybridLab }) => root.render(<HybridLab />));
} else if (import.meta.env.VISORA_SYNTHETIC_LAB && location.pathname === '/uat/synthetic') {
  void import('./SyntheticLab').then(({ SyntheticLab }) => root.render(<SyntheticLab />));
} else root.render(<App />);
