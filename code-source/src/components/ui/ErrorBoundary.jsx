// Filet de sécurité : si une page plante, on affiche l'erreur et un bouton
// au lieu d'un écran vide. Les données déjà enregistrées ne sont pas touchées.
import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('RH SERVICE X-CHANGE — erreur d’affichage :', error, info?.componentStack);
  }

  componentDidUpdate(prev) {
    // Changer de page efface l'erreur affichée.
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="card crash" role="alert">
        <div className="h3">Cette page n’a pas pu s’afficher</div>
        <p className="sub">Vos données sont intactes : elles sont enregistrées sur l’appareil. Essayez une autre page du menu, ou rechargez.</p>
        <pre className="crash-msg">{String(error?.message || error)}</pre>
        <div className="acts">
          <button className="save" onClick={() => this.setState({ error: null })}>Réessayer</button>
          <button className="btn b" onClick={() => window.location.reload()}>Recharger l’application</button>
        </div>
      </div>
    );
  }
}
