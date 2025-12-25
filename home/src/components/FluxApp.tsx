import { useMemo, useState } from 'react';
import { Contract, formatUnits, parseUnits } from 'ethers';
import { useAccount, useReadContract } from 'wagmi';
import { useEthersSigner } from '../hooks/useEthersSigner';
import { useZamaInstance } from '../hooks/useZamaInstance';
import {
  CONFIDENTIAL_TOKEN_ABI,
  FLUX_FINANCE_ABI,
  FLUX_FINANCE_ADDRESS,
  TOKEN_ADDRESSES,
} from '../config/contracts';
import '../styles/FluxApp.css';

type TokenKey = 'ceth' | 'cusdt' | 'czama';

const TOKEN_META: Array<{ key: TokenKey; label: string; accent: string; tokenType: number; address: string }> = [
  { key: 'ceth', label: 'cETH', accent: '#8b5cf6', tokenType: 0, address: TOKEN_ADDRESSES.ceth },
  { key: 'cusdt', label: 'cUSDT', accent: '#22c55e', tokenType: 1, address: TOKEN_ADDRESSES.cusdt },
  { key: 'czama', label: 'cZama', accent: '#0ea5e9', tokenType: 2, address: TOKEN_ADDRESSES.czama },
];

const DECIMALS = 6;

function formatAmount(value?: bigint) {
  if (value === undefined) return '—';
  return parseFloat(formatUnits(value, DECIMALS)).toLocaleString(undefined, { maximumFractionDigits: 4 });
}

