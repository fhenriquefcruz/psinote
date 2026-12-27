import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { installGlobalDiagnostics } from './services/diagnosticsService';
import { restoreDeepLink } from './utils/deepLink';
import './styles/globals.css';
import './styles/variables.css';
import './styles/design-system.css';
import './styles/themes.css';

installGlobalDiagnostics();
restoreDeepLink(import.meta.env.BASE_URL);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
