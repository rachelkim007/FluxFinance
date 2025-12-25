import { ConnectButton } from '@rainbow-me/rainbowkit';
import '../styles/Header.css';

export function Header() {
  return (
    <header className="header">
      <div className="header-container">
        <div className="brand">
          <span className="brand-mark">Flux</span>
          <div>
            <div className="brand-title">Flux Finance</div>
            <p className="brand-subtitle">Confidential staking, borrowing, and balance decryption on Sepolia</p>
          </div>
        </div>
        <ConnectButton />
      </div>
    </header>
  );
}