export function FluxApp() {
  const { address } = useAccount();
  const signerPromise = useEthersSigner();
  const { instance, isLoading: zamaLoading, error: zamaError } = useZamaInstance();

  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [decryptedValues, setDecryptedValues] = useState<Record<string, string>>({});
  const [actionMessage, setActionMessage] = useState<string>('');

  const { data: claimInfo } = useReadContract({
    address: FLUX_FINANCE_ADDRESS,
    abi: FLUX_FINANCE_ABI,
    functionName: 'getClaimAmounts',
  });

  const { data: hasClaimed } = useReadContract({
    address: FLUX_FINANCE_ADDRESS,
    abi: FLUX_FINANCE_ABI,
    functionName: 'hasClaimed',
    args: address ? [address] : undefined,
    query: { enabled: !!address },
  });

  const { data: accountState } = useReadContract({
    address: FLUX_FINANCE_ADDRESS,
    abi: FLUX_FINANCE_ABI,
    functionName: 'getAccountState',
    args: address ? [address] : undefined,
    query: { enabled: !!address },
  });

  const balances = useMemo(() => {
    if (!accountState) return null;
    return {
      ceth: accountState[0][0] as string,
      cusdt: accountState[0][1] as string,
      czama: accountState[0][2] as string,
    };
  }, [accountState]);

  const staked = useMemo(() => {
    if (!accountState) return null;
    return {
      ceth: accountState[1][0] as string,
      cusdt: accountState[1][1] as string,
      czama: accountState[1][2] as string,
    };
  }, [accountState]);

  const borrowed = useMemo(() => {
    if (!accountState) return null;
    return {
      ceth: accountState[2][0] as string,
      cusdt: accountState[2][1] as string,
      czama: accountState[2][2] as string,
    };
  }, [accountState]);

  const cleanAmount = (value: string) => value.trim();

  const toUnit = (value: string) => {
    const cleaned = cleanAmount(value);
    if (!cleaned) return null;
    try {
      return parseUnits(cleaned, DECIMALS);
    } catch {
      return null;
    }
  };

  const updateAmount = (key: string, value: string) => {
    setAmounts((prev) => ({ ...prev, [key]: value }));
  };

  const decryptValue = async (key: string, handle?: string, contractAddress?: string) => {
    if (!handle || !contractAddress) {
      return;
    }
    if (!instance || !address || !signerPromise) {
      setActionMessage('Connect wallet and wait for Zama relayer to finish loading before decrypting.');
      return;
    }

    setPendingAction(`decrypt-${key}`);
    setActionMessage('');
    try {
      const keypair = instance.generateKeypair();
      const startTimeStamp = Math.floor(Date.now() / 1000).toString();
      const durationDays = '7';
      const contractAddresses = [contractAddress];

      const eip712 = instance.createEIP712(keypair.publicKey, contractAddresses, startTimeStamp, durationDays);
      const signer = await signerPromise;
      const signature = await signer.signTypedData(
        eip712.domain,
        { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
        eip712.message
      );

      const result = await instance.userDecrypt(
        [{ handle, contractAddress }],
        keypair.privateKey,
        keypair.publicKey,
        signature.replace('0x', ''),
        contractAddresses,
        signer.address,
        startTimeStamp,
        durationDays
      );

      const rawValue = result[handle] ?? 0;
      const formatted = parseFloat(formatUnits(rawValue, DECIMALS)).toLocaleString(undefined, {
        maximumFractionDigits: 6,
      });
      setDecryptedValues((prev) => ({ ...prev, [key]: formatted }));
      setActionMessage('Decryption complete.');
    } catch (error) {
      console.error('Decrypt error', error);
      setActionMessage('Decryption failed. Check wallet signature and relayer status.');
    } finally {
      setPendingAction(null);
    }
  };

  const handleClaim = async () => {
    if (!signerPromise) {
      setActionMessage('Connect a wallet first.');
      return;
    }
    setPendingAction('claim');
    setActionMessage('');
    try {
      const signer = await signerPromise;
      const contract = new Contract(FLUX_FINANCE_ADDRESS, FLUX_FINANCE_ABI, signer);
      const tx = await contract.claim();
      await tx.wait();
      setActionMessage('Claimed starter balances.');
    } catch (error) {
      console.error('Claim failed', error);
      setActionMessage('Claim failed. Confirm you are on Sepolia and retry.');
    } finally {
      setPendingAction(null);
    }
  };

  const configureOperator = async (token: TokenKey) => {
    if (!signerPromise) {
      setActionMessage('Connect a wallet first.');
      return;
    }
    setPendingAction(`operator-${token}`);
    try {
      const signer = await signerPromise;
      const tokenContract = new Contract(TOKEN_ADDRESSES[token], CONFIDENTIAL_TOKEN_ABI, signer);
      const expiry = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30;
      const tx = await tokenContract.setOperator(FLUX_FINANCE_ADDRESS, expiry);
      await tx.wait();
      setActionMessage('Operator set for staking and repayments.');
    } catch (error) {
      console.error('Operator setup failed', error);
      setActionMessage('Operator setup failed. Ensure you are on Sepolia.');
    } finally {
      setPendingAction(null);
    }
  };

  const executeAction = async (token: TokenKey, mode: 'stake' | 'withdraw' | 'borrow' | 'repay') => {
    if (!instance || zamaLoading) {
      setActionMessage('Waiting for Zama relayer to finish loading.');
      return;
    }
    if (!signerPromise || !address) {
      setActionMessage('Connect a wallet first.');
      return;
    }

    const amount = toUnit(amounts[`${mode}-${token}`] || '');
    if (!amount || amount <= 0n) {
      setActionMessage('Enter an amount greater than 0.');
      return;
    }

    setPendingAction(`${mode}-${token}`);
    setActionMessage('');
    try {
      const signer = await signerPromise;
      const flux = new Contract(FLUX_FINANCE_ADDRESS, FLUX_FINANCE_ABI, signer);
      const tokenMeta = TOKEN_META.find((item) => item.key === token)!;

      let encrypted;
      if (mode === 'stake' || mode === 'repay') {
        const buffer = instance.createEncryptedInput(tokenMeta.address, FLUX_FINANCE_ADDRESS);
        buffer.add64(amount);
        encrypted = await buffer.encrypt();
      } else {
        const buffer = instance.createEncryptedInput(FLUX_FINANCE_ADDRESS, address);
        buffer.add64(amount);
        encrypted = await buffer.encrypt();
      }

      if (mode === 'stake') {
        const tx = await flux.stake(tokenMeta.tokenType, encrypted.handles[0], encrypted.inputProof);
        await tx.wait();
        setActionMessage('Stake submitted.');
      }
      if (mode === 'withdraw') {
        const tx = await flux.withdraw(tokenMeta.tokenType, encrypted.handles[0], encrypted.inputProof);
        await tx.wait();
        setActionMessage('Withdraw submitted.');
      }
      if (mode === 'borrow') {
        const tx = await flux.borrow(tokenMeta.tokenType, encrypted.handles[0], encrypted.inputProof);
        await tx.wait();
        setActionMessage('Borrow submitted.');
      }
      if (mode === 'repay') {
        const tx = await flux.repay(tokenMeta.tokenType, encrypted.handles[0], encrypted.inputProof);
        await tx.wait();
        setActionMessage('Repayment submitted.');
      }
    } catch (error) {
      console.error(`${mode} failed`, error);
      setActionMessage(`${mode} failed. Check balances, operator access, and retry.`);
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <div className="flux-shell">
      <section className="intro">
        <div>
          <p className="eyebrow">Confidential DeFi</p>
          <h1 className="hero-title">Stake, borrow, and decrypt balances without revealing amounts.</h1>
          <p className="hero-subtitle">
            Flux Finance uses Zama FHE to keep every balance private. Claim the starter drop, grant operator access,
            and manage cETH, cUSDT, and cZama directly on Sepolia.
          </p>
          <div className="hero-actions">
            <button
              className="primary"
              onClick={handleClaim}
              disabled={pendingAction === 'claim' || !address || hasClaimed}
            >
              {hasClaimed ? 'Already claimed' : pendingAction === 'claim' ? 'Claiming…' : 'Claim confidential tokens'}
            </button>
            {claimInfo ? (
              <div className="claim-stats">
                <span>{formatAmount(claimInfo[0])} cETH</span>
                <span>{formatAmount(claimInfo[1])} cUSDT</span>
                <span>{formatAmount(claimInfo[2])} cZama</span>
              </div>
            ) : null}
          </div>
        </div>
        <div className="relayer-status">
          <div className="status-chip">
            {zamaLoading ? 'Loading Zama relayer…' : zamaError ? 'Relayer error' : 'Relayer ready'}
          </div>
          <p className="status-note">Writes use ethers, reads use viem. All balances stay encrypted on-chain.</p>
        </div>
      </section>

      {actionMessage ? <div className="action-message">{actionMessage}</div> : null}

      <section className="cards">
        {TOKEN_META.map((token) => (
          <div className="token-card" key={token.key} style={{ borderColor: token.accent }}>
            <div className="token-head">
              <div>
                <p className="token-label" style={{ color: token.accent }}>
                  {token.label}
                </p>
                <p className="token-address">{token.address}</p>
              </div>
              <button
                className="ghost"
                onClick={() => configureOperator(token.key)}
                disabled={pendingAction === `operator-${token.key}` || !address}
              >
                {pendingAction === `operator-${token.key}` ? 'Setting operator…' : 'Grant operator'}
              </button>
            </div>

            <div className="encrypted-grid">
              <div className="encrypted-cell">
                <p className="label">Wallet balance</p>
                <p className="handle">{balances?.[token.key] || '—'}</p>
                <div className="cell-actions">
                  <button
                    className="secondary"
                    onClick={() => decryptValue(`balance-${token.key}`, balances?.[token.key], token.address)}
                    disabled={pendingAction?.startsWith('decrypt')}
                  >
                    Decrypt
                  </button>
                  <span className="decrypted">{decryptedValues[`balance-${token.key}`] || 'Encrypted'}</span>
                </div>
              </div>
              <div className="encrypted-cell">
                <p className="label">Staked</p>
                <p className="handle">{staked?.[token.key] || '—'}</p>
                <div className="cell-actions">
                  <button
                    className="secondary"
                    onClick={() =>
                      decryptValue(`staked-${token.key}`, staked?.[token.key], FLUX_FINANCE_ADDRESS)
                    }
                    disabled={pendingAction?.startsWith('decrypt')}
                  >
                    Decrypt
                  </button>
                  <span className="decrypted">{decryptedValues[`staked-${token.key}`] || 'Encrypted'}</span>
                </div>
              </div>
              <div className="encrypted-cell">
                <p className="label">Borrowed</p>
                <p className="handle">{borrowed?.[token.key] || '—'}</p>
                <div className="cell-actions">
                  <button
                    className="secondary"
                    onClick={() =>
                      decryptValue(`borrowed-${token.key}`, borrowed?.[token.key], FLUX_FINANCE_ADDRESS)
                    }
                    disabled={pendingAction?.startsWith('decrypt')}
                  >
                    Decrypt
                  </button>
                  <span className="decrypted">{decryptedValues[`borrowed-${token.key}`] || 'Encrypted'}</span>
                </div>
              </div>
            </div>

            <div className="form-grid">
              <div className="form">
                <div className="form-head">
                  <p>Stake / Withdraw</p>
                  <span>Encrypted with token contract</span>
                </div>
                <label className="input-label">Amount ({token.label})</label>
                <input
                  className="text-input"
                  placeholder="0.00"
                  value={amounts[`stake-${token.key}`] || ''}
                  onChange={(e) => updateAmount(`stake-${token.key}`, e.target.value)}
                />
                <div className="form-actions">
                  <button
                    className="primary ghosted"
                    onClick={() => executeAction(token.key, 'stake')}
                    disabled={pendingAction === `stake-${token.key}`}
                  >
                    {pendingAction === `stake-${token.key}` ? 'Staking…' : 'Stake'}
                  </button>
                  <button
                    className="ghost"
                    onClick={() => executeAction(token.key, 'withdraw')}
                    disabled={pendingAction === `withdraw-${token.key}`}
                  >
                    {pendingAction === `withdraw-${token.key}` ? 'Withdrawing…' : 'Withdraw'}
                  </button>
                </div>
              </div>

              <div className="form">
                <div className="form-head">
                  <p>Borrow / Repay</p>
                  <span>Encrypted with Flux contract</span>
                </div>
                <label className="input-label">Amount ({token.label})</label>
                <input
                  className="text-input"
                  placeholder="0.00"
                  value={amounts[`borrow-${token.key}`] || ''}
                  onChange={(e) => updateAmount(`borrow-${token.key}`, e.target.value)}
                />
                <div className="form-actions">
                  <button
                    className="primary ghosted"
                    onClick={() => executeAction(token.key, 'borrow')}
                    disabled={pendingAction === `borrow-${token.key}`}
                  >
                    {pendingAction === `borrow-${token.key}` ? 'Borrowing…' : 'Borrow'}
                  </button>
                  <button
                    className="ghost"
                    onClick={() => executeAction(token.key, 'repay')}
                    disabled={pendingAction === `repay-${token.key}`}
                  >
                    {pendingAction === `repay-${token.key}` ? 'Repaying…' : 'Repay'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
