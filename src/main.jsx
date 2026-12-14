import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { configError } from './lib/supabase';
import { AuthProvider } from './lib/auth';
import App from './App';
import Titlebar from './components/Titlebar';
import './styles/app.css';
import './styles/login.css';

// Toont een fout op het scherm in plaats van een wit scherm.
class Foutscherm extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    const message = this.props.message || this.state.error?.message;
    if (!message) return this.props.children;
    return (
      <div className="center-screen">
        <div className="mini-card">
          <h1>{this.props.message ? 'Instelling ontbreekt' : 'Er ging iets mis'}</h1>
          <p>{message}</p>
          {this.props.message && (
            <ol className="setup-steps">
              <li>Maak in de map <code>ggtech-erp</code> een bestand <code>.env.local</code> (niet <code>.env.local.txt</code>).</li>
              <li>
                Zet erin:
                <pre>VITE_SUPABASE_URL=https://xxxx.supabase.co{'\n'}VITE_SUPABASE_ANON_KEY=eyJ...</pre>
                Te vinden in Supabase → Project Settings → API.
              </li>
              <li>Stop de server in de terminal met <code>Ctrl + C</code> en start opnieuw met <code>npm run dev</code>.</li>
            </ol>
          )}
        </div>
      </div>
    );
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Titlebar />
    {configError ? (
      <Foutscherm message={configError} />
    ) : (
      <Foutscherm>
        <BrowserRouter>
          <AuthProvider>
            <App />
          </AuthProvider>
        </BrowserRouter>
      </Foutscherm>
    )}
  </React.StrictMode>
);